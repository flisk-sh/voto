import { beforeEach, describe, expect, test } from "bun:test";
import { bskyUrl, FLISK_STORIES, fliskMentions, hnUrl } from "../../src/adapters/mentions/search";
import { ptDay, weekKey } from "../../src/domain/launch/calendar";
import { badgeRecheck } from "../../src/jobs/badge-recheck";
import type { JobCtx } from "../../src/jobs/job-run";
import { mentions } from "../../src/jobs/mentions";
import { priceCheck, pricesDiffer } from "../../src/jobs/price-check";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld();
});
const ctx = (over: Partial<JobCtx> = {}): JobCtx => ({ deps: w.deps, fetcher: w.deps.fetcher(), now: w.clock.now, ...over });
const WEEK = () => weekKey(ptDay(w.clock.now));
const ld = (price: string, cur = "USD") => `<script type="application/ld+json">{"@type":"Offer","price":"${price}","priceCurrency":"${cur}","name":"Pro"}</script>`;
const PRO = [{ name: "Pro", amount_minor: 900, currency: "USD", billing_period: "month" as const }];

async function paid(plans = PRO) {
  const l = await liveLaunch(w);
  const url = `https://${l.listingId}.example.test/pricing`;
  await w.repos.listings.update(l.listingId, { pricing_model: "subscription", pricing_url: url } as any, plans, w.clock.now);
  return { ...l, url };
}
const listing = (id: string) => w.repos.listings.get(id).then((x) => x!);

describe("price check (AC-19)", () => {
  test("a different price: the listing is changed with the price found, the date, the check date; the Maker is told by notice and email", async () => {
    const l = await paid();
    w.pages[l.url] = ld("12");
    await priceCheck(ctx());
    const row = await listing(l.listingId);
    expect(row).toMatchObject({ price_status: "changed", price_changed_on: ptDay(w.clock.now), last_price_check_at: w.clock.now, failed_price_reads: 0 });
    const body: any = await (await w.call("GET", `/api/v1/listings/${l.listingId}`)).json();
    expect(body.price_check).toEqual({ status: "changed", last_checked_at: new Date(w.clock.now).toISOString(), changed_on: ptDay(w.clock.now), found: [{ name: "Pro", amount_minor: 1200, currency: "USD", billing_period: "month" }] });
    const notice = (await w.repos.notices.unread(l.maker.account.id)).find((n) => n.kind === "price_changed")!;
    expect(notice.emailed_at).not.toBeNull();
    expect(w.mail.sent.map((m) => m.kind)).toEqual(["price_changed"]);
  });
  test("the same price is ok; an extra tier on the page is not a change; a rerun for the same week does nothing", async () => {
    const l = await paid();
    w.pages[l.url] = ld("9") + ld("29");
    await priceCheck(ctx());
    expect((await listing(l.listingId)).price_status).toBe("ok");
    w.d1.raw.run("update listing set last_price_check_at = null where id = ?", [l.listingId]); // due again by date, but this week's key is done
    const second = ctx();
    await priceCheck(second);
    expect(second.fetcher.used()).toBe(0);
  });
  test("a weekly change notice is sent once, not every week while the price stays different", async () => {
    const l = await paid();
    w.pages[l.url] = ld("12");
    await priceCheck(ctx());
    w.clock.now += 8 * 86_400_000;
    await priceCheck(ctx());
    expect(w.mail.sent).toHaveLength(1);
    expect((await listing(l.listingId)).price_changed_on).not.toBeNull();
  });
  test("no structured data: the AI reader is used; nothing found records no change but moves the check date", async () => {
    const l = await paid();
    w.pages[l.url] = "<p>Pro is $12 a month</p>";
    w.ai = { run: async () => ({ response: '{"plans":[{"name":"Pro","amount_minor":1200,"currency":"USD","billing_period":"month"}]}' }) };
    await priceCheck(ctx());
    expect((await listing(l.listingId)).price_status).toBe("changed");
    const l2 = await paid();
    w.pages[l2.url] = "<p>Contact us</p>";
    w.ai = { run: async () => ({ response: '{"plans":[]}' }) };
    await priceCheck(ctx());
    expect(await listing(l2.listingId)).toMatchObject({ price_status: "unchecked", last_price_check_at: w.clock.now });
  });
  test("2 failed reads: the first changes nothing visible, backs off, the second shows price not checked and the key is dead", async () => {
    const l = await paid();
    await priceCheck(ctx());
    expect(await listing(l.listingId)).toMatchObject({ price_status: "unchecked", failed_price_reads: 1, last_price_check_at: null });
    const early = ctx();
    w.clock.now += 5 * 60_000;
    await priceCheck({ ...early, now: w.clock.now });
    expect(early.fetcher.used()).toBe(0); // still waiting out the backoff
    w.clock.now += 10 * 60_000;
    await priceCheck(ctx());
    expect((await listing(l.listingId)).price_status).toBe("not_checked");
    expect((await w.repos.jobs.get("price_check", `${l.listingId}:${WEEK()}`))!.state).toBe("dead");
    const after = ctx();
    w.clock.now += 3600_000;
    await priceCheck({ ...after, now: w.clock.now });
    expect(after.fetcher.used()).toBe(0);
    expect((await w.d1.raw.query("select outcome from price_check").all() as any[]).map((r) => r.outcome)).toEqual(["failed"]);
  });
  test("a good read after 'price not checked' clears it", async () => {
    const l = await paid();
    for (let i = 0; i < 2; i++) {
      await priceCheck(ctx());
      w.clock.now += 15 * 60_000;
    }
    expect((await listing(l.listingId)).price_status).toBe("not_checked");
    w.clock.now += 8 * 86_400_000; // next week
    w.pages[l.url] = ld("9");
    await priceCheck(ctx());
    expect((await listing(l.listingId)).price_status).toBe("ok");
  });
  test("only claimed paid listings with a pricing page, not checked within 7 days", async () => {
    const free = await liveLaunch(w);
    await w.repos.listings.update(free.listingId, { pricing_url: "https://x.example.test/pricing" } as any, undefined, w.clock.now);
    const recent = await paid();
    await w.repos.listings.setPriceState(recent.listingId, { price_status: "ok", failed_price_reads: 0, price_changed_on: null }, w.clock.now - 86_400_000, w.clock.now);
    const c = ctx();
    await priceCheck(c);
    expect(c.fetcher.used()).toBe(0);
  });
  test("the shared budget is respected: with none left nothing is read and nothing is written", async () => {
    const l = await paid();
    w.pages[l.url] = ld("12");
    const c = ctx();
    await priceCheck({ ...c, fetcher: { ...c.fetcher, remaining: () => 0 } });
    expect((await listing(l.listingId)).price_status).toBe("unchecked");
    expect(await w.repos.jobs.get("price_check", `${l.listingId}:${WEEK()}`)).toBeNull();
  });
  test("pricesDiffer compares price, currency and period per plan", () => {
    const p = { name: "Pro", amount_minor: 900, currency: "USD", billing_period: "month" as const };
    expect(pricesDiffer([p], [{ ...p }])).toBe(false);
    expect(pricesDiffer([p], [{ ...p, amount_minor: 1000 }])).toBe(true);
    expect(pricesDiffer([p], [{ ...p, currency: "EUR" }])).toBe(true);
    expect(pricesDiffer([p], [{ ...p, billing_period: "year" }])).toBe(true);
    expect(pricesDiffer([p], [])).toBe(true);
  });
});

describe("mentions (AC-29)", () => {
  const hn = (id: string, at: number, author = "ann") => ({ objectID: id, title: `Post ${id}`, author, created_at_i: Math.floor(at / 1000) });
  const bsky = (rkey: string, at: number) => ({ uri: `at://did:plc:x/app.bsky.feed.post/${rkey}`, author: { handle: "bob.bsky.social" }, record: { text: `Saw ${rkey}`, createdAt: new Date(at).toISOString() } });
  const host = (id: string) => `${id}.example.test`;

  test("a launch live today: hourly slot, mentions from both sites saved with source, author, date and link; the same slot runs once", async () => {
    const l = await liveLaunch(w);
    w.pages[hnUrl(host(l.listingId))] = JSON.stringify({ hits: [hn("1", w.clock.now - 5000)] });
    w.pages[bskyUrl(host(l.listingId))] = JSON.stringify({ posts: [bsky("3k2", w.clock.now - 4000)] });
    await mentions(ctx());
    const m = await w.repos.listings.listMentions(l.listingId, 10);
    expect(m.map((x) => [x.source, x.author, x.url])).toEqual([["bluesky", "bob.bsky.social", "https://bsky.app/profile/bob.bsky.social/post/3k2"], ["hacker_news", "ann", "https://news.ycombinator.com/item?id=1"]]);
    const again = ctx();
    await mentions(again);
    expect(again.fetcher.used()).toBe(0);
  });
  test("a Flisk blog page that lists the product's repo is a mention that names the product", () => {
    const story = (n: number, repos: string[]) => ({ url: `https://flisk.si/blog/daily-2026-12-0${n}/`, title: "Rising today", date: `2026-12-0${n}`, repos });
    const stories = [story(1, ["Me/Thing"]), story(2, ["me/thing"]), story(3, ["me/thing"]), story(4, ["me/thing"]), story(5, ["other/thing"])];
    const got = fliskMentions(stories, "Thing", "https://github.com/me/thing");
    expect(got.map((m) => m.url.slice(-3, -1))).toEqual(["04", "03", "02"]);
    expect(got[0]).toMatchObject({ source: "flisk", title: "Thing on the Flisk blog: Rising today" });
    expect(fliskMentions(stories, "Thing", null)).toEqual([]);
    expect(new URL(FLISK_STORIES).host).toBe("flisk.si");
  });
  test("Bluesky is searched on the host that answers without a sign-in", () => {
    expect(new URL(bskyUrl("voto.flisk.si")).host).toBe("api.bsky.app"); // public.api.bsky.app refuses searchPosts with a 403
  });
  test("a later hour searches again; a post already saved is skipped", async () => {
    const l = await liveLaunch(w);
    w.pages[hnUrl(host(l.listingId))] = JSON.stringify({ hits: [hn("1", w.clock.now - 5000)] });
    w.pages[bskyUrl(host(l.listingId))] = JSON.stringify({ posts: [] });
    await mentions(ctx());
    w.clock.now += 3600_000;
    w.pages[hnUrl(host(l.listingId))] = JSON.stringify({ hits: [hn("1", w.clock.now - 3605_000), hn("2", w.clock.now - 1000)] });
    await mentions(ctx());
    expect(await w.repos.listings.listMentions(l.listingId, 10)).toHaveLength(2);
  });
  test("a listing with no recent launch is searched weekly, not hourly", async () => {
    const l = await liveLaunch(w, { day: "2026-11-20", state: "revealed" });
    w.pages[hnUrl(host(l.listingId))] = JSON.stringify({ hits: [] });
    w.pages[bskyUrl(host(l.listingId))] = JSON.stringify({ posts: [] });
    await mentions(ctx());
    expect(await w.repos.jobs.get("mentions", `${l.listingId}:${WEEK()}`)).toMatchObject({ state: "done" });
    w.clock.now += 3600_000;
    const next = ctx();
    await mentions(next);
    expect(next.fetcher.used()).toBe(0);
  });
  test("a site that fails 3 times in a row: dead for the slot; what the other site gave and the older mentions stay", async () => {
    const l = await liveLaunch(w);
    await w.repos.listings.saveMentions(l.listingId, [{ source: "hacker_news", author: null, title: "old", url: "https://news.example.test/old", posted_at: 1000 }], w.clock.now);
    w.pages[hnUrl(host(l.listingId))] = JSON.stringify({ hits: [hn("9", w.clock.now - 1000)] });
    // Bluesky is not served: it is unavailable
    for (let i = 0; i < 4; i++) {
      await mentions(ctx());
      w.clock.now += 5 * 60_000;
    }
    const slot = (await w.d1.raw.query("select run_key, state, attempts from job_run where job = 'mentions'").all()) as any[];
    expect(slot.find((r) => r.run_key.startsWith(l.listingId))).toMatchObject({ state: "dead", attempts: 3 });
    expect((await w.repos.listings.listMentions(l.listingId, 10)).map((m) => m.title)).toContain("old");
    expect((await w.repos.listings.listMentions(l.listingId, 10)).some((m) => m.url.endsWith("id=9"))).toBe(true);
  });
  test("mentions are dropped first when the budget is short, and no vote or result is ever read", async () => {
    const l = await liveLaunch(w);
    const touched: string[] = [];
    const launches: any = w.deps.repos.launches;
    const refuse = (name: string) => () => {
      touched.push(name);
      return Promise.reject(new Error("not allowed"));
    };
    for (const k of ["getResult", "listResults", "resultsBetween"]) launches[k] = refuse(k);
    (w.deps as any).dayVotes = new Proxy({}, { get: (_t, k) => refuse(String(k)) });
    const c = ctx();
    await mentions({ ...c, fetcher: { ...c.fetcher, remaining: () => 1 } });
    expect(await w.repos.jobs.get("mentions", `${l.listingId}:x`)).toBeNull();
    expect(c.fetcher.used()).toBe(0);
    w.pages[hnUrl(host(l.listingId))] = JSON.stringify({ hits: [hn("1", w.clock.now)] });
    w.pages[bskyUrl(host(l.listingId))] = JSON.stringify({ posts: [] });
    await mentions(ctx());
    await priceCheck(ctx());
    await badgeRecheck(ctx());
    expect(touched).toEqual([]);
  });
});

describe("badge re-check (AC-27)", () => {
  async function verified() {
    const l = await liveLaunch(w);
    await w.repos.listings.setBadgeVerified(l.listingId, w.clock.now - 86_400_000, w.clock.now);
    return { ...l, site: `https://${l.listingId}.example.test` };
  }
  test("the badge is still on the site: the verification stays", async () => {
    const l = await verified();
    w.pages[l.site] = `<img src="/badge/${l.listingId}.svg">`;
    await badgeRecheck(ctx());
    expect((await listing(l.listingId)).badge_verified_at).not.toBeNull();
  });
  test("the badge is gone: the verification is cleared and the page is dropped from the cache", async () => {
    const l = await verified();
    w.pages[l.site] = "<p>no badge</p>";
    await w.deps.snapshots.put("badge", l.listingId, "sealed", "x");
    await badgeRecheck(ctx());
    expect((await listing(l.listingId)).badge_verified_at).toBeNull();
    expect(await w.deps.snapshots.get("badge", l.listingId, "sealed")).toBeNull();
  });
  test("a site that is down is not proof: 2 tries, then dead, and the verification is unchanged", async () => {
    const l = await verified();
    for (let i = 0; i < 3; i++) {
      await badgeRecheck(ctx());
      w.clock.now += 15 * 60_000;
    }
    expect((await listing(l.listingId)).badge_verified_at).not.toBeNull();
    expect(await w.repos.jobs.get("badge_recheck", `${l.listingId}:${WEEK()}`)).toMatchObject({ state: "dead", attempts: 2 });
  });
  test("a rerun in the same week does nothing; only verified listings are checked", async () => {
    const l = await verified();
    await liveLaunch(w); // not verified
    w.pages[l.site] = `<img src="/badge/${l.listingId}.svg">`;
    const first = ctx();
    await badgeRecheck(first);
    expect(first.fetcher.used()).toBe(1);
    const second = ctx();
    await badgeRecheck(second);
    expect(second.fetcher.used()).toBe(0);
  });
});
