import { beforeEach, describe, expect, test } from "bun:test";
import type { Me } from "../../src/app/context";
import { handPickedCorrection, type ModCaseLoaderData, ModCaseView, type VoteRow } from "../../src/app/routes/modCase";
import { type CaseItem, ModQueueView } from "../../src/app/routes/modQueue";
import { html, page, text } from "../support/render";
import { castAndReveal, createWorld, liveLaunch, signInModerator, type World } from "../support/world";

const me: Me = { account: { id: "m1", provider: "github", display_name: "Mod", avatar_url: null, state: "active" }, unread_notices: 0, is_moderator: true };
const item = (o: Partial<CaseItem> = {}): CaseItem => ({ id: "c1", kind: "report", state: "open", listing_id: "p1", launch_id: null, report_reason: "spam", note: "Looks like an advert.", created_at: "2026-12-10T12:00:00.000Z", ...o });
const kase = (o: Partial<ModCaseLoaderData["c"]> = {}): ModCaseLoaderData["c"] => ({ ...item(), decision: null, decision_reason: null, ...o });
const listing = { id: "p1", name: "Acme", tagline: "Notes", website_url: "https://acme.test", category: "tools" };
const vote = (o: Partial<VoteRow> = {}): VoteRow => ({ voter_id: "11111111-aaaa", cast_at: "2026-12-10T17:00:00.000Z", provider: "github", provider_age_days: 400, voto_active_days: 90, turnstile_ok: true, is_self: false, trust: 0.9, reason: "counted", cluster_id: null, ...o });

describe("SCR-12 Moderator queue", () => {
  test("default: cases grouped by kind with counts and an open button each", () => {
    const t = text(html(<ModQueueView state="default" me={me} cases={[item(), item({ id: "c2", kind: "flagged_submission", report_reason: null }), item({ id: "c3", kind: "appeal", report_reason: null }), item({ id: "c4", kind: "relaunch_request", report_reason: null })]} />));
    for (const s of ["Flagged submissions", "Reports", "Appeals", "Relaunch requests", "Spam", "Looks like an advert."]) expect(t).toContain(s);
    expect(t).not.toContain("Ban reviews");
  });
  test("the correction window lists days that can still be re-scored (AC-22)", () => {
    const t = text(html(<ModQueueView state="default" me={me} cases={[]} correctionDays={["2026-12-09"]} />));
    expect(t).toContain("Correction window");
    expect(t).toContain("Dec 9, 2026");
  });
  test("empty and loading", () => {
    expect(text(html(<ModQueueView state="empty" me={me} cases={[]} />))).toContain("Nothing is waiting");
    expect(html(<ModQueueView state="loading" me={me} cases={[]} />)).toContain("skeleton");
  });
  test("denied: nothing about the queue is shown (AC-17)", () => {
    const t = text(html(<ModQueueView state="denied" me={{ ...me, is_moderator: false }} cases={[item()]} correctionDays={["2026-12-09"]} />));
    expect(t).toContain("You do not have access to this page.");
    expect(t).not.toMatch(/Looks like an advert|Reports|Correction window|Review queue/);
  });
});

const base = { me, c: kase(), listing };
describe("SCR-13 Moderator case", () => {
  test("flagged_submission: approve or reject with a reason (AC-11, AC-11b)", () => {
    const t = text(html(<ModCaseView {...base} state="flagged_submission" c={kase({ kind: "flagged_submission" })} />));
    for (const s of ["Acme", "Reason", "Approve", "Reject"]) expect(t).toContain(s);
  });
  test("report: dismiss or fix or remove; the reporter is told (AC-24)", () => {
    const t = text(html(<ModCaseView {...base} state="report" />));
    expect(t).toContain("Dismiss");
    expect(t).toContain("Fix or remove the listing");
    expect(t).toContain("Send decision");
  });
  test("appeal: uphold or close (AC-18)", () => {
    const t = text(html(<ModCaseView {...base} state="appeal" c={kase({ kind: "appeal" })} />));
    expect(t).toContain("Uphold the appeal");
    expect(t).toContain("Close the appeal");
  });
  test("relaunch_request: allow after a material change, or refuse (AC-09)", () => {
    const t = text(html(<ModCaseView {...base} state="relaunch_request" c={kase({ kind: "relaunch_request" })} />));
    expect(t).toContain("Allow the relaunch");
    expect(t).toContain("Refuse");
  });
  const ban = { ...base, state: "ban_review" as const, c: kase({ kind: "ban_review", launch_id: "l1" }), day: { day: "2026-12-10", state: "revealed" } };
  test("votes_sealed: detail hidden, ban and re-score disabled (AC-21)", () => {
    const h = html(<ModCaseView {...ban} votes={{ kind: "sealed" }} />);
    expect(text(h)).toContain("The day is still sealed.");
    expect(text(h)).not.toMatch(/Trust|Browser check/);
    expect(h).toMatch(/disabled[^>]*>(?:(?!<\/button>)[\s\S])*Ban with this evidence/);
  });
  test("votes_table: per-vote account, time, trust, reason and group (AC-21)", () => {
    const t = text(html(<ModCaseView {...ban} votes={{ kind: "table", rows: [vote(), vote({ voter_id: "22222222-bbbb", reason: "coordinated", cluster_id: "g7", trust: 0.1 })] }} />));
    for (const s of ["11111111", "github, 400 days old", "90 days", "passed", "0.90", "Counted", "Coordinated group", "g7"]) expect(t).toContain(s);
  });
  test("votes_expired: past the 30-day keep (AC-21)", () => {
    expect(text(html(<ModCaseView {...ban} votes={{ kind: "expired" }} />))).toContain("Vote detail is kept for 30 days after the launch day.");
  });
  test("ban_needs_evidence: the field names the problem (AC-18)", () => {
    const t = text(html(<ModCaseView {...ban} votes={{ kind: "table", rows: [vote()] }} problems={{ evidence: "Write down the evidence that the Maker organized the votes." }} />));
    expect(t).toContain("Write down the evidence that the Maker organized the votes.");
  });
  test("rescore_final: a final day cannot be re-scored (AC-22)", () => {
    const h = html(<ModCaseView {...ban} day={{ day: "2026-12-10", state: "final" }} votes={{ kind: "table", rows: [vote()] }} />);
    expect(text(h)).toContain("The correction window is closed.");
    expect(h).toMatch(/disabled[^>]*>(?:(?!<\/button>)[\s\S])*Re-score without the selected votes/);
  });
  test("already_decided: another Moderator decided first, with a link back", () => {
    const h = html(<ModCaseView {...base} state="report" conflict />);
    expect(text(h)).toContain("Another Moderator decided this case first.");
    expect(h).toContain('href="/mod"');
    expect(html(<ModCaseView {...base} state="report" c={kase({ state: "decided", decision: "dismissed" })} />)).toContain("This case was decided: dismissed.");
  });
  test("denied: nothing about the case", () => {
    const t = text(html(<ModCaseView me={{ ...me, is_moderator: false }} c={null} listing={null} state="denied" />));
    expect(t).toContain("You do not have access to this page.");
  });
});

describe("the Moderator screens through the loaders", () => {
  let w: World;
  beforeEach(() => {
    w = createWorld();
  });
  test("a person who is not a Moderator sees nothing about the queue or a case (AC-17)", async () => {
    const a = await liveLaunch(w);
    const id = w.deps.newId();
    await w.repos.moderation.createCase({ id, kind: "report", listing_id: a.listingId, opened_by: a.maker.account.id, report_reason: "spam", note: "Secret note" } as any, w.clock.now);
    const v = await w.signIn();
    for (const path of ["/mod", `/mod/cases/${id}`]) {
      const p = await page(w, path, v.cookie);
      expect(p.text).toContain("You do not have access to this page.");
      expect(p.text).not.toMatch(/Secret note|Maker Product|Reports/);
    }
  });
  test("signed out goes to sign-in", async () => {
    expect((await page(w, "/mod")).status).toBe(302);
  });
  test("a Moderator sees the open cases", async () => {
    const a = await liveLaunch(w);
    await w.repos.moderation.createCase({ id: w.deps.newId(), kind: "report", listing_id: a.listingId, opened_by: a.maker.account.id, report_reason: "wrong", note: "The price is old." } as any, w.clock.now);
    const mod = await signInModerator(w);
    const p = await page(w, "/mod", mod.cookie);
    expect(p.text).toContain("Reports");
    expect(p.text).toContain("The price is old.");
  });
  test("a Moderator opens a report case with the listing", async () => {
    const a = await liveLaunch(w);
    const id = w.deps.newId();
    await w.repos.moderation.createCase({ id, kind: "report", listing_id: a.listingId, opened_by: a.maker.account.id, report_reason: "wrong", note: "The price is old." } as any, w.clock.now);
    const mod = await signInModerator(w);
    const p = await page(w, `/mod/cases/${id}`, mod.cookie);
    expect(p.text).toContain("Maker Product");
    expect(p.text).toContain("Fix or remove the listing");
  });
  test("a ban review on a sealed day hides the votes (AC-21)", async () => {
    const a = await liveLaunch(w);
    const id = w.deps.newId();
    await w.repos.moderation.createCase({ id, kind: "ban_review", launch_id: a.launchId, listing_id: a.listingId } as any, w.clock.now);
    const mod = await signInModerator(w);
    const p = await page(w, `/mod/cases/${id}`, mod.cookie);
    expect(p.text).toContain("The day is still sealed.");
    expect(p.text).not.toContain("Browser check");
  });
  test("after the reveal the ban review shows the vote table and re-scoring is open (AC-21, AC-22)", async () => {
    const a = await liveLaunch(w);
    await castAndReveal(w, a.launchId, a.day, 2);
    const id = w.deps.newId();
    await w.repos.moderation.createCase({ id, kind: "ban_review", launch_id: a.launchId, listing_id: a.listingId } as any, w.clock.now);
    const mod = await signInModerator(w);
    const p = await page(w, `/mod/cases/${id}`, mod.cookie);
    expect(p.text).toContain("Browser check");
    expect(p.text).toContain("Ban with this evidence");
    expect(p.text).not.toContain("The correction window is closed.");
    const q = await page(w, "/mod", mod.cookie);
    expect(q.text).toContain("Ban reviews");
    expect(q.text).toContain("Correction window");
  });
  test("a final day shows the re-score as closed (AC-22)", async () => {
    const a = await liveLaunch(w);
    await castAndReveal(w, a.launchId, a.day, 2);
    await w.repos.launches.setDayState(a.day, "final", { final_at: w.clock.now }, w.clock.now);
    const id = w.deps.newId();
    await w.repos.moderation.createCase({ id, kind: "ban_review", launch_id: a.launchId, listing_id: a.listingId } as any, w.clock.now);
    const mod = await signInModerator(w);
    const p = await page(w, `/mod/cases/${id}`, mod.cookie);
    expect(p.text).toContain("The correction window is closed.");
  });
  test("an unknown case is 404", async () => {
    const mod = await signInModerator(w);
    expect((await page(w, `/mod/cases/${w.deps.newId()}`, mod.cookie)).status).toBe(404);
  });
});

// AC-22 (review 16): the Moderator picks the proven votes, not only the ones already at trust 0.
describe("SCR-13 hand-picked re-score (AC-22)", () => {
  const ban = { ...base, state: "ban_review" as const, c: kase({ kind: "ban_review", launch_id: "l1" }), day: { day: "2026-12-10", state: "revealed" } };
  const rows = [vote(), vote({ voter_id: "22222222-bbbb", trust: 0.9, reason: "counted" })];
  test("every vote has a checkbox, the picked ones are checked, and the button names the selection", () => {
    const h = html(<ModCaseView {...ban} votes={{ kind: "table", rows }} picked={["22222222-bbbb"]} />);
    expect(text(h)).toContain("Re-score without the selected votes");
    expect(text(h)).toContain("1 selected");
    expect((h.match(/type="checkbox"/g) ?? []).length).toBe(2);
    expect(h).toContain("Select vote 22222222");
  });
  test("with nothing picked the re-score button is disabled", () => {
    const h = html(<ModCaseView {...ban} votes={{ kind: "table", rows }} picked={[]} />);
    expect(h).toMatch(/disabled[^>]*>(?:(?!<\/button>)[\s\S])*Re-score without the selected votes/);
  });
  test("the request carries the picked voters, their launch and the reason", () => {
    expect(handPickedCorrection("l1", ["a", "b"], "coordinated", "")).toEqual({
      zeroed: [{ launch_id: "l1", voter_ids: ["a", "b"], reason: "coordinated" }],
      correction_note: "Votes a Moderator proved were organized were removed.",
    });
    expect(handPickedCorrection("l1", ["a"], "automated", "One bot.").correction_note).toBe("One bot.");
  });
  test("R24: the public correction note is its own field, apart from the reason only the case's people read", () => {
    const h = text(html(<ModCaseView {...ban} votes={{ kind: "table", rows }} reason="Private: voters 1 to 37 share a network." correctionNote="Some votes were removed." />));
    expect(h).toContain("Public note (optional)");
    expect(h).toContain("Everyone who opens the results reads this.");
    expect(handPickedCorrection("l1", ["a"], "coordinated", "  ").correction_note).toBe("Votes a Moderator proved were organized were removed.");
  });
  test("R10: a launch with more votes than one page offers the next page and select-all, so the hand-picked re-score reaches every vote", () => {
    const rows = [vote(), vote({ voter_id: "22222222-bbbb" })];
    const more = text(html(<ModCaseView {...ban} votes={{ kind: "table", rows, next: "22222222-bbbb" }} />));
    expect(more).toContain("Show more votes");
    expect(more).toContain("Showing 2 votes, more are waiting.");
    expect(more).toContain("Select all 2 shown");
    const all = text(html(<ModCaseView {...ban} votes={{ kind: "table", rows, next: null }} />));
    expect(all).not.toContain("Show more votes");
    expect(all).toContain("Showing all 2 votes.");
  });
});
