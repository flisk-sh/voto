import { beforeEach, describe, expect, test } from "bun:test";
import { seedUrl, starsUrl } from "../../src/adapters/ranker/client";
import { CLAIM_TTL_MS } from "../../src/api/claims";
import { dayEndsAt, liveAt, voteLockAt } from "../../src/domain/launch/calendar";
import { runTick } from "../../src/jobs/dispatcher";
import { isEvent, makeEvent } from "../../src/jobs/events";
import { aListing } from "../fixtures";
import { castAndReveal, createWorld, liveLaunch, type World } from "../support/world";

let w: World;
const BASE = "https://ranker.example.test";
const DAY = "2026-12-10";
beforeEach(() => {
  w = createWorld();
  w.pages[seedUrl(BASE, null, 20)] = JSON.stringify({ items: [], next_cursor: null }); // seeding finished: it is not what most tests are about
});
const jobRow = (job: string, key: string) => w.repos.jobs.get(job, key);
const setDay = (day: string, state: string, revealedAt: number | null = null) =>
  w.d1.raw.run("insert or ignore into launch_day (day, created_at, updated_at) values (?, 1, 1)", [day]) && w.d1.raw.run("update launch_day set state = ?, revealed_at = ? where day = ?", [state, revealedAt, day]);

describe("day start (AC-07, AC-10)", () => {
  test("the first tick after 00:00 PT sets scheduled launches live and locks the day; an empty board read before it was never cached (review major 7)", async () => {
    const { launchId } = await liveLaunch(w, { state: "scheduled" });
    const empty = await (await w.call("GET", `/api/v1/days/${DAY}/board`)).json() as any;
    expect(empty.launches).toEqual([]);
    expect(w.cache.size()).toBe(0);
    await runTick(w.deps);
    expect((await w.repos.launches.get(launchId))!.state).toBe("live");
    expect((await w.repos.launches.getDay(DAY))!.state).toBe("live");
    const live = await (await w.call("GET", `/api/v1/days/${DAY}/board`)).json() as any;
    expect(live.launches).toHaveLength(1);
    expect((await jobRow("day_start", DAY))!.state).toBe("done");
  });
  test("a missed tick is repaired by the next one, and a rerun does nothing", async () => {
    const { launchId } = await liveLaunch(w, { state: "scheduled", day: "2026-12-10" });
    await runTick(w.deps);
    expect((await w.repos.launches.get(launchId))!.state).toBe("live");
    const before = (await jobRow("day_start", "2026-12-10"))!;
    w.clock.now += 300_000;
    await runTick(w.deps);
    expect(await jobRow("day_start", "2026-12-10")).toEqual(before);
  });
  test("a future day is left alone", async () => {
    const { launchId } = await liveLaunch(w, { state: "scheduled", day: "2026-12-20" });
    await runTick(w.deps);
    expect((await w.repos.launches.get(launchId))!.state).toBe("scheduled");
  });
  test("AC-10: Ranker stars are written once at the start and never change", async () => {
    const l = await liveLaunch(w, { state: "scheduled" });
    await w.repos.listings.update(l.listingId, { source_repo: "https://github.com/acme/notes" } as any, undefined, w.clock.now);
    w.pages[starsUrl(BASE, "https://github.com/acme/notes")] = JSON.stringify({ stars: 120 });
    await runTick(w.deps);
    expect((await w.repos.launches.get(l.launchId))!.stars_frozen).toBe(120);
    expect((await w.repos.launches.getDay(DAY))!.stars_frozen_at).not.toBeNull();
    w.pages[starsUrl(BASE, "https://github.com/acme/notes")] = JSON.stringify({ stars: 999 });
    w.clock.now += 300_000;
    await runTick(w.deps);
    expect((await w.repos.launches.get(l.launchId))!.stars_frozen).toBe(120);
  });
  test("Ranker down: the launch still goes live, the stars are tried on 3 ticks, then the job is dead and the stars stay empty", async () => {
    const l = await liveLaunch(w, { state: "scheduled" });
    await w.repos.listings.update(l.listingId, { source_repo: "https://github.com/acme/notes" } as any, undefined, w.clock.now);
    (w.pages as any)[starsUrl(BASE, "https://github.com/acme/notes")] = { ok: false, reason: "http_503" };
    for (let i = 0; i < 4; i++) {
      await runTick(w.deps);
      w.clock.now += 300_000;
    }
    expect((await w.repos.launches.get(l.launchId))!.state).toBe("live");
    const row = (await jobRow("stars_freeze", DAY))!;
    expect(row).toMatchObject({ state: "dead", attempts: 3 });
    expect(row.last_error).toContain("Ranker unavailable");
    expect((await w.repos.launches.get(l.launchId))!.stars_frozen).toBeNull();
    expect(w.fetcherFor!.calls.filter((u) => u.includes("/stars")).length).toBeLessThanOrEqual(1); // the last tick made no call: the key is dead
  });
  // Review lap 3, N1: one repo Ranker cannot answer for must not stop the freeze for the launches after it.
  for (const [name, answer] of [["500", { ok: false, reason: "http_500" }], ["null stars", JSON.stringify({ stars: null })]] as const) {
    test(`N1: 20 repos, the 3rd answers ${name}: the other 19 get their stars, the failing one is tried 3 times, the job is not dead`, async () => {
      const ids: { id: string; repo: string }[] = [];
      for (let i = 0; i < 20; i++) {
        const l = await liveLaunch(w, { state: "scheduled" });
        const repo = `https://github.com/acme/r${String(i).padStart(2, "0")}`;
        await w.repos.listings.update(l.listingId, { source_repo: repo } as any, undefined, w.clock.now);
        ids.push({ id: l.launchId, repo });
        (w.pages as any)[starsUrl(BASE, repo)] = JSON.stringify({ stars: 100 + i });
      }
      const bad = [...ids].sort((a, b) => (a.id < b.id ? -1 : 1))[2]; // the 3rd in the order the job reads them
      (w.pages as any)[starsUrl(BASE, bad.repo)] = answer;
      let badReads = 0;
      for (let t = 0; t < 30; t++) {
        await runTick(w.deps);
        badReads += w.fetcherFor!.calls.filter((u) => u === starsUrl(BASE, bad.repo)).length; // each tick has its own fetcher
        w.clock.now += 300_000;
      }
      const rows = w.d1.raw.query("select id, stars_frozen from launch where day = ?").all(DAY) as { id: string; stars_frozen: number | null }[];
      expect(rows.filter((r) => r.stars_frozen !== null)).toHaveLength(19);
      expect(rows.find((r) => r.id === bad.id)!.stars_frozen).toBeNull();
      const row = (await jobRow("stars_freeze", DAY))!;
      expect(row.state).toBe("done");
      expect((await w.repos.launches.getDay(DAY))!.stars_frozen_at).not.toBeNull();
      expect(badReads).toBe(3);
    });
  }
  test("a repo Ranker does not track shows no stars and is not retried", async () => {
    const l = await liveLaunch(w, { state: "scheduled" });
    await w.repos.listings.update(l.listingId, { source_repo: "https://github.com/acme/none" } as any, undefined, w.clock.now);
    await runTick(w.deps);
    expect((await jobRow("stars_freeze", DAY))!.state).toBe("done");
    expect((await w.repos.launches.get(l.launchId))!.stars_frozen).toBeNull();
  });
});

describe("reveal hand-off", () => {
  test("a revealed day: job done, and a sealed snapshot of the day cannot be read under the revealed day's version", async () => {
    const l = await liveLaunch(w);
    await w.call("GET", `/api/v1/days/${DAY}/board`);
    const sealedVersion = (await w.repos.launches.getDay(DAY))!.updated_at;
    await castAndReveal(w, l.launchId, l.day, 1);
    await runTick(w.deps);
    expect((await jobRow("reveal_handoff", DAY))!.state).toBe("done");
    const revealedVersion = (await w.repos.launches.getDay(DAY))!.updated_at;
    expect(revealedVersion).not.toBe(sealedVersion);
    const board = await (await w.call("GET", `/api/v1/days/${DAY}/board`)).json() as any;
    expect(board.sealed).toBe(false);
  });
  test("review 41: a day with launches but no votes still has its alarm armed at day start, so it reveals on time", async () => {
    const l = await liveLaunch(w, { day: "2026-12-12", state: "scheduled" });
    w.clock.now = liveAt(l.day) + 60_000;
    await runTick(w.deps);
    expect(w.alarms.get(l.day)).toEqual([voteLockAt(l.day)]);
    w.clock.now = voteLockAt(l.day) + 1;
    await w.objs.get(l.day)!.alarm(); // the lock alarm re-arms for the day's end
    expect(w.alarms.get(l.day)!.at(-1)).toBe(dayEndsAt(l.day));
    w.clock.now = dayEndsAt(l.day) + 5;
    await w.objs.get(l.day)!.alarm();
    expect((await w.repos.launches.getDay(l.day))!.state).toBe("revealed"); // on the alarm, not 30 minutes later by the re-arm
  });
  test("a day that cannot be scored: one late email with the reason, one more after 12 tries, then hourly tries that never stop", async () => {
    const l = await liveLaunch(w);
    const tried: number[] = [];
    (w.deps.dayVotes as any).rearm = async () => { tried.push(w.clock.now); return { error: "trust rules unavailable: not set" }; };
    w.clock.now = dayEndsAt(l.day) + 60_000;
    await runTick(w.deps);
    expect(tried).toHaveLength(0); // the day's own alarm goes first
    w.clock.now = dayEndsAt(l.day) + 16 * 60_000;
    const report = await runTick(w.deps);
    expect(tried).toHaveLength(1);
    expect(report.sealedLate).toEqual([`${l.day}: trust rules unavailable: not set`]);
    expect(w.mail.sent.map((m) => m.kind)).toEqual(["ops_alert"]);
    expect(w.mail.sent[0]!.body).toContain("trust rules unavailable: not set");
    for (let i = 0; i < 12; i++) { w.clock.now += 300_000; await runTick(w.deps); }
    expect((await jobRow("reveal_handoff", l.day))!.state).toBe("failed");
    expect(w.mail.sent).toHaveLength(2);
    const before = tried.length;
    for (let i = 0; i < 12; i++) { w.clock.now += 300_000; await runTick(w.deps); }
    expect(tried.length - before).toBe(1); // slower now
    expect(w.mail.sent).toHaveLength(2);
    expect((await w.repos.launches.getDay(l.day))!.state).toBe("live"); // the board stays sealed: the safe failure
  });
  test("a day whose alarm failed is scored by the hand-off, also when no email can be sent", async () => {
    const l = await liveLaunch(w);
    (w.deps as any).config = { ...w.deps.config, ownerEmail: null };
    w.clock.now = dayEndsAt(l.day) + 20 * 60_000;
    await runTick(w.deps);
    expect((await w.repos.launches.getDay(l.day))!.state).toBe("revealed");
    expect((await jobRow("reveal_handoff", l.day))!.state).toBe("done");
  });
  test("a day given up weeks ago opens by itself once its cause is fixed", async () => {
    const l = await liveLaunch(w);
    const rules = w.dayEnv.TRUST_RULES;
    w.dayEnv.TRUST_RULES = "";
    w.clock.now = dayEndsAt(l.day) + 22 * 86_400_000;
    w.d1.raw.run("insert into job_run (id, job, run_key, state, attempts, last_error, created_at, updated_at) values ('old', 'reveal_handoff', ?, 'dead', 12, 'x', 1, ?)", [l.day, w.clock.now]);
    expect((await runTick(w.deps)).sealedLate).toEqual([`${l.day}: trust rules unavailable: not set`]);
    w.dayEnv.TRUST_RULES = rules;
    w.clock.now += 300_000;
    expect((await runTick(w.deps)).sealedLate).toBeUndefined();
    expect((await w.repos.launches.getDay(l.day))!.state).not.toBe("live");
    expect((await w.repos.launches.get(l.launchId))!.state).toBe("revealed");
  });
});

describe("awards (AC-28)", () => {
  async function dayWithLaunches(day: string, n: number, revealedAt: number, scoreOf = (i: number) => 100 - i) {
    const ids: { launchId: string; listingId: string }[] = [];
    for (let i = 0; i < n; i++) ids.push(await liveLaunch(w, { day, state: "revealed" }));
    setDay(day, "revealed", revealedAt);
    await w.repos.launches.writeResults(day, ids.map((l, i) => ({ launch_id: l.launchId, rank: i + 1, score: scoreOf(i), votes_received: 1, nc_automated: 0, nc_coordinated: 0, nc_low_trust: 0, rules_version: "t" })), revealedAt);
    return ids;
  }
  const awardsOf = (kind: string) => w.d1.raw.query("select period_kind, period_key, place, launch_id, issued_at from award where period_kind = ? order by period_key, place").all(kind) as any[];

  test("not before the 3-day window ends", async () => {
    await dayWithLaunches("2026-12-08", 10, w.clock.now - 86_400_000);
    await runTick(w.deps);
    expect((await w.repos.launches.getDay("2026-12-08"))!.state).toBe("revealed");
    expect(awardsOf("day")).toEqual([]);
  });
  test("after the window: the day is final and the top 3 get a day award with the date earned", async () => {
    const ids = await dayWithLaunches("2026-12-05", 10, w.clock.now - 4 * 86_400_000);
    await runTick(w.deps);
    expect((await w.repos.launches.getDay("2026-12-05"))!.state).toBe("final");
    const a = awardsOf("day");
    expect(a.map((x) => [x.place, x.launch_id])).toEqual([[1, ids[0].launchId], [2, ids[1].launchId], [3, ids[2].launchId]]);
    expect(a.every((x) => x.issued_at === w.clock.now)).toBe(true);
  });
  test("only a period with 10 or more launches gets awards", async () => {
    await dayWithLaunches("2026-12-05", 9, w.clock.now - 4 * 86_400_000);
    await runTick(w.deps);
    expect((await w.repos.launches.getDay("2026-12-05"))!.state).toBe("final");
    expect(awardsOf("day")).toEqual([]);
  });
  test("a rerun issues nothing twice; awarded winners lose their cached badge", async () => {
    const ids = await dayWithLaunches("2026-12-05", 10, w.clock.now - 4 * 86_400_000);
    await w.deps.snapshots.put("badge", ids[0].listingId, "revealed", "old");
    await runTick(w.deps);
    expect(await w.deps.snapshots.get("badge", ids[0].listingId, "revealed")).toBeNull();
    w.clock.now += 300_000;
    await runTick(w.deps);
    w.d1.raw.run("delete from job_run where job = 'awards'");
    await runTick(w.deps);
    expect(awardsOf("day")).toHaveLength(3);
  });
  test("a finished week gets its awards once every day of it is final", async () => {
    // ISO week 2026-W49 is Mon Nov 30 to Sun Dec 6
    const old = w.clock.now - 5 * 86_400_000;
    await dayWithLaunches("2026-12-01", 5, old);
    await dayWithLaunches("2026-12-02", 5, old, (i) => 50 - i);
    await runTick(w.deps);
    const week = awardsOf("week");
    expect(week.map((x) => [x.period_key, x.place])).toEqual([["2026-W49", 1], ["2026-W49", 2], ["2026-W49", 3]]);
    expect(awardsOf("day")).toEqual([]);
    expect(awardsOf("month")).toEqual([]); // December is still running
  });
  test("a finished month gets its awards", async () => {
    const old = w.clock.now - 20 * 86_400_000;
    await dayWithLaunches("2026-11-03", 6, old);
    await dayWithLaunches("2026-11-17", 6, old, (i) => 40 - i);
    await runTick(w.deps);
    expect(awardsOf("month").map((x) => [x.period_key, x.place])).toEqual([["2026-11", 1], ["2026-11", 2], ["2026-11", 3]]);
  });
  test("a week with a day still inside its window gets nothing yet", async () => {
    const old = w.clock.now - 20 * 86_400_000;
    await dayWithLaunches("2026-11-03", 6, old);
    await dayWithLaunches("2026-11-04", 6, w.clock.now - 86_400_000);
    await runTick(w.deps);
    expect(awardsOf("week")).toEqual([]);
  });
});

describe("seeding (ADR-0013, AC-30)", () => {
  const item = (n: number) => ({ name: `Seed ${n}`, tagline: `Tag ${n}`, website_url: `https://seed${n}.example.test`, logo_url: null, category: "tools" });
  test("a batch saves unclaimed listings, skips known products, stores the cursor and continues next tick until done", async () => {
    const known = w.deps.newId();
    await w.repos.listings.create({ ...aListing({ id: known, origin: "seed" }), product_key: "seed1.example.test" }, w.clock.now);
    w.pages[seedUrl(BASE, null, 20)] = JSON.stringify({ items: [item(1), item(2)], next_cursor: "c1" });
    w.pages[seedUrl(BASE, "c1", 20)] = JSON.stringify({ items: [item(3)], next_cursor: null });
    await runTick(w.deps);
    const s2 = (await w.repos.listings.getByProductKey("seed2.example.test"))!;
    expect(s2).toMatchObject({ origin: "seed", maker_id: null, name: "Seed 2" });
    expect((await w.repos.listings.getByProductKey("seed1.example.test"))!.id).toBe(known);
    expect((await jobRow("seed", "seed"))!).toMatchObject({ state: "running", cursor: "c1" });
    w.clock.now += 300_000;
    await runTick(w.deps);
    expect(await w.repos.listings.getByProductKey("seed3.example.test")).not.toBeNull();
    expect((await jobRow("seed", "seed"))!.state).toBe("done");
    w.clock.now += 300_000;
    await runTick(w.deps);
    expect(w.fetcherFor!.calls.filter((u) => u.startsWith(BASE))).toEqual([]); // finished: no more calls to Ranker for seeding
  });
  test("an item with an empty name is skipped; the rest of the batch is saved (N10)", async () => {
    w.pages[seedUrl(BASE, null, 20)] = JSON.stringify({ items: [{ ...item(1), name: "   " }, item(2)], next_cursor: null });
    await runTick(w.deps);
    expect(await w.repos.listings.getByProductKey("seed1.example.test")).toBeNull();
    expect(await w.repos.listings.getByProductKey("seed2.example.test")).not.toBeNull();
    expect((await jobRow("seed", "seed"))!.state).toBe("done");
  });

  test("3 failures in a row: dead and the owner is told; nothing else waits", async () => {
    delete w.pages[seedUrl(BASE, null, 20)];
    for (let i = 0; i < 4; i++) {
      await runTick(w.deps);
      w.clock.now += 300_000;
    }
    expect(await jobRow("seed", "seed")).toMatchObject({ state: "dead", attempts: 3 });
    expect(w.mail.sent.filter((m) => m.kind === "ops_alert")).toHaveLength(1);
  });
  test("a seeded listing never launches and takes no votes until claimed (AC-30)", async () => {
    w.pages[seedUrl(BASE, null, 20)] = JSON.stringify({ items: [item(1)], next_cursor: null });
    await runTick(w.deps);
    const listing = (await w.repos.listings.getByProductKey("seed1.example.test"))!;
    const m = await w.signIn();
    const res = await w.call("POST", "/api/v1/listings", { cookie: m.cookie, body: { listing: { name: "x", tagline: "y", website_url: "https://seed1.example.test", category: "c", kind: "software", platforms: ["web"], pricing_model: "free" }, day: "2026-12-15" } });
    expect(res.status).toBe(409);
    expect(((await res.json()) as any).details.listing_id).toBe(listing.id);
  });
});

describe("dispatcher", () => {
  test("every job shares one fetcher, so one budget of outside calls covers the tick; a throwing job does not stop the rest", async () => {
    const seen: unknown[] = [];
    const report = await runTick(w.deps, {
      a: async (ctx) => void seen.push(ctx.fetcher),
      b: async () => {
        throw new Error("boom");
      },
      c: async (ctx) => void seen.push(ctx.fetcher),
    });
    expect(seen[0]).toBe(seen[1]);
    expect(report.ran).toEqual(["a", "c", "housekeeping"]);
    expect(report.failed).toEqual([{ job: "b", error: "boom" }]);
  });
  test("housekeeping closes expired claim codes and removes job rows older than 90 days", async () => {
    const id = w.deps.newId();
    await w.repos.listings.create({ ...aListing({ id, origin: "seed" }) }, w.clock.now);
    const m = await w.signIn();
    const c: any = await (await w.call("POST", `/api/v1/listings/${id}/claims`, { cookie: m.cookie })).json();
    w.d1.raw.run("insert into job_run (id, job, run_key, state, attempts, created_at, updated_at) values ('old', 'seed', 'old', 'done', 1, ?, ?)", [w.clock.now - 91 * 86_400_000, w.clock.now]);
    w.clock.now += CLAIM_TTL_MS + 1000;
    await runTick(w.deps);
    expect((await w.repos.listings.getClaim(c.id))!.state).toBe("expired");
    expect(await jobRow("seed", "old")).toBeNull();
  });
  test("usage alerts: requests over 80,000 after 18:00 PT and D1 reads over 4 million, each sent once a day", async () => {
    let usage = { requests: 90_000, d1_reads: 5_000_000 };
    w.deps.usage = async () => usage;
    await runTick(w.deps); // 01:01 PT: the request alert waits for 18:00, the read alert does not
    expect(w.mail.sent).toHaveLength(1);
    w.clock.now = liveAt("2026-12-10") + 18 * 3600_000;
    await runTick(w.deps);
    await runTick(w.deps);
    expect(w.mail.sent).toHaveLength(2);
    expect(w.mail.sent.every((m) => m.kind === "ops_alert")).toBe(true);
    usage = { requests: 100, d1_reads: 100 };
    w.clock.now += 86_400_000;
    await runTick(w.deps);
    expect(w.mail.sent).toHaveLength(2);
  });
});

describe("events", () => {
  test("an event carries the required fields and unknown ones are ignored", () => {
    const e = makeEvent("day.started", "2026-12-10", { day: "2026-12-10" }, w.clock.now, w.deps.newId());
    expect(isEvent(e)).toBe(true);
    expect(isEvent({ ...e, extra: 1 })).toBe(true);
    expect(isEvent({ ...e, event_type: "other" })).toBe(false);
    expect(isEvent({ ...e, run_key: undefined })).toBe(false);
  });
});

// Review major 29: alerts that cannot reach the owner must say so, never look sent.
describe("owner alerts are loud when they cannot be sent (review 29)", () => {
  test("no OWNER_EMAIL: the late-reveal alert fails the job, is not marked sent, and goes out once the address is set", async () => {
    const l = await liveLaunch(w);
    (w.deps.dayVotes as any).rearm = async () => ({ error: "not scored" });
    (w.deps as any).config = { ...w.deps.config, ownerEmail: null };
    w.clock.now = dayEndsAt(l.day) + 16 * 60_000;
    await runTick(w.deps);
    const row = await jobRow("reveal_handoff", `alert:reveal:${l.day}`);
    expect(row!.state).toBe("failed"); // recorded as failed, with the reason, not marked done
    expect(JSON.stringify(row)).toContain("OWNER_EMAIL");
    expect(w.mail.sent).toHaveLength(0);
    (w.deps as any).config = { ...w.deps.config, ownerEmail: "owner@example.test" };
    w.clock.now += 300_000;
    await runTick(w.deps);
    expect(w.mail.sent.map((m) => m.kind)).toEqual(["ops_alert"]);
  });
  test("R29: a usage query that fails tells the owner once a day, loudly", async () => {
    w.deps.usage = async () => { throw new Error("Cloudflare answered 403"); };
    await runTick(w.deps);
    const failed = w.mail.sent.filter((m) => /usage query failed/i.test(m.subject));
    expect(failed).toHaveLength(1);
    expect(failed[0]!.body).toContain("403");
    await runTick(w.deps);
    expect(w.mail.sent.filter((m) => /usage query failed/i.test(m.subject))).toHaveLength(1);
  });
  test("the tick report says what the usage check found: ok, failed with the reason, or off", async () => {
    w.deps.usage = async () => ({ requests: 1, d1_reads: 1 });
    expect((await runTick(w.deps)).usage).toBe("ok");
    w.deps.usage = async () => { throw new Error("Cloudflare answered 403"); };
    expect((await runTick(w.deps)).usage).toBe("failed: Cloudflare answered 403");
    w.deps.usage = undefined;
    expect((await runTick(w.deps)).usage).toBe("off");
  });
  test("no usage source: the owner is told once a week that usage alerts are off and to read the numbers by hand", async () => {
    w.deps.usage = undefined;
    await runTick(w.deps);
    const off = w.mail.sent.filter((m) => /usage alerts are off/i.test(m.subject));
    expect(off).toHaveLength(1);
    expect(off[0]!.body).toMatch(/dashboard/i);
    await runTick(w.deps);
    expect(w.mail.sent.filter((m) => /usage alerts are off/i.test(m.subject))).toHaveLength(1); // not again the same week
    w.clock.now += 8 * 86_400_000;
    await runTick(w.deps);
    expect(w.mail.sent.filter((m) => /usage alerts are off/i.test(m.subject))).toHaveLength(2);
  });
});

describe("the usage source from an optional read-only token (review 29)", () => {
  test("Cloudflare's GraphQL answer becomes requests and D1 rows read; no token means no source", async () => {
    const { cloudflareUsage, usageSource } = await import("../../src/adapters/usage/cloudflare");
    const seen: { url: string; auth: string | null; body: string }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      seen.push({ url, auth: new Headers(init?.headers).get("authorization"), body: String(init?.body) });
      return new Response(JSON.stringify({ data: { viewer: { accounts: [{ workersInvocationsAdaptive: [{ sum: { requests: 1234 } }], d1AnalyticsAdaptiveGroups: [{ sum: { rowsRead: 5678 } }] }] } } }), { status: 200 });
    }) as unknown as typeof fetch;
    const u = await cloudflareUsage({ token: "test-token", accountId: "acct", now: w.clock.now, f });
    expect(u).toEqual({ requests: 1234, d1_reads: 5678 });
    expect(seen[0]!.url).toBe("https://api.cloudflare.com/client/v4/graphql");
    expect(seen[0]!.auth).toBe("Bearer test-token");
    const broken = (res: () => Response) => cloudflareUsage({ token: "t", accountId: "a", now: w.clock.now, f: (async () => res()) as unknown as typeof fetch });
    await expect(broken(() => new Response("no", { status: 500 }))).rejects.toThrow(/500/); // R29: a broken query is an error, not a quiet null
    await expect(broken(() => new Response(JSON.stringify({ errors: [{ message: "bad token" }] }), { status: 200 }))).rejects.toThrow(/bad token/);
    await expect(broken(() => new Response(JSON.stringify({ data: { viewer: { accounts: [] } } }), { status: 200 }))).rejects.toThrow(/no account/);
    expect(usageSource({})).toBeUndefined();
    expect(usageSource({ CF_ANALYTICS_TOKEN: "t" })).toBeUndefined(); // the account id is needed too
    expect(typeof usageSource({ CF_ANALYTICS_TOKEN: "t", CF_ACCOUNT_ID: "a" })).toBe("function");
  });
});
