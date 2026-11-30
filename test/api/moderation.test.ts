import { beforeEach, describe, expect, test } from "bun:test";
import { dayEndsAt, liveAt } from "../../src/domain/launch/calendar";
import { expectContract } from "../support/contract";
import { castAndReveal, createWorld, liveLaunch, signInModerator, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld();
});

const ops = (mod: { cookie: string } | undefined, launchId: string, caseId: string) => [
  ["GET", "/api/v1/mod/cases"], ["GET", `/api/v1/mod/cases/${caseId}`], ["POST", `/api/v1/mod/cases/${caseId}/decision`],
  ["GET", `/api/v1/mod/launches/${launchId}/votes`], ["POST", "/api/v1/mod/bans"], ["POST", "/api/v1/mod/days/2026-12-10/corrections"],
].map(([m, p]) => w.call(m, p, { cookie: mod?.cookie, body: m === "POST" ? {} : undefined }));

async function flagged(over: { state?: string; day?: string } = {}) {
  const l = await liveLaunch(w, { state: over.state ?? "flagged", day: over.day ?? "2026-12-15" });
  const caseId = w.deps.newId();
  await w.repos.moderation.createCase({ id: caseId, kind: "flagged_submission", listing_id: l.listingId, launch_id: l.launchId, note: "shortener" }, w.clock.now);
  return { ...l, caseId };
}
const decide = (cookie: string, caseId: string, decision: string, decision_reason = "Because") => w.call("POST", `/api/v1/mod/cases/${caseId}/decision`, { cookie, body: { decision, decision_reason } });

describe("authorization (AC-17)", () => {
  test("a Voter or Maker gets 403 mod.forbidden on every Moderator operation, and anonymous 401", async () => {
    const { maker, launchId, caseId } = await flagged();
    for (const res of await Promise.all(ops(maker, launchId, caseId))) {
      expect(res.status).toBe(403);
      const body: any = await res.json();
      expect(body.code).toBe("mod.forbidden");
      expect(JSON.stringify(body)).not.toContain(caseId);
    }
    for (const res of await Promise.all(ops(undefined, launchId, caseId))) expect(res.status).toBe(401);
  });
});

describe("cases (AC-11b)", () => {
  test("lists open cases and reads one", async () => {
    const { caseId } = await flagged();
    const mod = await signInModerator(w);
    const list = await expectContract("listCases", await w.call("GET", "/api/v1/mod/cases", { cookie: mod.cookie }), 200);
    expect(list.items.map((c: any) => c.id)).toContain(caseId);
    expect((await expectContract("getCase", await w.call("GET", `/api/v1/mod/cases/${caseId}`, { cookie: mod.cookie }), 200)).kind).toBe("flagged_submission");
    await expectContract("getCase", await w.call("GET", `/api/v1/mod/cases/${w.deps.newId()}`, { cookie: mod.cookie }), 404);
  });
  test("approve schedules the launch", async () => {
    const { caseId, launchId } = await flagged();
    const mod = await signInModerator(w);
    const c = await expectContract("decideCase", await decide(mod.cookie, caseId, "approved"), 200);
    expect(c).toMatchObject({ state: "decided", decision: "approved" });
    expect((await w.repos.launches.get(launchId))!.state).toBe("scheduled");
  });
  test("AC-11b: reject tells the Maker the reason by notice and email; the listing stays; the Maker can send it again", async () => {
    const { caseId, launchId, maker, listingId } = await flagged();
    const mod = await signInModerator(w);
    await expectContract("decideCase", await decide(mod.cookie, caseId, "rejected", "It is an ad."), 200);
    const launch = (await w.repos.launches.get(launchId))!;
    expect(launch).toMatchObject({ state: "rejected", reject_reason: "It is an ad." });
    expect((await w.repos.listings.get(listingId))!.maker_id).toBe(maker.account.id);
    const notice = (await w.repos.notices.unread(maker.account.id)).find((n) => n.kind === "rejection")!;
    expect(notice.body).toContain("It is an ad.");
    expect(notice.emailed_at).not.toBeNull();
    expect(w.mail.sent.map((m) => m.kind)).toEqual(["rejection"]);
    const again = await expectContract("requestReview", await w.call("POST", `/api/v1/launches/${launchId}/review-requests`, { cookie: maker.cookie }), 201);
    expect(again.state).toBe("flagged");
  });
  test("a failed email leaves the notice with no emailed_at", async () => {
    const { caseId, maker } = await flagged();
    const mod = await signInModerator(w);
    (w.deps as any).sendMail = async () => ({ sent: false });
    await decide(mod.cookie, caseId, "rejected", "No.");
    expect((await w.repos.notices.unread(maker.account.id))[0].emailed_at).toBeNull();
  });
  test("a second decision is 409 case.already_decided; a missing reason or a wrong decision is 422", async () => {
    const { caseId } = await flagged();
    const mod = await signInModerator(w);
    await expectContract("decideCase", await decide(mod.cookie, caseId, "rejected", ""), 422);
    await expectContract("decideCase", await decide(mod.cookie, caseId, "upheld", "x"), 422);
    await expectContract("decideCase", await decide(mod.cookie, caseId, "approved"), 200);
    expect((await expectContract("decideCase", await decide(mod.cookie, caseId, "rejected"), 409)).code).toBe("case.already_decided");
    await expectContract("decideCase", await decide(mod.cookie, w.deps.newId(), "approved"), 404);
  });
  test("AC-24: report outcomes notify the reporter; an organized-votes report approved opens a ban review", async () => {
    const { launchId, listingId } = await liveLaunch(w);
    const reporter = await w.signIn();
    const rep: any = await (await w.call("POST", "/api/v1/reports", { cookie: reporter.cookie, body: { launch_id: launchId, reason: "organized_votes", note: "same group" } })).json();
    const mod = await signInModerator(w);
    await expectContract("decideCase", await decide(mod.cookie, rep.id, "approved", "Looks right."), 200);
    const queue: any = await (await w.call("GET", "/api/v1/mod/cases?kind=ban_review", { cookie: mod.cookie })).json();
    expect(queue.items).toHaveLength(1);
    expect(queue.items[0]).toMatchObject({ launch_id: launchId, listing_id: listingId });
    expect((await w.repos.notices.unread(reporter.account.id)).some((n) => n.kind === "report_outcome")).toBe(true);
    const spam: any = await (await w.call("POST", "/api/v1/reports", { cookie: reporter.cookie, body: { listing_id: listingId, reason: "spam", note: "ad" } })).json();
    await decide(mod.cookie, spam.id, "dismissed", "Fine.");
    expect((await w.repos.notices.unread(reporter.account.id)).filter((n) => n.kind === "report_outcome")).toHaveLength(2);
  });
});

describe("listLaunchVotes (AC-21)", () => {
  test("sealed day: 409 day.sealed and nothing about the votes", async () => {
    const { launchId } = await liveLaunch(w);
    const v = await w.signIn();
    await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
    const mod = await signInModerator(w);
    const res = await w.call("GET", `/api/v1/mod/launches/${launchId}/votes`, { cookie: mod.cookie });
    const body = await expectContract("listLaunchVotes", res, 409);
    expect(body.code).toBe("day.sealed");
    expect(JSON.stringify(body)).not.toContain(v.account.id);
  });
  test("revealed day: who voted, when and how they cluster; paged by voter id", async () => {
    const { launchId, day } = await liveLaunch(w);
    const voters = await castAndReveal(w, launchId, day, 3);
    const mod = await signInModerator(w);
    const p1 = await expectContract("listLaunchVotes", await w.call("GET", `/api/v1/mod/launches/${launchId}/votes?limit=2`, { cookie: mod.cookie }), 200);
    expect(p1.items).toHaveLength(2);
    expect(p1.has_next).toBe(true);
    const p2 = await expectContract("listLaunchVotes", await w.call("GET", `/api/v1/mod/launches/${launchId}/votes?limit=2&after=${p1.next_cursor}`, { cookie: mod.cookie }), 200);
    const ids = [...p1.items, ...p2.items].map((i: any) => i.voter_id);
    expect(ids.sort()).toEqual(voters.map((v) => v.account.id).sort());
  });
  test("30 days after the day: 410 vote.detail_expired", async () => {
    const { launchId, day } = await liveLaunch(w);
    await castAndReveal(w, launchId, day, 1);
    w.clock.now = dayEndsAt(day) + 31 * 86_400_000;
    const mod = await signInModerator(w);
    expect((await expectContract("listLaunchVotes", await w.call("GET", `/api/v1/mod/launches/${launchId}/votes`, { cookie: mod.cookie }), 410)).code).toBe("vote.detail_expired");
  });
  test("unknown launch is 404", async () => {
    const mod = await signInModerator(w);
    await expectContract("listLaunchVotes", await w.call("GET", `/api/v1/mod/launches/${w.deps.newId()}/votes`, { cookie: mod.cookie }), 404);
  });
});

describe("createBan and appeals (AC-18)", () => {
  async function revealedWithCase() {
    const l = await liveLaunch(w);
    const other = await liveLaunch(w, { day: "2026-12-10" });
    await castAndReveal(w, l.launchId, l.day, 2);
    const caseId = w.deps.newId();
    await w.repos.moderation.createCase({ id: caseId, kind: "ban_review", launch_id: l.launchId, listing_id: l.listingId }, w.clock.now);
    return { ...l, other, caseId };
  }
  const ban = (cookie: string, caseId: string, launchId: string, evidence: string) => w.call("POST", "/api/v1/mod/bans", { cookie, body: { case_id: caseId, launch_id: launchId, evidence } });

  test("with evidence: account banned, launch pulled and out of the results, other listings stay, Maker told by notice and email", async () => {
    const { launchId, maker, caseId, other } = await revealedWithCase();
    const mod = await signInModerator(w);
    const b = await expectContract("createBan", await ban(mod.cookie, caseId, launchId, "37 accounts from one cluster voted within a minute."), 201);
    expect(b).toMatchObject({ account_id: maker.account.id, launch_id: launchId, state: "active" });
    expect((await w.repos.accounts.get(maker.account.id))!.state).toBe("banned");
    expect((await w.repos.launches.get(launchId))!.state).toBe("pulled");
    expect((await w.repos.launches.getResult(launchId))!.rank).toBeNull();
    expect((await w.repos.listings.get(other.listingId))!.maker_id).toBe(other.maker.account.id);
    expect((await w.repos.moderation.getCase(caseId))).toMatchObject({ state: "decided", decision: "banned" });
    expect((await w.repos.notices.unread(maker.account.id)).find((n) => n.kind === "ban")!.body).toMatch(/appeal/i); // the evidence is not copied to the Maker (spec 6.1, review 38)
    expect(w.mail.sent.some((m) => m.kind === "ban")).toBe(true);
  });
  test("R27: a ban hands the banned launch's award place to the next launch, and an upheld appeal gives it back", async () => {
    const ids: Awaited<ReturnType<typeof liveLaunch>>[] = [];
    for (let i = 0; i < 11; i++) ids.push(await liveLaunch(w, { state: "revealed" })); // 10 are left after the ban, the least a day needs for awards
    w.d1.raw.run("update launch_day set state = 'revealed', revealed_at = ? where day = '2026-12-10'", [w.clock.now]);
    await w.repos.launches.writeResults("2026-12-10", ids.map((l, i) => ({ launch_id: l.launchId, rank: i + 1, score: 100 - i, votes_received: 1, nc_automated: 0, nc_coordinated: 0, nc_low_trust: 0, rules_version: "t" })), w.clock.now);
    await w.repos.launches.issueAwards([1, 2, 3].map((p) => ({ period_kind: "day", period_key: "2026-12-10", place: p, launch_id: ids[p - 1]!.launchId })), w.clock.now);
    const places = () => (w.d1.raw.query("select place, launch_id from award where period_kind = 'day' order by place").all() as { place: number; launch_id: string }[]).map((r) => r.launch_id);
    const caseId = w.deps.newId();
    await w.repos.moderation.createCase({ id: caseId, kind: "ban_review", launch_id: ids[0]!.launchId, listing_id: ids[0]!.listingId }, w.clock.now);
    const mod = await signInModerator(w);
    await ban(mod.cookie, caseId, ids[0]!.launchId, "evidence");
    expect(places()).toEqual([ids[1]!.launchId, ids[2]!.launchId, ids[3]!.launchId]); // the place left by the banned launch went to the fourth
    const appeal: any = await (await w.call("POST", "/api/v1/me/appeals", { cookie: ids[0]!.maker.cookie, body: { note: "Not me." } })).json();
    await decide(mod.cookie, appeal.id, "upheld", "Restored.");
    expect(places()).toEqual([ids[0]!.launchId, ids[1]!.launchId, ids[2]!.launchId]);
  });
  // Review lap 3, N2 and N12: the awards job already ran, so the day's awards come from its final ranks, not from the rows left.
  async function awardedDay(n: number) {
    const ids: Awaited<ReturnType<typeof liveLaunch>>[] = [];
    for (let i = 0; i < n; i++) ids.push(await liveLaunch(w, { state: "revealed" }));
    const earned = w.clock.now - 2 * 86_400_000; // the day was awarded two days ago
    w.d1.raw.run("update launch_day set state = 'final', revealed_at = ?, final_at = ? where day = '2026-12-10'", [earned, earned]);
    await w.repos.launches.writeResults("2026-12-10", ids.map((l, i) => ({ launch_id: l.launchId, rank: i + 1, score: 100 - i, votes_received: 1, nc_automated: 0, nc_coordinated: 0, nc_low_trust: 0, rules_version: "t" })), earned);
    await w.repos.jobs.begin("awards", "2026-12-10", earned);
    await w.repos.jobs.finish("awards", "2026-12-10", earned);
    await w.repos.launches.issueAwards([1, 2, 3].map((p) => ({ period_kind: "day", period_key: "2026-12-10", place: p, launch_id: ids[p - 1]!.launchId })), earned);
    const caseId = w.deps.newId();
    await w.repos.moderation.createCase({ id: caseId, kind: "ban_review", launch_id: ids[0]!.launchId, listing_id: ids[0]!.listingId }, w.clock.now);
    return { ids, earned, caseId };
  }
  const dayAwards = () => w.d1.raw.query("select place, launch_id, issued_at from award where period_kind = 'day' order by place").all() as { place: number; launch_id: string; issued_at: number }[];
  test("N2: a day with exactly 10 launches loses its awards when a ban takes one, and gets all three back, with the date it was awarded, when the appeal is upheld", async () => {
    const { ids, earned, caseId } = await awardedDay(10);
    const mod = await signInModerator(w);
    await ban(mod.cookie, caseId, ids[0]!.launchId, "evidence");
    expect(dayAwards()).toEqual([]); // 9 launches are left: no awards (AC-28)
    const appeal: any = await (await w.call("POST", "/api/v1/me/appeals", { cookie: ids[0]!.maker.cookie, body: { note: "Not me." } })).json();
    await decide(mod.cookie, appeal.id, "upheld", "Restored.");
    expect(dayAwards()).toEqual([1, 2, 3].map((p) => ({ place: p, launch_id: ids[p - 1]!.launchId, issued_at: earned })));
  });
  test("N12: places that do not change keep the date they were issued; only the place that changed hands is dated now", async () => {
    const { ids, earned } = await awardedDay(11);
    const caseId = w.deps.newId();
    await w.repos.moderation.createCase({ id: caseId, kind: "ban_review", launch_id: ids[2]!.launchId, listing_id: ids[2]!.listingId }, w.clock.now);
    const mod = await signInModerator(w);
    await ban(mod.cookie, caseId, ids[2]!.launchId, "evidence");
    expect(dayAwards()).toEqual([
      { place: 1, launch_id: ids[0]!.launchId, issued_at: earned },
      { place: 2, launch_id: ids[1]!.launchId, issued_at: earned },
      { place: 3, launch_id: ids[3]!.launchId, issued_at: w.clock.now },
    ]);
  });
  test("blank evidence is 422 ban.evidence_required and changes nothing", async () => {
    const { launchId, maker, caseId } = await revealedWithCase();
    const mod = await signInModerator(w);
    expect((await expectContract("createBan", await ban(mod.cookie, caseId, launchId, "   "), 422)).code).toBe("ban.evidence_required");
    expect((await w.repos.accounts.get(maker.account.id))!.state).toBe("active");
    expect((await w.repos.launches.get(launchId))!.state).toBe("revealed");
  });
  test("a sealed day cannot be used for a ban: 409 day.sealed", async () => {
    const { launchId, listingId } = await flagged({ state: "live" });
    const caseId = w.deps.newId();
    await w.repos.moderation.createCase({ id: caseId, kind: "ban_review", launch_id: launchId, listing_id: listingId }, w.clock.now);
    const mod = await signInModerator(w);
    expect((await expectContract("createBan", await ban(mod.cookie, caseId, launchId, "because"), 409)).code).toBe("day.sealed");
  });
  test("the banned Maker can sign in to read notices and appeal; an upheld appeal restores everything", async () => {
    const { launchId, maker, caseId } = await revealedWithCase();
    const mod = await signInModerator(w);
    await ban(mod.cookie, caseId, launchId, "evidence");
    expect((await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: maker.cookie, body: { turnstile_token: "ok" } })).status).toBe(403);
    const appeal = await expectContract("createAppeal", await w.call("POST", "/api/v1/me/appeals", { cookie: maker.cookie, body: { note: "Not me" } }), 201);
    await expectContract("decideCase", await decide(mod.cookie, appeal.id, "upheld", "Evidence was weak."), 200);
    expect((await w.repos.accounts.get(maker.account.id))!.state).toBe("active");
    expect((await w.repos.launches.get(launchId))!.state).toBe("revealed");
    expect((await w.repos.launches.getResult(launchId))!.rank).toBe(1);
    expect(await w.repos.moderation.activeBan(maker.account.id)).toBeNull();
    expect((await w.repos.notices.unread(maker.account.id)).some((n) => n.kind === "appeal_outcome")).toBe(true);
  });
  test("a dismissed appeal leaves the ban", async () => {
    const { launchId, maker, caseId } = await revealedWithCase();
    const mod = await signInModerator(w);
    await ban(mod.cookie, caseId, launchId, "evidence");
    const appeal: any = await (await w.call("POST", "/api/v1/me/appeals", { cookie: maker.cookie, body: { note: "Not me" } })).json();
    await decide(mod.cookie, appeal.id, "dismissed", "Stands.");
    expect((await w.repos.accounts.get(maker.account.id))!.state).toBe("banned");
    expect(await w.repos.moderation.activeBan(maker.account.id)).not.toBeNull();
  });
});

describe("correctDay (AC-22)", () => {
  const correct = (cookie: string, day: string, body: object) => w.call("POST", `/api/v1/mod/days/${day}/corrections`, { cookie, body });
  test("within 3 days the day is re-scored with the proven votes at zero; Visitors see the correction", async () => {
    const { launchId, day } = await liveLaunch(w);
    const voters = await castAndReveal(w, launchId, day, 2);
    const before = (await w.repos.launches.getResult(launchId))!.score;
    const mod = await signInModerator(w);
    w.clock.now += 86_400_000;
    const out = await expectContract("correctDay", await correct(mod.cookie, day, { zeroed: [{ launch_id: launchId, voter_ids: [voters[0].account.id] }], correction_note: "One account was a bot." }), 200);
    expect(out.correction_note).toBe("One account was a bot.");
    expect(out.corrected_at).toBe(new Date(w.clock.now).toISOString());
    expect((await w.repos.launches.getResult(launchId))!.score).toBeLessThan(before);
    expect(await w.deps.snapshots.get("results", day, "revealed")).toBeNull();
  });
  test("on day 4 it is 409 day.final", async () => {
    const { launchId, day } = await liveLaunch(w);
    const voters = await castAndReveal(w, launchId, day, 1);
    const mod = await signInModerator(w);
    w.clock.now += 4 * 86_400_000;
    expect((await expectContract("correctDay", await correct(mod.cookie, day, { zeroed: [{ launch_id: launchId, voter_ids: [voters[0].account.id] }], correction_note: "late" }), 409)).code).toBe("day.final");
  });
  test("a sealed day is 409 day.sealed; an unknown day is 404; a bad body is 422", async () => {
    const { launchId, day } = await liveLaunch(w);
    const mod = await signInModerator(w);
    const ok = { zeroed: [{ launch_id: launchId, voter_ids: [w.deps.newId()] }], correction_note: "x" };
    expect((await expectContract("correctDay", await correct(mod.cookie, day, ok), 409)).code).toBe("day.sealed");
    await expectContract("correctDay", await correct(mod.cookie, "2030-01-01", ok), 404);
    const bad = await expectContract("correctDay", await correct(mod.cookie, day, { zeroed: [], correction_note: "" }), 422); // declared in the contract (review 34)
    expect(bad.code).toBe("validation.failed");
  });
});

// Review fix lap (findings 10, 11, 15, 16, 17, 38, 39): a Moderator's decision must change what people see.
describe("a decision that does something (review 10, 11, 15)", () => {
  const dayLive = (day: string) => w.d1.raw.run("update launch_day set state = 'live' where day = ?", [day]); // the 00:00 tick has run
  test("10 / ASK 8: a flagged launch approved after its day went live does not move by itself: the Maker is told and picks a day 2 to 60 days ahead", async () => {
    const { caseId, launchId, maker } = await flagged({ day: "2026-12-10" }); // its day is today and already live
    dayLive("2026-12-10");
    const mod = await signInModerator(w);
    await expectContract("decideCase", await decide(mod.cookie, caseId, "approved"), 200);
    const launch = (await w.repos.launches.get(launchId))!;
    expect(launch.state).toBe("scheduled");
    expect(launch.day).toBe("2026-12-10"); // no auto-picked day
    const told = (await w.repos.notices.unread(maker.account.id)).find((n) => n.kind === "report_outcome")!;
    expect(told.body).toMatch(/pick/i);
    expect(told.body).toMatch(/2 to 60 days/);
    // it cannot go live on a day that already started, and the Maker can pick a day from 2 to 60 days ahead
    expect((await w.call("PATCH", `/api/v1/launches/${launchId}`, { cookie: maker.cookie, body: { day: "2026-12-11" } })).status).toBe(422);
    expect((await w.call("PATCH", `/api/v1/launches/${launchId}`, { cookie: maker.cookie, body: { day: "2026-12-14" } })).status).toBe(200);
    expect((await w.repos.launches.get(launchId))!.day).toBe("2026-12-14");
  });
  test("R15: a flagged launch approved between the 00:00 tick and 00:01 PT is judged by its day's state, not the clock", async () => {
    const { caseId, launchId, maker } = await flagged({ day: "2026-12-10" });
    dayLive("2026-12-10"); // the tick ran at 00:00; the clock says 00:00:21 PT
    w.clock.now = liveAt("2026-12-10") - 39_000;
    const mod = await signInModerator(w);
    await decide(mod.cookie, caseId, "approved");
    expect((await w.repos.launches.get(launchId))!.state).toBe("scheduled");
    expect((await w.repos.notices.unread(maker.account.id)).some((n) => /pick/i.test(n.body))).toBe(true);
    expect((await w.repos.launches.getDay("2026-12-10"))!.state).toBe("live");
  });
  test("a flagged launch approved before its day starts is simply scheduled on it", async () => {
    const { caseId, launchId } = await flagged({ day: "2026-12-15" });
    const mod = await signInModerator(w);
    await decide(mod.cookie, caseId, "approved");
    const l = (await w.repos.launches.get(launchId))!;
    expect([l.state, l.day]).toEqual(["scheduled", "2026-12-15"]);
  });
  test("11 / ASK 9: approving a relaunch request does not pick a day: the Maker is told, the launch waits, and the Maker picks 2 to 60 days ahead", async () => {
    const l = await liveLaunch(w);
    await castAndReveal(w, l.launchId, l.day, 1);
    const asked: any = await (await w.call("POST", `/api/v1/listings/${l.listingId}/relaunch-requests`, { cookie: l.maker.cookie, body: { note: "New pricing and a new app." } })).json();
    const mod = await signInModerator(w);
    await expectContract("decideCase", await decide(mod.cookie, asked.id, "approved", "A real change."), 200);
    const mine: any = await (await w.call("GET", "/api/v1/me/launches", { cookie: l.maker.cookie })).json();
    const relaunch = mine.items.find((i: any) => i.launch.is_relaunch);
    expect(relaunch.launch.state).toBe("scheduled");
    expect(relaunch.launch.day).toBe(l.day); // no day has been picked: it waits on a day that is already over
    expect(mine.items.filter((i: any) => i.launch.is_relaunch)).toHaveLength(1);
    const told = (await w.repos.notices.unread(l.maker.account.id)).find((n) => n.kind === "report_outcome")!;
    expect(told.body).toMatch(/pick a day/i);
    expect((await w.call("PATCH", `/api/v1/launches/${relaunch.launch.id}`, { cookie: l.maker.cookie, body: { day: "2026-12-11" } })).status).toBe(422);
    expect((await w.call("PATCH", `/api/v1/launches/${relaunch.launch.id}`, { cookie: l.maker.cookie, body: { day: "2026-12-20" } })).status).toBe(200);
    // a second approval cannot make a second relaunch
    const second: any = await (await w.call("POST", `/api/v1/listings/${l.listingId}/relaunch-requests`, { cookie: l.maker.cookie, body: { note: "Again." } })).json();
    expect(second.code).toBe("relaunch.not_ready"); // the relaunch is still waiting to run
  });
  test("R9 / AC-09: no relaunch request while the first launch is still waiting, and one open request per listing", async () => {
    const waiting = await liveLaunch(w, { state: "scheduled", day: "2026-12-20" });
    const note = { note: "A real change." };
    const early: any = await expectContract("requestRelaunch", await w.call("POST", `/api/v1/listings/${waiting.listingId}/relaunch-requests`, { cookie: waiting.maker.cookie, body: note }), 409);
    expect(early.code).toBe("relaunch.not_ready");
    const l = await liveLaunch(w);
    await castAndReveal(w, l.launchId, l.day, 1);
    await expectContract("requestRelaunch", await w.call("POST", `/api/v1/listings/${l.listingId}/relaunch-requests`, { cookie: l.maker.cookie, body: note }), 201);
    const twice: any = await expectContract("requestRelaunch", await w.call("POST", `/api/v1/listings/${l.listingId}/relaunch-requests`, { cookie: l.maker.cookie, body: note }), 409);
    expect(twice.code).toBe("relaunch.already_requested");
  });
  test("15 / ASK 10: an approved spam report pulls a launch whose day is not revealed, the reporter is told, and the Maker is told with a way to appeal", async () => {
    const { launchId, listingId, maker } = await liveLaunch(w, { day: "2026-12-15", state: "scheduled" });
    const reporter = await w.signIn();
    const rep: any = await (await w.call("POST", "/api/v1/reports", { cookie: reporter.cookie, body: { launch_id: launchId, reason: "spam", note: "an ad" } })).json();
    const mod = await signInModerator(w);
    await expectContract("decideCase", await decide(mod.cookie, rep.id, "approved", "It is an ad."), 200);
    expect((await w.repos.launches.get(launchId))!.state).toBe("pulled");
    const told = (await w.repos.notices.unread(reporter.account.id)).find((n) => n.kind === "report_outcome")!;
    expect(told.body).toMatch(/removed|pulled/i);
    const makerNotice = (await w.repos.notices.unread(maker.account.id)).find((n) => n.subject_id === launchId)!;
    expect(makerNotice.body).toMatch(/spam/i);
    expect(makerNotice.body).toMatch(/appeal/i);
    expect(w.mail.sent.some((m) => m.to === maker.account.email)).toBe(true);
    expect(listingId).toBeTruthy();
  });
  test("ASK 10: the Maker of a launch pulled for spam can appeal it, and an upheld appeal puts it back", async () => {
    const { launchId, maker } = await liveLaunch(w, { day: "2026-12-15", state: "scheduled" });
    const reporter = await w.signIn();
    const rep: any = await (await w.call("POST", "/api/v1/reports", { cookie: reporter.cookie, body: { launch_id: launchId, reason: "spam", note: "an ad" } })).json();
    const mod = await signInModerator(w);
    await decide(mod.cookie, rep.id, "approved", "It is an ad.");
    const stranger = await w.signIn();
    expect((await w.call("POST", "/api/v1/me/appeals", { cookie: stranger.cookie, body: { launch_id: launchId, note: "mine" } })).status).toBe(404);
    const made = await expectContract("createAppeal", await w.call("POST", "/api/v1/me/appeals", { cookie: maker.cookie, body: { launch_id: launchId, note: "It is a real product." } }), 201);
    expect(made.kind).toBe("appeal");
    await expectContract("decideCase", await decide(mod.cookie, made.id, "upheld", "Fine, it is real."), 200);
    expect((await w.repos.launches.get(launchId))!.state).toBe("scheduled");
  });
  async function pulledForSpam(over: { state?: string } = {}) {
    const state = over.state ?? "scheduled";
    const { launchId, listingId, maker } = await liveLaunch(w, { state, day: "2026-12-15" });
    if (state === "flagged") await w.repos.moderation.createCase({ id: w.deps.newId(), kind: "flagged_submission", listing_id: listingId, launch_id: launchId, note: "shortener" }, w.clock.now);
    const reporter = await w.signIn();
    const rep: any = await (await w.call("POST", "/api/v1/reports", { cookie: reporter.cookie, body: { launch_id: launchId, reason: "spam", note: "an ad" } })).json();
    const mod = await signInModerator(w);
    await decide(mod.cookie, rep.id, "approved", "It is an ad.");
    expect((await w.repos.launches.get(launchId))!.state).toBe("pulled");
    const made: any = await (await w.call("POST", "/api/v1/me/appeals", { cookie: maker.cookie, body: { launch_id: launchId, note: "It is real." } })).json();
    return { launchId, listingId, maker, mod, appealId: made.id };
  }
  test("N3: an upheld removal appeal after the day has passed does not say the launch is restored; it asks the Maker to pick a new day", async () => {
    const { launchId, maker, mod, appealId } = await pulledForSpam({ state: "live" });
    w.d1.raw.run("update launch_day set state = 'revealed', revealed_at = ? where day = '2026-12-15'", [w.clock.now]); // the day passed while the appeal waited
    await decide(mod.cookie, appealId, "upheld", "Fine, it is real.");
    expect((await w.repos.launches.get(launchId))!.state).toBe("scheduled");
    const notice = (await w.repos.notices.unread(maker.account.id)).find((n) => n.kind === "appeal_outcome")!;
    expect(notice.body).toMatch(/pick a new launch day/i);
    expect(notice.body).not.toMatch(/restored/i);
  });
  test("N3: while the day is still unrevealed the removal appeal puts the launch back and says so", async () => {
    const { launchId, maker, mod, appealId } = await pulledForSpam({ state: "scheduled" });
    await decide(mod.cookie, appealId, "upheld", "Fine, it is real.");
    expect((await w.repos.launches.get(launchId))!.state).toBe("scheduled");
    expect((await w.repos.notices.unread(maker.account.id)).find((n) => n.kind === "appeal_outcome")!.body).toMatch(/back on its day/i);
  });
  test("N16: a launch pulled while its flag case was still open goes back to flagged, not to scheduled, when its removal appeal is upheld", async () => {
    const { launchId, mod, appealId } = await pulledForSpam({ state: "flagged" });
    await decide(mod.cookie, appealId, "upheld", "Fine, it is real.");
    expect((await w.repos.launches.get(launchId))!.state).toBe("flagged");
  });
  test("ASK 10: an approved spam report never pulls a revealed launch; the Maker is still told", async () => {
    const l = await liveLaunch(w);
    await castAndReveal(w, l.launchId, l.day, 1);
    const reporter = await w.signIn();
    const rep: any = await (await w.call("POST", "/api/v1/reports", { cookie: reporter.cookie, body: { launch_id: l.launchId, reason: "spam", note: "an ad" } })).json();
    const mod = await signInModerator(w);
    await decide(mod.cookie, rep.id, "approved", "Spam.");
    expect((await w.repos.launches.get(l.launchId))!.state).toBe("revealed");
    expect((await w.repos.launches.getResult(l.launchId))!.rank).not.toBeNull();
    const told = (await w.repos.notices.unread(reporter.account.id)).find((n) => n.kind === "report_outcome")!;
    expect(told.body).not.toMatch(/removed the launch/i);
  });
  test("R8 / ASK 10: a 'wrong facts' report never pulls a launch, even an unrevealed one: the Maker is told to fix the listing", async () => {
    const { launchId, listingId, maker } = await liveLaunch(w, { day: "2026-12-15", state: "scheduled" });
    const reporter = await w.signIn();
    const rep: any = await (await w.call("POST", "/api/v1/reports", { cookie: reporter.cookie, body: { listing_id: listingId, reason: "wrong", note: "the price is old" } })).json();
    const mod = await signInModerator(w);
    await decide(mod.cookie, rep.id, "approved", "The price is old.");
    expect((await w.repos.launches.get(launchId))!.state).toBe("scheduled");
    const n = (await w.repos.notices.unread(maker.account.id)).find((x) => x.subject_id === listingId)!;
    expect(n.body).toMatch(/fix/i);
    expect(n.body).toMatch(/the price is old/i);
  });
  test("R8: a 'wrong facts' report on a final-day launch leaves its rank and award alone", async () => {
    const l = await liveLaunch(w);
    await castAndReveal(w, l.launchId, l.day, 1);
    w.d1.raw.run("update launch_day set state = 'final' where day = ?", [l.day]);
    const reporter = await w.signIn();
    const rep: any = await (await w.call("POST", "/api/v1/reports", { cookie: reporter.cookie, body: { listing_id: l.listingId, reason: "wrong", note: "wrong price" } })).json();
    const mod = await signInModerator(w);
    await decide(mod.cookie, rep.id, "approved", "Noted.");
    expect((await w.repos.launches.get(l.launchId))!.state).toBe("revealed");
    expect((await w.repos.launches.getResult(l.launchId))!.rank).toBe(1);
  });
  test("15: a report approved on a listing with no launch to remove says so, not that it was removed", async () => {
    const { launchId, listingId, maker } = await liveLaunch(w, { day: "2026-12-15", state: "scheduled" });
    await w.repos.launches.setState(launchId, "pulled", w.clock.now);
    const reporter = await w.signIn();
    const rep: any = await (await w.call("POST", "/api/v1/reports", { cookie: reporter.cookie, body: { listing_id: listingId, reason: "wrong", note: "wrong price" } })).json();
    const mod = await signInModerator(w);
    await decide(mod.cookie, rep.id, "approved", "Noted.");
    const told = (await w.repos.notices.unread(reporter.account.id)).find((n) => n.kind === "report_outcome")!;
    expect(told.body).not.toMatch(/removed|fixed or removed/i);
    expect(maker).toBeTruthy();
  });
});

describe("bans (review 38)", () => {
  async function revealed() {
    const l = await liveLaunch(w);
    await castAndReveal(w, l.launchId, l.day, 2);
    const caseId = w.deps.newId();
    await w.repos.moderation.createCase({ id: caseId, kind: "ban_review", launch_id: l.launchId, listing_id: l.listingId }, w.clock.now);
    return { ...l, caseId };
  }
  const ban = (cookie: string, caseId: string, launchId: string, evidence: string) => w.call("POST", "/api/v1/mod/bans", { cookie, body: { case_id: caseId, launch_id: launchId, evidence } });

  test("a ban needs a ban_review case that is about the same launch", async () => {
    const a = await revealed();
    const other = await liveLaunch(w, { day: "2026-12-10" });
    const mod = await signInModerator(w);
    const wrongLaunch: any = await expectContract("createBan", await ban(mod.cookie, a.caseId, other.launchId, "evidence"), 422);
    expect(wrongLaunch.code).toBe("validation.failed");
    expect((await w.repos.accounts.get(other.maker.account.id))!.state).toBe("active");
    const flaggedCase = w.deps.newId();
    await w.repos.moderation.createCase({ id: flaggedCase, kind: "report", launch_id: a.launchId, listing_id: a.listingId, report_reason: "spam", note: "x" }, w.clock.now);
    await expectContract("createBan", await ban(mod.cookie, flaggedCase, a.launchId, "evidence"), 422);
    expect((await w.repos.accounts.get(a.maker.account.id))!.state).toBe("active");
  });
  test("the Maker's notice names the reason but does not copy the Moderator's evidence", async () => {
    const a = await revealed();
    const mod = await signInModerator(w);
    await ban(mod.cookie, a.caseId, a.launchId, "SECRET-EVIDENCE: voters 1 to 37 share one network");
    const notice = (await w.repos.notices.unread(a.maker.account.id)).find((n) => n.kind === "ban")!;
    expect(notice.body).not.toContain("SECRET-EVIDENCE");
    expect(w.mail.sent.find((m) => m.kind === "ban")!.body).not.toContain("SECRET-EVIDENCE");
    expect(notice.body).toMatch(/appeal/i);
  });
  test("awards of the banned launch are taken back and come back when the appeal is upheld", async () => {
    const a = await revealed();
    for (let i = 0; i < 10; i++) { // a day only has awards with 10 launches (AC-28), so the day is filled up first
      const o = await liveLaunch(w, { state: "revealed", day: a.day });
      await w.repos.launches.writeResults(a.day, [{ launch_id: o.launchId, rank: i + 2, score: 0, votes_received: 1, nc_automated: 0, nc_coordinated: 0, nc_low_trust: 0, rules_version: "t" }], w.clock.now);
    }
    await w.repos.launches.issueAward({ period_kind: "day", period_key: a.day, place: 1, launch_id: a.launchId }, w.clock.now);
    const mod = await signInModerator(w);
    await ban(mod.cookie, a.caseId, a.launchId, "evidence");
    expect(await w.repos.launches.listAwards(a.launchId)).toHaveLength(0);
    const appeal: any = await (await w.call("POST", "/api/v1/me/appeals", { cookie: a.maker.cookie, body: { note: "Not me" } })).json();
    await decide(mod.cookie, appeal.id, "upheld", "Weak evidence.");
    expect(await w.repos.launches.listAwards(a.launchId)).toHaveLength(1);
  });
});

describe("a correction keeps the reason of each vote (review 39)", () => {
  test("votes the Moderator proved coordinated stay coordinated, not automated", async () => {
    const { launchId, day } = await liveLaunch(w);
    const voters = await castAndReveal(w, launchId, day, 2);
    const mod = await signInModerator(w);
    await w.call("POST", `/api/v1/mod/days/${day}/corrections`, {
      cookie: mod.cookie,
      body: { zeroed: [{ launch_id: launchId, voter_ids: [voters[0].account.id], reason: "coordinated" }], correction_note: "One group." },
    });
    const scores = await w.deps.dayVotes.scores(day, launchId);
    const row = (scores as any).rows.find((s: any) => s.voter_id === voters[0].account.id);
    expect(row.trust).toBe(0);
    expect(row.reason).toBe("coordinated");
  });
});
