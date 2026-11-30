import { beforeEach, describe, expect, test } from "bun:test";
import { dayEndsAt, liveAt, voteLockAt } from "../../src/domain/launch/calendar";
import { scanBody, scanJson, scanMarkup } from "../../src/domain/seal/scan";
import { runTick } from "../../src/jobs/dispatcher";
import { probeSealedDay, probeStart, sealedSurfaces, sealProbe } from "../../src/jobs/seal-probe";
import { page } from "../support/render";
import { castAndReveal, createWorld, liveLaunch, signInModerator, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld();
});

const submit = (cookie: string, day: string, over: object = {}) =>
  w.call("POST", "/api/v1/listings", {
    cookie,
    body: { listing: { name: "Acme Notes", tagline: "Notes that sync", website_url: `https://acme-${w.seq}.example.test`, category: "productivity", kind: "software", platforms: ["web"], pricing_model: "free", ...over }, day },
  });
const vote = (cookie: string, launchId: string) => w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie, body: { turnstile_token: "ok" } });

describe("the whole launch, end to end (AC-01, AC-02, AC-13, AC-14, AC-21)", () => {
  test("sign in, submit, go live, vote, take back, lock, reveal, results, Maker totals, badge", async () => {
    const maker = await w.signIn();
    const day = "2026-12-13";
    const created = await submit(maker.cookie, day);
    expect(created.status).toBe(201);
    const { listing, launch } = (await created.json()) as { listing: { id: string }; launch: { id: string; state: string } };
    expect(launch.state).toBe("scheduled");

    // the day starts: the launch goes live on the first tick after 00:01 PT
    w.clock.now = liveAt(day) + 60_000;
    expect((await runTick(w.deps)).failed).toEqual([]);
    expect((await w.repos.launches.get(launch.id))!.state).toBe("live");

    // voters vote; one takes it back; the Maker votes for their own launch and looks the same
    const [a, b, c] = [await w.signIn({}, 40), await w.signIn({}, 40), await w.signIn()];
    expect((await vote(a.cookie, launch.id)).status).toBe(200);
    expect((await vote(b.cookie, launch.id)).status).toBe(200);
    expect((await vote(c.cookie, launch.id)).status).toBe(200);
    expect((await w.call("DELETE", `/api/v1/launches/${launch.id}/vote`, { cookie: c.cookie })).status).toBeLessThan(300);
    expect((await vote(maker.cookie, launch.id)).status).toBe(200);

    // sealed phase: nothing leaks on any surface, for anyone
    const sealed = await probeSealedDay(w.deps, day);
    expect(sealed.checked).toBeGreaterThan(5);
    expect(sealed.leaks).toEqual([]);

    // the lock
    w.clock.now = voteLockAt(day) + 1000;
    expect(((await (await vote(c.cookie, launch.id)).json()) as { code: string }).code).toBe("vote.locked");

    // the reveal
    w.clock.now = dayEndsAt(day) + 5;
    await w.objs.get(day)!.alarm();
    const results = (await (await w.call("GET", `/api/v1/days/${day}/results`)).json()) as { items: { rank: number; launch: { listing_id: string } }[] };
    expect(results.items.map((i) => i.rank)).toEqual([1]);
    const mine = (await (await w.call("GET", `/api/v1/launches/${launch.id}/results`, { cookie: maker.cookie })).json()) as { maker_view: { votes_received: number } };
    expect(mine.maker_view.votes_received).toBe(3); // a, b and the Maker's own (self vote counted as received, scored zero)
    const publicView = (await (await w.call("GET", `/api/v1/launches/${launch.id}/results`, { cookie: a.cookie })).json()) as Record<string, unknown>;
    expect(publicView.maker_view).toBeUndefined();

    // the badge now shows the rank
    const badge = await w.call("GET", `/badge/${listing.id}.svg`);
    expect(await badge.text()).toContain("Rank #1");
    expect((await page(w, `/days/${day}`)).text).toContain("Acme Notes");
  });
});

describe("the sealed phase over every surface (AC-01, AC-02)", () => {
  test("anonymous, Voter and Maker fetch the pages, API responses, snapshots and badge and find no count, rank or score", async () => {
    const l = await liveLaunch(w);
    await liveLaunch(w);
    const voter = await w.signIn({}, 40);
    await vote(voter.cookie, l.launchId);
    const day = l.day;
    const paths = (await sealedSurfaces(w.deps, day)).map((s) => s.path);
    expect(paths.length).toBeGreaterThan(10);
    for (const cookie of [undefined, voter.cookie, l.maker.cookie]) {
      for (const path of paths) {
        const res = path.startsWith("/api/") || path.startsWith("/badge/")
          ? await w.call("GET", path, { cookie })
          : (await page(w, path, cookie)).html;
        const body = typeof res === "string" ? res : await res.text();
        const type = typeof res === "string" ? "text/html" : (res.headers.get("content-type") ?? "");
        // a person's own marks ("My votes: 2") are theirs alone, never a tally of anyone else
        expect(scanBody(body.replace(/My votes: \d+/g, ""), type, path)).toEqual([]);
      }
    }
  });
  test("the Maker's own pages show no count and no rank for their launch or any other (AC-02)", async () => {
    const l = await liveLaunch(w);
    await liveLaunch(w);
    const v = await w.signIn({}, 40);
    await vote(v.cookie, l.launchId);
    for (const path of ["/", `/listings/${l.listingId}`, "/me/launches", `/me/launches/${l.launchId}/results`, `/me/launches/${l.launchId}/badge`]) {
      const p = await page(w, path, l.maker.cookie);
      expect(p.status).toBe(200);
      expect(scanMarkup(p.html.replace(/My votes: \d+/g, ""), path)).toEqual([]);
    }
  });
  test("a Moderator opening vote detail on the sealed day sees nothing about votes (AC-21)", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn({}, 40);
    await vote(v.cookie, l.launchId);
    const mod = await signInModerator(w);
    const res = await w.call("GET", `/api/v1/mod/launches/${l.launchId}/votes`, { cookie: mod.cookie });
    expect(res.status).toBe(409);
    const body = await res.text();
    expect(JSON.parse(body).code).toBe("day.sealed");
    expect(body).not.toContain(v.account.id);
    const caseId = w.deps.newId();
    await w.repos.moderation.createCase({ id: caseId, kind: "ban_review", launch_id: l.launchId, listing_id: l.listingId } as any, w.clock.now);
    const p = await page(w, `/mod/cases/${caseId}`, mod.cookie);
    expect(p.text).toContain("The day is still sealed.");
    expect(p.html).not.toContain(v.account.id);
  });
  test("a page that gains a count, a rank or a score fails the scan, so the build fails", () => {
    expect(scanMarkup("<p>12 votes</p>", "/x").length).toBe(1);
    expect(scanMarkup("<p>Rank #2</p>", "/x").length).toBeGreaterThan(0);
    expect(scanMarkup("<p>Score: 90</p>", "/x").length).toBe(1);
    expect(scanMarkup('<script>{"rank":2}</script>', "/x").length).toBe(1);
    expect(scanJson({ launches: [{ name: "a", rank: 1 }] }, "/api").map((l) => l.what)).toEqual(["field $.launches[0].rank"]);
    expect(scanJson({ launches: [{ name: "a", stars_frozen: 10 }] }, "/api")).toEqual([]);
    expect(scanMarkup("<p>Votes are sealed until the day ends.</p>", "/x")).toEqual([]);
  });
});

describe("the daily seal probe (AC-02, review major 30)", () => {
  const ctx = () => ({ deps: w.deps, fetcher: w.deps.fetcher(), now: w.clock.now });
  const plantLeak = async (l: { day: string }) => {
    const version = (await w.repos.launches.getDay(l.day))!.updated_at;
    await w.deps.snapshots.put("board", l.day, "sealed", JSON.stringify({ day: l.day, sealed: true, vote_lock_at: "2026-12-11T05:59:00.000Z", next_day_starts_at: "2026-12-11T08:01:00.000Z", launches: [{ launch_id: "x", listing_id: "y", name: "x", tagline: "t", category: "c", kind: "software", platforms: ["web"], pricing_model: "free", price_summary: "Free", rank: 1 }] }), version);
  };
  test("N: the probe also reads the stored phone copy of the board, not only the desktop copy", async () => {
    const l = await liveLaunch(w);
    const version = (await w.repos.launches.getDay(l.day))!.updated_at;
    // the phone copy is stored under its own key (the User-Agent decides the layout); a leak that only it holds is not seen by a desktop read
    await w.deps.snapshots.put("page", l.day, "sealed", "<!doctype html><html><body><main><p>Maker Product</p><p>12 votes</p></main></body></html>", `${version}-m`, 60);
    const surfaces = await sealedSurfaces(w.deps, l.day);
    expect(surfaces.some((s) => s.path === "/" && s.phone)).toBe(true);
    const res = await probeSealedDay(w.deps, l.day);
    expect(res.leaks.length).toBeGreaterThan(0);
    expect(res.leaks[0]!.where).toContain("phone");
  });
  test("N7: a probe tick looks at no more than 2 surfaces, so its CPU does not depend on how many the quota would allow", async () => {
    for (let i = 0; i < 12; i++) await liveLaunch(w);
    const l = await liveLaunch(w);
    w.clock.now = probeStart(l.day) + 60_000;
    const surfaces = await sealedSurfaces(w.deps, l.day);
    expect(surfaces.length).toBeGreaterThan(40);
    let seen = 0;
    for (let t = 0; t < 6; t++) {
      await sealProbe(ctx());
      const row = await w.repos.jobs.get("seal_probe", l.day);
      const next = row?.cursor ? JSON.parse(row.cursor).next : 0;
      expect(next - seen).toBeLessThanOrEqual(2);
      seen = next;
      w.clock.now += 5 * 60_000;
    }
    expect(seen).toBe(12); // it still moves every tick
  });
  test("N7: the whole day's surfaces are covered well before the vote lock at the 2 a tick pace", async () => {
    for (let i = 0; i < 12; i++) await liveLaunch(w);
    const l = await liveLaunch(w);
    w.clock.now = probeStart(l.day) + 60_000;
    const total = (await sealedSurfaces(w.deps, l.day)).length;
    let ticks = 0;
    while (w.clock.now < voteLockAt(l.day) && (await w.repos.jobs.get("seal_probe", l.day))?.state !== "done") {
      await sealProbe(ctx());
      w.clock.now += 5 * 60_000;
      ticks++;
    }
    expect((await w.repos.jobs.get("seal_probe", l.day))!.state).toBe("done");
    expect(ticks).toBeGreaterThanOrEqual(Math.ceil(total / 2));
    expect(ticks).toBeLessThan(120); // 10 hours of 5-minute ticks
  });
  test("it stays quiet outside its window and when the day is clean", async () => {
    const l = await liveLaunch(w);
    w.clock.now = probeStart(l.day) + 60_000;
    expect((await runTick(w.deps)).failed).toEqual([]);
    expect(w.mail.sent.filter((m) => m.kind === "ops_alert")).toEqual([]);
  });
  test("a leaked count in a cached page emails the owner once, however many ticks run, and the run is recorded as a seal_probe job", async () => {
    const l = await liveLaunch(w);
    await plantLeak(l);
    w.clock.now = probeStart(l.day) + 60_000;
    for (let i = 0; i < 20; i++) { // 2 surfaces a tick: the whole day takes about a dozen ticks
      await sealProbe(ctx());
      w.clock.now += 5 * 60_000;
    }
    const alerts = w.mail.sent.filter((m) => m.kind === "ops_alert");
    expect(alerts.length).toBe(1);
    expect(alerts[0]!.body).toMatch(/tally field/); // the first slice already finds it in the page's own data
    expect((await w.repos.jobs.get("seal_probe", l.day))!.state).toBe("done");
    expect((await w.repos.jobs.get("seal_probe", l.day))!.cursor).toContain("field $.launches[0].rank"); // and the whole day was still scanned: the API copy too
    expect(await w.repos.jobs.get("reveal_handoff", `alert:seal:${l.day}`)).toBeNull(); // it no longer borrows the reveal job's name
    expect((await w.repos.jobs.get("seal_probe", `alert:seal:${l.day}`))!.state).toBe("done");
  });
  test("a failed alert email is tried again on later ticks, long after 12:10", async () => {
    const l = await liveLaunch(w);
    await plantLeak(l);
    let up = false;
    w.deps.sendMail = async (m) => (up ? w.mail.send(m) : { sent: false });
    w.clock.now = probeStart(l.day) + 60_000;
    for (let i = 0; i < 4; i++) { await sealProbe(ctx()); w.clock.now += 5 * 60_000; }
    expect(w.mail.sent).toEqual([]);
    up = true;
    w.clock.now = probeStart(l.day) + 3 * 3600_000;
    await sealProbe(ctx());
    expect(w.mail.sent.filter((m) => m.kind === "ops_alert").length).toBe(1);
  });
  test("it works in slices under the quota: 40 launches, every tick stays within 50 subrequests, and the whole sample is checked", async () => {
    const ids = [];
    for (let i = 0; i < 40; i++) ids.push(await liveLaunch(w));
    w.meter.limit = 46;
    w.clock.now = probeStart(ids[0].day) + 60_000;
    let ticks = 0;
    for (; ticks < 40; ticks++) {
      w.meter.reset();
      await sealProbe(ctx());
      expect(w.meter.n).toBeLessThanOrEqual(50);
      if ((await w.repos.jobs.get("seal_probe", ids[0].day))?.state === "done") break;
      w.clock.now += 300_000;
    }
    expect((await w.repos.jobs.get("seal_probe", ids[0].day))!.state).toBe("done");
    expect(ticks).toBeGreaterThan(1);
    expect(w.mail.sent.filter((m) => m.kind === "ops_alert")).toEqual([]);
  });
  test("it looks as a Maker and as a Moderator too, and covers scheduled launches", async () => {
    const l = await liveLaunch(w);
    await signInModerator(w);
    const sched = await liveLaunch(w, { state: "scheduled" });
    const surfaces = await sealedSurfaces(w.deps, l.day);
    expect(surfaces.filter((s) => s.as === "maker").length).toBeGreaterThan(0);
    expect(surfaces.filter((s) => s.as === "moderator").map((s) => s.path)).toContain("/mod");
    expect(surfaces.map((s) => s.path)).toContain(`/listings/${sched.listingId}`);
    expect((await probeSealedDay(w.deps, l.day)).leaks).toEqual([]);
  });
  test("it runs from 12:00 PT until the vote lock and not outside that", async () => {
    const l = await liveLaunch(w);
    await plantLeak(l);
    for (const at of [probeStart(l.day) - 1000, voteLockAt(l.day) + 1000]) {
      w.clock.now = at;
      await sealProbe({ deps: w.deps, fetcher: w.deps.fetcher(), now: at });
    }
    expect(w.mail.sent.filter((m) => m.kind === "ops_alert")).toEqual([]);
  });
});

describe("the score weights votes by trust (AC-13, AC-14)", () => {
  test("a long-standing account adds more than a new one, and the new one still adds something (AC-13)", async () => {
    const [oldL, newL] = [await liveLaunch(w), await liveLaunch(w)];
    for (let i = 0; i < 10; i++) {
      await vote((await w.signIn({}, 60)).cookie, oldL.launchId);
      await vote((await w.signIn({ provider_created_at: w.clock.now - 3600_000 }, 0)).cookie, newL.launchId);
    }
    w.clock.now = dayEndsAt(oldL.day) + 5;
    await w.objs.get(oldL.day)!.alarm();
    const score = async (id: string) => ((await (await w.call("GET", `/api/v1/launches/${id}/results`)).json()) as { score: number }).score;
    const [s1, s2] = [await score(oldL.launchId), await score(newL.launchId)];
    expect(s1).toBeGreaterThan(s2);
    expect(s2).toBeGreaterThan(0);
  });
  test("automated votes add nothing, and the launch keeps what its other votes earn (AC-14)", async () => {
    const l = await liveLaunch(w);
    const good = await w.signIn({}, 60);
    await vote(good.cookie, l.launchId);
    const before = await castAndRevealScore();
    async function castAndRevealScore() {
      for (let i = 0; i < 3; i++) {
        const bot = await w.signIn({}, 60);
        await w.call("PUT", `/api/v1/launches/${l.launchId}/vote`, { cookie: bot.cookie, headers: { "user-agent": "Mozilla/5.0 HeadlessChrome/120" }, body: { turnstile_token: "ok" } }); // proven automation
      }
      w.turnstileOk = true;
      w.clock.now = dayEndsAt(l.day) + 5;
      await w.objs.get(l.day)!.alarm();
      return ((await (await w.call("GET", `/api/v1/launches/${l.launchId}/results`)).json()) as { score: number }).score;
    }
    // the same launch with only the good vote
    const w2 = createWorld();
    const l2 = await liveLaunch(w2);
    await castAndReveal(w2, l2.launchId, l2.day, 1);
    const only = ((await (await w2.call("GET", `/api/v1/launches/${l2.launchId}/results`)).json()) as { score: number }).score;
    expect(before).toBeGreaterThan(0);
    expect(before).toBe(only);
  });
  test("a failed browser check lowers trust but never zeroes the vote (ADR-0006)", async () => {
    const l = await liveLaunch(w);
    w.turnstileOk = false;
    for (let i = 0; i < 2; i++) await vote((await w.signIn({}, 60)).cookie, l.launchId);
    w.clock.now = dayEndsAt(l.day) + 5;
    await w.objs.get(l.day)!.alarm();
    const s = ((await (await w.call("GET", `/api/v1/launches/${l.launchId}/results`)).json()) as { score: number }).score;
    expect(s).toBeGreaterThan(0);
  });
});

describe("the seal probe covers what it says it covers (review lap 2: R3, R16)", () => {
  const ctx = () => ({ deps: w.deps, fetcher: w.deps.fetcher(), now: w.clock.now });
  test("R16: the Maker the probe looks as is the Maker of the launch its Maker pages name, so the Maker's badge and results pages are really scanned", async () => {
    const ids = [];
    for (let i = 0; i < 6; i++) ids.push(await liveLaunch(w)); // six Makers: the sorted sample and the table order differ
    const res = await probeSealedDay(w.deps, ids[0].day);
    expect(res.missed).toEqual([]);
    expect(res.leaks).toEqual([]);
  });
  test("R16: a leak alert that did not go out before 22:00 PT is still tried on the ticks after the vote lock", async () => {
    const l = await liveLaunch(w);
    const version = (await w.repos.launches.getDay(l.day))!.updated_at;
    await w.deps.snapshots.put("board", l.day, "sealed", JSON.stringify({ day: l.day, sealed: true, launches: [{ launch_id: "x", rank: 1 }] }), version);
    let up = false;
    w.deps.sendMail = async (m) => (up ? w.mail.send(m) : { sent: false });
    w.clock.now = voteLockAt(l.day) - 600_000;
    for (let i = 0; i < 2; i++) { await sealProbe(ctx()); w.clock.now += 300_000; }
    expect(w.mail.sent).toEqual([]);
    up = true;
    w.clock.now = voteLockAt(l.day) + 600_000;
    await sealProbe(ctx());
    expect(w.mail.sent.filter((m) => m.subject.includes("leaks a tally"))).toHaveLength(1);
  });
  test("R3: a probe that has not finished by the vote lock tells the owner once", async () => {
    const l = await liveLaunch(w);
    w.meter.limit = 12; // a starved quota: the slice stops early every tick
    w.clock.now = probeStart(l.day) + 60_000;
    await sealProbe(ctx()); // a first slice, then it stops
    expect((await w.repos.jobs.get("seal_probe", l.day))!.state).toBe("running");
    w.meter.limit = Number.POSITIVE_INFINITY;
    w.clock.now = voteLockAt(l.day) + 60_000;
    for (let i = 0; i < 3; i++) { await sealProbe(ctx()); w.clock.now += 300_000; }
    expect(w.mail.sent.filter((m) => m.subject.includes("did not finish"))).toHaveLength(1);
  });
});
