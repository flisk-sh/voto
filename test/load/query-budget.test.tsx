// The free plan allows 50 subrequests per invocation: D1 queries (a batch is one), Cache API calls and outside fetches share
// it (Cloudflare Workers and D1 limits pages). Every page, API read and the cron tick must stay under it with headroom,
// at the sizes a busy day brings (review blocker 5, major 32).
import { beforeEach, describe, expect, test } from "bun:test";
import { seedUrl } from "../../src/adapters/ranker/client";
import { dayEndsAt, liveAt } from "../../src/domain/launch/calendar";
import { runTick } from "../../src/jobs/dispatcher";
import { revealHandoff } from "../../src/jobs/reveal-handoff";
import { page } from "../support/render";
import { castAndReveal, createWorld, liveLaunch, type World } from "../support/world";

const DAY = "2026-12-10";
const N = 40;
let w: World;
let ids: Awaited<ReturnType<typeof liveLaunch>>[];

async function busyDay() {
  w = createWorld();
  w.pages[seedUrl("https://ranker.example.test", null, 20)] = JSON.stringify({ items: [], next_cursor: null });
  ids = [];
  for (let i = 0; i < N; i++) ids.push(await liveLaunch(w));
  w.meter.limit = 46; // the free plan's 50 with a margin, as in production (src/adapters/meter.ts)
  w.meter.reset();
  w.meter.cap = 50; // the platform's own limit: the 51st call throws, as on Workers (review lap 3, N6)
}
const used = async (fn: () => Promise<unknown>) => {
  w.meter.reset();
  await fn();
  return w.meter.n;
};

describe("subrequests per invocation, a board of 40 launches (free plan: 50)", () => {
  beforeEach(busyDay);
  test("the board API, uncached, is a handful of queries, not one per launch", async () => {
    const n = await used(() => w.call("GET", "/api/v1/days/today/board"));
    expect(n).toBeLessThanOrEqual(8);
  });
  test("the anonymous board page, first and then from the snapshot", async () => {
    expect(await used(() => page(w, "/"))).toBeLessThanOrEqual(12);
    expect(await used(() => page(w, "/"))).toBeLessThanOrEqual(3);
  });
  test("the signed-in board page", async () => {
    const v = await w.signIn();
    await page(w, "/");
    expect(await used(() => page(w, "/", v.cookie))).toBeLessThanOrEqual(10);
  });
  test("a listing page", async () => {
    expect(await used(() => page(w, `/listings/${ids[0].listingId}`))).toBeLessThanOrEqual(20);
  });
  test("the day results, API and page, for 40 launches", async () => {
    await castAndReveal(w, ids[0].launchId, DAY, 2);
    w.meter.reset();
    expect(await used(() => w.call("GET", `/api/v1/days/${DAY}/results?limit=40`))).toBeLessThanOrEqual(10);
    expect(await used(() => page(w, `/days/${DAY}`))).toBeLessThanOrEqual(15);
  });
  test("My launches for a Maker with 12 listings is not one request per listing", async () => {
    const m = await w.signIn();
    for (let i = 0; i < 12; i++) {
      const id = w.deps.newId();
      await w.repos.listings.create({ id, product_key: `${id}.x.test`, maker_id: m.account.id, origin: "maker", name: "P", tagline: "t", website_url: `https://${id}.x.test`, app_store_url: null, logo_url: null, category: "tools", kind: "software", platforms: ["web"], pricing_model: "free", free_trial_days: null, offer_text: null, offer_ends_on: null, pricing_url: null, refunds: null, source_repo: null }, w.clock.now);
      await w.repos.launches.create({ id: w.deps.newId(), listing_id: id, maker_id: m.account.id, day: "2026-12-1" + (i % 9), state: "scheduled" }, w.clock.now);
    }
    expect(await used(() => page(w, "/me/launches", m.cookie))).toBeLessThanOrEqual(16);
  });
});

describe("the cron tick stays under the quota on a busy day (review major 32)", () => {
  beforeEach(busyDay);
  test("a tick with 40 live launches, a day to reveal and listings due for mentions and prices stays within the quota", async () => {
    for (const l of ids) await w.repos.listings.update(l.listingId, { pricing_url: `https://${l.listingId}.example.test/pricing` } as any, undefined, w.clock.now);
    w.clock.now = dayEndsAt(DAY) + 45 * 60_000;
    w.meter.reset();
    const report = await runTick(w.deps);
    expect(w.meter.n).toBeLessThanOrEqual(50);
    expect(report.failed).toEqual([]);
  });
  test("the day goes live and every launch is reached by the ticks, each one inside the quota", async () => {
    w.clock.now = liveAt("2026-12-12") + 60_000;
    w.d1.raw.run("insert or ignore into launch_day (day, created_at, updated_at) values ('2026-12-12', 1, 1)");
    for (const l of ids) w.d1.raw.run("update launch set day = '2026-12-12', state = 'scheduled' where id = ?", [l.launchId]);
    for (let tick = 0; tick < 12; tick++) {
      w.meter.reset();
      await runTick(w.deps);
      expect(w.meter.n).toBeLessThanOrEqual(50);
      w.clock.now += 300_000;
    }
    expect((await w.repos.launches.getDay("2026-12-12"))!.state).toBe("live");
    expect(w.d1.raw.query("select count(*) n from launch where day = '2026-12-12' and state = 'live'").get()).toEqual({ n: N } as any);
  });
  test("a day's reveal alarm (its own invocation) makes a handful of D1 calls for 40 launches", async () => {
    const v = await w.signIn({}, 30);
    expect((await w.call("PUT", `/api/v1/launches/${ids[0].launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } })).status).toBe(200);
    w.clock.now = dayEndsAt(DAY) + 5;
    w.dayMeter.reset();
    await w.objs.get(DAY)!.alarm();
    expect(w.dayMeter.n).toBeLessThanOrEqual(12);
  });
  test("handing off a revealed day makes no per-listing cache deletes (it was about 430 calls)", async () => {
    await castAndReveal(w, ids[0].launchId, DAY, 2);
    expect(await used(() => revealHandoff({ deps: w.deps, fetcher: w.deps.fetcher(), now: w.clock.now }))).toBeLessThanOrEqual(8);
  });
  test("housekeeping is never starved by the optional jobs", async () => {
    await castAndReveal(w, ids[0].launchId, DAY, 2);
    const report = await runTick(w.deps);
    expect(report.deferred).not.toContain("housekeeping");
    expect(report.ran).toContain("housekeeping");
  });
});
