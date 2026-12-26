// The cron tick at realistic sizes (review lap 2: R2, R3, R4, R18). The earlier budget test had no repos, no history and no seed
// items, so it could not show that the day-start stars freeze, the awards re-scan and the seed batch grow past the quota.
// Free plan: 50 subrequests per invocation (D1 queries, Cache API calls, outside fetches, Durable Object calls).
import { beforeEach, describe, expect, test } from "bun:test";
import { seedUrl, starsUrl } from "../../src/adapters/ranker/client";
import { CATALOG } from "../../src/data/catalog";
import { addDays, dayEndsAt, liveAt } from "../../src/domain/launch/calendar";
import { runTick } from "../../src/jobs/dispatcher";
import { createWorld, liveLaunch, type World } from "../support/world";

const BASE = "https://ranker.example.test";
const DAY = "2026-12-10";
const HISTORY_DAYS = 70;
const PER_DAY = 12;
const HARD_CAP = 50; // the platform's number; production's meter stops at 46
let w: World;

/** 70 final days of 12 scored launches each, as a product in its third month has them. Direct inserts: the fixture is not under test. */
async function history(w: World) {
  const maker = await w.signIn();
  for (let i = 2; i < 2 + HISTORY_DAYS; i++) {
    const day = addDays(DAY, -i);
    const at = w.clock.now - i * 86_400_000;
    w.d1.raw.run("insert into launch_day (day, state, launch_count, stars_frozen_at, revealed_at, final_at, created_at, updated_at) values (?, 'final', ?, ?, ?, ?, ?, ?)", [day, PER_DAY, at, at, at, at, at]);
    for (let k = 0; k < PER_DAY; k++) {
      const listing = w.deps.newId();
      const launch = w.deps.newId();
      w.d1.raw.run("insert into listing (id, product_key, maker_id, origin, name, tagline, website_url, category, kind, platforms, pricing_model, created_at, updated_at) values (?, ?, ?, 'maker', 'P', 't', ?, 'tools', 'software', '[\"web\"]', 'free', ?, ?)", [listing, `${listing}.example.test`, maker.account.id, `https://${listing}.example.test`, at, at]);
      w.d1.raw.run("insert into launch (id, listing_id, maker_id, day, state, created_at, updated_at) values (?, ?, ?, ?, 'revealed', ?, ?)", [launch, listing, maker.account.id, day, at + k, at]);
      w.d1.raw.run("insert into launch_result (launch_id, day, rank, score, votes_received, rules_version, scored_at, updated_at) values (?, ?, ?, ?, 5, 'v1', ?, ?)", [launch, day, k + 1, 100 - k, at, at]);
    }
  }
}

/** 40 launches live today, 20 of them with a source repo (10 Ranker tracks, 10 it does not), and a Ranker seed batch of 20 new products. */
async function busyMorning() {
  w = createWorld(liveAt(DAY) + 60_000);
  await history(w);
  for (let i = 0; i < 40; i++) {
    const l = await liveLaunch(w, { state: "scheduled" });
    if (i < 20) {
      const repo = `https://github.com/acme/p${i}`;
      await w.repos.listings.update(l.listingId, { source_repo: repo } as any, undefined, w.clock.now);
      if (i < 10) w.pages[starsUrl(BASE, repo)] = JSON.stringify({ stars: 10 + i }); // the rest answer 404: untracked
    }
  }
  w.pages[seedUrl(BASE, null, 20)] = JSON.stringify({ items: Array.from({ length: 20 }, (_, i) => ({ name: `Seed ${i}`, website_url: `https://seed${i}.example.test/` })), next_cursor: null });
  w.meter.limit = 46;
  w.meter.reset(); // what setting the day up cost is not what the tick costs
  w.meter.cap = HARD_CAP; // the platform's own limit: the 51st call throws, as on Workers (review lap 3, N6)
}

async function tick() {
  w.meter.reset();
  const report = await runTick(w.deps);
  expect(w.meter.n).toBeLessThanOrEqual(HARD_CAP);
  // a job that hit the platform's limit throws and is recorded as failed: no tick may have done that
  expect(w.d1.raw.query("select count(*) n from job_run where last_error like '%Too many subrequests%'").get()).toEqual({ n: 0 } as any);
  return report;
}

describe("the cron tick at realistic sizes stays inside the per-invocation quota", () => {
  beforeEach(busyMorning);

  test("day start with 40 launches, 20 repos (10 untracked), 70 days of history and a full seed batch: every tick under 50, and the work finishes across ticks", async () => {
    const used: number[] = [];
    for (let t = 0; t < 30; t++) {
      await tick();
      used.push(w.meter.n);
      w.clock.now += 300_000;
    }
    expect(Math.max(...used)).toBeLessThanOrEqual(HARD_CAP);
    // nothing was lost: day live, every tracked launch has its stars, the untracked ones are done too, the seed batch is in
    expect((await w.repos.launches.getDay(DAY))!.state).toBe("live");
    expect((await w.repos.launches.getDay(DAY))!.stars_frozen_at).not.toBeNull();
    expect(w.d1.raw.query("select count(*) n from launch where day = ? and stars_frozen is not null").get(DAY)).toEqual({ n: 10 } as any);
    expect(w.d1.raw.query("select count(*) n from listing where origin = 'seed'").get()).toEqual({ n: 20 + CATALOG.length } as any); // Ranker's batch and Voto's own list (ADR-0016)
    expect((await w.repos.jobs.get("seed", "seed"))!.state).toBe("done");
    // 70 days of weeks and months got their awards
    expect((w.d1.raw.query("select count(*) n from award where period_kind = 'week'").get() as any).n).toBeGreaterThanOrEqual(30);
    expect((w.d1.raw.query("select count(*) n from award where period_kind = 'month'").get() as any).n).toBeGreaterThanOrEqual(6);
  });

  test("a first tick does not fail a job: nothing is left 'running' by an exception and no job is dead", async () => {
    for (let t = 0; t < 12; t++) {
      const report = await tick();
      expect(report.failed).toEqual([]); // an exception inside a tick is what "jobs.fail throws, the row stays running" looked like
      w.clock.now += 300_000;
    }
    // mentions find no discussion site in this fixture (every outside page not listed answers 404): that is not what is measured here
    expect(w.d1.raw.query("select count(*) n from job_run where state in ('failed', 'dead') and job <> 'mentions'").get()).toEqual({ n: 0 } as any);
  });

  test("once the day work is done, the day jobs cost a handful of queries however long the history is (awards re-scanned 70 days every tick)", async () => {
    for (let t = 0; t < 30; t++) { await tick(); w.clock.now += 300_000; }
    const { jobRegistry } = await import("../../src/jobs/registry");
    const ctx = { deps: w.deps, fetcher: w.deps.fetcher(), now: w.clock.now };
    w.meter.reset();
    for (const name of ["day-start", "reveal-handoff", "awards", "seed"]) await jobRegistry[name](ctx);
    expect(w.meter.n).toBeLessThanOrEqual(12);
  });
  test("N6: a 50-hour cycle of ticks with votes, emails and the usage query counted too: no tick passes the platform's 50, none throws", async () => {
    const voters = [] as Awaited<ReturnType<typeof w.signIn>>[];
    w.meter.cap = Number.POSITIVE_INFINITY; // setting up people is not what is measured
    for (let i = 0; i < 6; i++) voters.push(await w.signIn({}, 30));
    w.meter.cap = HARD_CAP;
    const launches = (w.d1.raw.query("select id from launch where day = ?").all(DAY) as { id: string }[]).map((r) => r.id);
    let peak = 0;
    let revealed = false;
    const calls = { durable: 0, mail: 0, usage: 0 };
    const baseMail = w.deps.sendMail; const baseUsage = w.deps.usage!;
    w.deps.sendMail = (m) => { calls.mail++; return baseMail(m); };
    w.deps.usage = () => { calls.usage++; return baseUsage(); };
    for (let t = 0; t < 600; t++) {
      if (t % 40 === 0 && t < 240) { // some voting traffic in the day, each vote a Durable Object call
        const v = voters[(t / 40) % voters.length]!;
        w.meter.reset();
        await w.call("PUT", `/api/v1/launches/${launches[t % launches.length]}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
        calls.durable++;
        peak = Math.max(peak, w.meter.n);
      }
      if (!revealed && w.clock.now >= dayEndsAt(DAY) + 5) { // the day object's own alarm (its own invocation) reveals the day
        await w.objs.get(DAY)!.alarm();
        revealed = true;
      }
      await tick();
      peak = Math.max(peak, w.meter.n);
      w.clock.now += 300_000;
    }
    expect(peak).toBeLessThanOrEqual(HARD_CAP);
    expect(calls.durable).toBeGreaterThan(0);
    expect(w.d1.raw.query("select count(*) n from job_run where state in ('failed', 'dead') and job <> 'mentions'").get()).toEqual({ n: 0 } as any);
  });
  test("N6: the meter counts a Durable Object call, an email and the usage query like any other subrequest, and the 51st call throws", async () => {
    w.meter.cap = Number.POSITIVE_INFINITY;
    const l = await liveLaunch(w);
    w.meter.cap = HARD_CAP;
    w.meter.reset();
    await w.deps.dayVotes.myVotes(l.day, "nobody");
    expect(w.meter.n).toBe(1);
    await w.deps.sendMail({ to: "a@b.test", subject: "s", body: "b", kind: "ops_alert" } as never);
    expect(w.meter.n).toBe(2);
    await w.deps.usage!();
    expect(w.meter.n).toBe(3);
    w.meter.n = HARD_CAP;
    await expect(w.deps.dayVotes.myVotes(l.day, "nobody")).rejects.toThrow("Too many subrequests");
  });
  test("the seal probe still progresses on a day with this much history (it was starved to {next: 0})", async () => {
    for (let t = 0; t < 30; t++) { await tick(); w.clock.now += 300_000; }
    w.clock.now = liveAt(DAY) + 12.5 * 3600_000; // inside the probe window, before the vote lock
    const progress: number[] = [];
    for (let t = 0; t < 6; t++) {
      await tick();
      const row = await w.repos.jobs.get("seal_probe", DAY);
      progress.push(row?.cursor ? JSON.parse(row.cursor).next : (row?.state === "done" ? 999 : 0));
      w.clock.now += 300_000;
    }
    expect(progress[progress.length - 1]).toBeGreaterThan(0);
    expect(progress[1]).toBeGreaterThan(0); // it moves in the first ticks, not after 24 of them
  });
});
