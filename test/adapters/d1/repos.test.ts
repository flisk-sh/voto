import { beforeEach, describe, expect, test } from "bun:test";
import { uuidv7 } from "../../../src/adapters/d1/ids";
import { createRepos, type Repos } from "../../../src/adapters/d1/repos";
import { Outcome } from "../../../src/domain/errors";
import { aBan, aCase, aClaim, aLaunch, aListing, anAccount, aResult, NOW } from "../../fixtures";
import { testD1 } from "../../support/d1";

let r: Repos;
const mk = async () => {
  const maker = anAccount({ id: "acct-maker" });
  await r.accounts.upsertFromLogin(maker, NOW);
  return maker;
};
beforeEach(() => {
  r = createRepos(testD1());
});

describe("ids", () => {
  test("uuid v7 is sortable by time and unique", () => {
    const a = uuidv7(1000), b = uuidv7(2000), c = uuidv7(2000);
    expect(a < b).toBe(true);
    expect(b < c).toBe(true);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("accounts and notices", () => {
  test("login upserts by provider and user id and keeps the id", async () => {
    const a = await r.accounts.upsertFromLogin(anAccount({ id: "a1" }), NOW);
    const again = await r.accounts.upsertFromLogin({ ...anAccount({ id: "a1" }), display_name: "New Name" }, NOW + 1);
    expect(again.id).toBe(a.id);
    expect(again.display_name).toBe("New Name");
    expect(again.state).toBe("active");
  });
  test("active days count once per PT day", async () => {
    await mk();
    await r.accounts.touchActive("acct-maker", "2026-12-01", NOW);
    await r.accounts.touchActive("acct-maker", "2026-12-01", NOW);
    await r.accounts.touchActive("acct-maker", "2026-12-02", NOW);
    expect((await r.accounts.get("acct-maker"))!.active_days).toBe(2);
  });
  test("notices: unread newest first, mark read only for the owner", async () => {
    await mk();
    const n1 = await r.notices.add({ account_id: "acct-maker", kind: "price_changed", body: "first" }, NOW);
    await r.notices.add({ account_id: "acct-maker", kind: "ban", body: "second" }, NOW + 5);
    expect((await r.notices.unread("acct-maker")).map((n) => n.body)).toEqual(["second", "first"]);
    expect(await r.notices.markRead(n1.id, "someone-else", NOW)).toBe(false);
    expect(await r.notices.markRead(n1.id, "acct-maker", NOW)).toBe(true);
    expect((await r.notices.unread("acct-maker")).map((n) => n.body)).toEqual(["second"]);
  });
});

describe("listings", () => {
  test("create, read with plans, update plans", async () => {
    await mk();
    const l = aListing({ id: "l1", pricingModel: "subscription", plans: [{ name: "Pro", amount_minor: 900, currency: "USD", billing_period: "month" }] });
    await r.listings.create(l, NOW);
    const got = (await r.listings.get("l1"))!;
    expect(got.plans).toHaveLength(1);
    expect(got.platforms).toEqual(["web"]);
    expect(got.price_status).toBe("unchecked");
    await r.listings.update("l1", { tagline: "Changed" }, [{ name: "Team", amount_minor: 2900, currency: "USD", billing_period: "month" }], NOW + 1);
    const upd = (await r.listings.get("l1"))!;
    expect(upd.tagline).toBe("Changed");
    expect(upd.plans.map((p) => p.name)).toEqual(["Team"]);
  });
  test("two Makers with the same site: the second gets the already-launched outcome (AC-09)", async () => {
    await mk();
    await r.listings.create(aListing({ id: "l1" }), NOW);
    const dup = { ...aListing({ id: "l2" }), product_key: "l1.example.test" };
    const err = await r.listings.create(dup, NOW).catch((e) => e);
    expect(err).toBeInstanceOf(Outcome);
    expect(err.code).toBe("product.already_launched");
  });
  test("a seeded listing with the same key gives the unclaimed outcome with the listing id", async () => {
    await r.listings.create(aListing({ id: "s1", origin: "seed" }), NOW);
    const err = await r.listings.create({ ...aListing({ id: "l2" }), product_key: "s1.example.test" }, NOW).catch((e) => e);
    expect(err.code).toBe("listing.unclaimed");
    expect(err.details).toEqual({ listing_id: "s1" });
  });
  test("find by product key, list by Maker, set Maker on claim", async () => {
    await mk();
    await r.listings.create(aListing({ id: "s1", origin: "seed" }), NOW);
    expect((await r.listings.getByProductKey("s1.example.test"))!.id).toBe("s1");
    await r.listings.setMaker("s1", "acct-maker", NOW);
    expect((await r.listings.listByMaker("acct-maker")).map((l) => l.id)).toEqual(["s1"]);
  });
  test("price due: oldest check first, only listings with a pricing page", async () => {
    await mk();
    await r.listings.create({ ...aListing({ id: "p1" }), pricing_url: "https://p1.example.test/pricing" }, NOW);
    await r.listings.create({ ...aListing({ id: "p2" }), pricing_url: "https://p2.example.test/pricing" }, NOW);
    await r.listings.create(aListing({ id: "p3" }), NOW);
    await r.listings.setPriceState("p2", { price_status: "ok", failed_price_reads: 0, price_changed_on: null }, NOW - 8 * 86_400_000, NOW);
    await r.listings.setPriceState("p1", { price_status: "ok", failed_price_reads: 0, price_changed_on: null }, NOW, NOW);
    const due = await r.listings.listPriceDue(NOW - 7 * 86_400_000, 10);
    expect(due.map((l) => l.id)).toEqual(["p2"]);
  });
  test("price checks are idempotent per listing and week", async () => {
    await mk();
    await r.listings.create(aListing({ id: "l1" }), NOW);
    expect(await r.listings.recordPriceCheck({ listing_id: "l1", week: "2026-W49", outcome: "match", source: "structured", found: null }, NOW)).toBe(true);
    expect(await r.listings.recordPriceCheck({ listing_id: "l1", week: "2026-W49", outcome: "failed", source: null, found: null }, NOW)).toBe(false);
  });
  test("mentions: duplicates skipped, newest first", async () => {
    await mk();
    await r.listings.create(aListing({ id: "l1" }), NOW);
    const m = (u: string, at: number) => ({ source: "hn", author: "x", title: "t", url: u, posted_at: at });
    expect(await r.listings.saveMentions("l1", [m("https://a", 1), m("https://b", 3), m("https://a", 1)], NOW)).toBe(2);
    expect(await r.listings.saveMentions("l1", [m("https://b", 3), m("https://c", 2)], NOW)).toBe(1);
    expect((await r.listings.listMentions("l1", 10)).map((x) => x.url)).toEqual(["https://b", "https://c", "https://a"]);
  });
  test("claims: pending for a listing, then claimed", async () => {
    await mk();
    await r.listings.create(aListing({ id: "s1", origin: "seed" }), NOW);
    const c = aClaim();
    await r.listings.createClaim({ ...c, listing_id: "s1", account_id: "acct-maker" }, NOW);
    expect((await r.listings.pendingClaim("s1", "acct-maker"))!.code).toBe(c.code);
    await r.listings.setClaimState(c.id, "claimed", NOW);
    expect(await r.listings.pendingClaim("s1", "acct-maker")).toBeNull();
    expect((await r.listings.getClaim(c.id))!.state).toBe("claimed");
  });
});

describe("launches, results, awards", () => {
  beforeEach(async () => {
    await mk();
    await r.listings.create(aListing({ id: "l1" }), NOW);
    await r.listings.create(aListing({ id: "l2" }), NOW);
  });
  test("create a launch day and a launch, count them, read by day and state", async () => {
    await r.launches.create(aLaunch({ id: "x1", listing: "l1" }), NOW);
    await r.launches.create(aLaunch({ id: "x2", listing: "l2", state: "flagged" }), NOW);
    expect((await r.launches.getDay("2026-12-20"))!.launch_count).toBe(2);
    expect((await r.launches.listByDay("2026-12-20", ["scheduled", "live"])).map((l) => l.id)).toEqual(["x1"]);
  });
  test("one launch per product: second is product.already_launched; rejected can be resent (AC-09, AC-11b)", async () => {
    await r.launches.create(aLaunch({ id: "x1", listing: "l1" }), NOW);
    const err = await r.launches.create(aLaunch({ id: "x2", listing: "l1" }), NOW).catch((e) => e);
    expect(err.code).toBe("product.already_launched");
    await r.launches.setState("x1", "rejected", NOW, { reject_reason: "spam" });
    await r.launches.create(aLaunch({ id: "x3", listing: "l1" }), NOW);
  });
  test("move a launch day, freeze stars once", async () => {
    await r.launches.create(aLaunch({ id: "x1", listing: "l1" }), NOW);
    await r.launches.moveDay("x1", "2026-12-25", NOW);
    expect((await r.launches.get("x1"))!.day).toBe("2026-12-25");
    expect((await r.launches.get("x1"))!.stars_frozen).toBeNull();
    await r.launches.setStarsFrozen("x1", 120, NOW);
    await r.launches.setStarsFrozen("x1", 999, NOW);
    expect((await r.launches.get("x1"))!.stars_frozen).toBe(120);
  });
  test("results: none exist, and none can be listed, for a sealed day", async () => {
    await r.launches.create(aLaunch({ id: "x1", listing: "l1" }), NOW);
    expect(await r.launches.listResults("2026-12-20").catch((e) => e.code)).toBe("day.sealed");
    expect(await r.launches.getResult("x1")).toBeNull();
  });
  test("results are written, ranked and listed after the reveal; the Maker totals are readable by launch", async () => {
    await r.launches.create(aLaunch({ id: "x1", listing: "l1" }), NOW);
    await r.launches.create(aLaunch({ id: "x2", listing: "l2" }), NOW);
    await r.launches.writeResults("2026-12-20", [
      { ...aResult({ launch: "x1", score: 5 }), rank: 2 }, { ...aResult({ launch: "x2", score: 9, notCounted: { automated: 3 } }), rank: 1 },
    ], NOW);
    await r.launches.setDayState("2026-12-20", "revealed", { revealed_at: NOW }, NOW);
    expect((await r.launches.listResults("2026-12-20")).map((x) => x.launch_id)).toEqual(["x2", "x1"]);
    expect((await r.launches.getResult("x2"))!.nc_automated).toBe(3);
    await r.launches.writeResults("2026-12-20", [{ ...aResult({ launch: "x1", score: 20 }), rank: 1 }], NOW + 1);
    expect((await r.launches.getResult("x1"))!.score).toBe(20);
  });
  test("awards are issued once per period and place", async () => {
    await r.launches.create(aLaunch({ id: "x1", listing: "l1" }), NOW);
    expect(await r.launches.issueAward({ period_kind: "day", period_key: "2026-12-20", place: 1, launch_id: "x1" }, NOW)).toBe(true);
    expect(await r.launches.issueAward({ period_kind: "day", period_key: "2026-12-20", place: 1, launch_id: "x1" }, NOW)).toBe(false);
    expect((await r.launches.listAwards("x1")).length).toBe(1);
  });
});

describe("moderation and jobs", () => {
  beforeEach(async () => {
    await mk();
    await r.listings.create(aListing({ id: "l1" }), NOW);
    await r.launches.create(aLaunch({ id: "x1", listing: "l1" }), NOW);
  });
  test("cases: queue oldest first by group, decide once", async () => {
    const c1 = { ...aCase({ kind: "report", launch: "x1" }), id: "c1" };
    await r.moderation.createCase(c1, NOW);
    await r.moderation.createCase({ ...aCase({ kind: "flagged_submission", launch: "x1" }), id: "c2", report_reason: null }, NOW + 1);
    expect((await r.moderation.openCases()).map((c) => c.id)).toEqual(["c2", "c1"]);
    expect((await r.moderation.openCases("report")).map((c) => c.id)).toEqual(["c1"]);
    expect(await r.moderation.decideCase("c1", "dismissed", "fine", "acct-maker", NOW)).toBe(true);
    expect(await r.moderation.decideCase("c1", "approved", "again", "acct-maker", NOW)).toBe(false);
  });
  test("a ban needs evidence; active ban found by account; lifted on appeal (AC-18)", async () => {
    await r.moderation.createCase({ ...aCase({ kind: "ban_review", launch: "x1" }), id: "c1" }, NOW);
    const err = await r.moderation.createBan({ id: "b0", account_id: "acct-maker", case_id: "c1", launch_id: "x1", evidence: "  " }, NOW).catch((e) => e);
    expect(err).toBeDefined();
    const ban = { ...aBan(), account_id: "acct-maker", case_id: "c1", launch_id: "x1" };
    await r.moderation.createBan(ban, NOW);
    expect((await r.moderation.activeBan("acct-maker"))!.id).toBe(ban.id);
    await r.moderation.liftBan(ban.id, NOW);
    expect(await r.moderation.activeBan("acct-maker")).toBeNull();
  });
  test("jobs: a done key is skipped, a failed key retries and goes dead after the limit", async () => {
    expect(await r.jobs.begin("awards", "2026-12-20", NOW)).toBe("started");
    await r.jobs.finish("awards", "2026-12-20", NOW);
    expect(await r.jobs.begin("awards", "2026-12-20", NOW)).toBe("skip");
    expect(await r.jobs.begin("mentions", "k", NOW)).toBe("started");
    await r.jobs.fail("mentions", "k", "boom", NOW, 3);
    expect(await r.jobs.begin("mentions", "k", NOW)).toBe("started");
    await r.jobs.fail("mentions", "k", "boom", NOW, 3);
    expect(await r.jobs.begin("mentions", "k", NOW)).toBe("started");
    await r.jobs.fail("mentions", "k", "boom", NOW, 3);
    expect(await r.jobs.begin("mentions", "k", NOW)).toBe("skip");
    expect((await r.jobs.get("mentions", "k"))!.state).toBe("dead");
  });
  test("jobs keep a cursor and old rows are purged", async () => {
    await r.jobs.begin("seed", "run1", NOW);
    await r.jobs.setCursor("seed", "run1", "page-7", NOW);
    expect((await r.jobs.get("seed", "run1"))!.cursor).toBe("page-7");
    expect(await r.jobs.purgeOlderThan(NOW + 91 * 86_400_000, 90)).toBeGreaterThanOrEqual(1);
  });
});
