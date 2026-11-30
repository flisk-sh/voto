import { beforeEach, describe, expect, test } from "bun:test";
import { liveAt } from "../../src/domain/launch/calendar";
import { aListing } from "../fixtures";
import { expectContract } from "../support/contract";
import { castAndReveal, createWorld, liveLaunch, signInModerator, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld();
});

/** Every key in a body, deep. */
function keys(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) for (const x of v) keys(x, out);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
      out.push(k);
      keys(x, out);
    }
  return out;
}
const COUNTLIKE = /count|rank|score|votes|total|tally|place|nc_|received/i;

describe("getBoard (AC-01, AC-02)", () => {
  test("AC-01: every live launch with listing facts, and no count, rank or score anywhere", async () => {
    await liveLaunch(w);
    await liveLaunch(w);
    const body = await expectContract("getBoard", await w.call("GET", "/api/v1/days/today/board"), 200);
    expect(body.sealed).toBe(true);
    expect(body.launches).toHaveLength(2);
    expect(body.launches[0]).toMatchObject({ name: "Maker Product", tagline: "A launch", category: "tools", platforms: ["web"], price_summary: "Free" });
    expect(keys(body).filter((k) => COUNTLIKE.test(k))).toEqual([]);
    expect(body.vote_lock_at).toBe(new Date(liveAt("2026-12-10") + 22 * 3600_000 - 60_000).toISOString());
    expect(body.next_day_starts_at).toBe(new Date(liveAt("2026-12-11")).toISOString());
  });
  test("AC-02: the Maker and a stranger get the very same bytes; votes change nothing in it", async () => {
    const { maker, launchId } = await liveLaunch(w);
    const a = await (await w.call("GET", "/api/v1/days/2026-12-10/board", { cookie: maker.cookie })).text();
    const voter = await w.signIn();
    await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: voter.cookie, body: { turnstile_token: "ok" } });
    const b = await (await w.call("GET", "/api/v1/days/2026-12-10/board")).text();
    expect(b).toBe(a);
  });
  test("the board is cached under day and seal state, with a fixed daily order", async () => {
    for (let i = 0; i < 4; i++) await liveLaunch(w);
    const first = await (await w.call("GET", "/api/v1/days/today/board")).text();
    const version = (await w.repos.launches.getDay("2026-12-10"))!.updated_at;
    expect(await w.deps.snapshots.get("board", "2026-12-10", "sealed", version)).toBe(first);
    expect(await (await w.call("GET", "/api/v1/days/today/board")).text()).toBe(first);
  });
  test("a day with no launches is 200 with an empty list; an unknown past day or a bad day is 404", async () => {
    expect((await expectContract("getBoard", await w.call("GET", "/api/v1/days/today/board"), 200)).launches).toEqual([]);
    await expectContract("getBoard", await w.call("GET", "/api/v1/days/2020-01-01/board"), 404);
    await expectContract("getBoard", await w.call("GET", "/api/v1/days/nonsense/board"), 404);
  });
  test("a listing edit re-keys the day's board, so the old snapshot is never read again (the cache is per data center)", async () => {
    const { maker, listingId } = await liveLaunch(w);
    await w.call("GET", "/api/v1/days/today/board");
    const before = (await w.repos.launches.getDay("2026-12-10"))!.updated_at;
    w.clock.now += 1000;
    await w.call("PATCH", `/api/v1/listings/${listingId}`, { cookie: maker.cookie, body: { pricing_model: "free", refunds: "30 days" } });
    const after = (await w.repos.launches.getDay("2026-12-10"))!.updated_at;
    expect(after).toBeGreaterThan(before);
    expect(await w.deps.snapshots.get("board", "2026-12-10", "sealed", after)).toBeNull();
  });
  test("a day that has not started, or has no row, is never cached (review major 7)", async () => {
    await liveLaunch(w, { state: "scheduled" });
    await w.call("GET", "/api/v1/days/today/board");
    expect(w.cache.size()).toBe(0);
  });
  test("a snapshot that went wrong is not kept: a failing read stores nothing", async () => {
    const { launchId } = await liveLaunch(w);
    expect(launchId).toBeTruthy();
    const res = await w.call("GET", "/api/v1/days/not-a-day/board");
    expect(res.status).toBe(404);
    expect(w.cache.size()).toBe(0);
  });
});

describe("getDayResults (AC-12)", () => {
  test("a sealed day is 409 day.sealed", async () => {
    await liveLaunch(w);
    expect((await expectContract("getDayResults", await w.call("GET", "/api/v1/days/2026-12-10/results"), 409)).code).toBe("day.sealed");
  });
  test("a revealed day lists ranks and whole-number scores, no raw counts", async () => {
    const a = await liveLaunch(w);
    await liveLaunch(w);
    await castAndReveal(w, a.launchId, a.day, 2);
    const body = await expectContract("getDayResults", await w.call("GET", `/api/v1/days/${a.day}/results`), 200);
    expect(body.state).toBe("revealed");
    expect(body.items.map((i: any) => i.rank)).toEqual([1, 2]);
    expect(body.items[0].launch.launch_id).toBe(a.launchId);
    expect(Number.isInteger(body.items[0].score)).toBe(true);
    expect(keys(body).some((k) => /votes_received|not_counted|nc_/.test(k))).toBe(false);
  });
  test("paged, and unknown day is 404", async () => {
    const a = await liveLaunch(w);
    await liveLaunch(w);
    await castAndReveal(w, a.launchId, a.day, 1);
    const p1 = await expectContract("getDayResults", await w.call("GET", `/api/v1/days/${a.day}/results?limit=1`), 200);
    expect(p1.has_next).toBe(true);
    const p2 = await expectContract("getDayResults", await w.call("GET", `/api/v1/days/${a.day}/results?limit=1&after=${p1.next_cursor}`), 200);
    expect(p2.items).toHaveLength(1);
    await expectContract("getDayResults", await w.call("GET", "/api/v1/days/2020-01-01/results"), 404);
  });
  test("a correction shows its date and note to Visitors", async () => {
    const a = await liveLaunch(w);
    const voters = await castAndReveal(w, a.launchId, a.day, 2);
    const mod = await signInModerator(w);
    await w.call("POST", `/api/v1/mod/days/${a.day}/corrections`, { cookie: mod.cookie, body: { zeroed: [{ launch_id: a.launchId, voter_ids: [voters[0].account.id] }], correction_note: "A bot." } });
    const body = await expectContract("getDayResults", await w.call("GET", `/api/v1/days/${a.day}/results`), 200);
    expect(body).toMatchObject({ correction_note: "A bot.", corrected_at: new Date(w.clock.now).toISOString() });
  });
});

describe("getLaunchResults (AC-15, AC-16)", () => {
  test("sealed is 409; unknown is 404", async () => {
    const a = await liveLaunch(w);
    await expectContract("getLaunchResults", await w.call("GET", `/api/v1/launches/${a.launchId}/results`), 409);
    await expectContract("getLaunchResults", await w.call("GET", `/api/v1/launches/${w.deps.newId()}/results`), 404);
  });
  test("AC-16: a stranger and a Voter see rank and score only", async () => {
    const a = await liveLaunch(w);
    const voters = await castAndReveal(w, a.launchId, a.day, 2);
    for (const cookie of [undefined, voters[0].cookie]) {
      const body = await expectContract("getLaunchResults", await w.call("GET", `/api/v1/launches/${a.launchId}/results`, { cookie }), 200);
      expect(body).toMatchObject({ launch_id: a.launchId, rank: 1 });
      expect(body.maker_view).toBeUndefined();
      expect(keys(body).some((k) => /votes_received|not_counted|automated|coordinated|low_trust/.test(k))).toBe(false);
    }
  });
  test("AC-15: the Maker and a Moderator also see votes received and what did not count, by broad reason, never a voter", async () => {
    const a = await liveLaunch(w);
    await castAndReveal(w, a.launchId, a.day, 2);
    const mod = await signInModerator(w);
    for (const cookie of [a.maker.cookie, mod.cookie]) {
      const body = await expectContract("getLaunchResults", await w.call("GET", `/api/v1/launches/${a.launchId}/results`, { cookie }), 200);
      expect(body.maker_view.votes_received).toBe(2);
      expect(Object.keys(body.maker_view.not_counted).sort()).toEqual(["automated", "coordinated_groups", "low_trust_accounts"]);
      expect(JSON.stringify(body)).not.toMatch(/voter/);
    }
  });
});

describe("getListing (AC-02, AC-10, AC-19, AC-20)", () => {
  test("AC-02: a sealed listing has no count or rank, for the Maker or anyone", async () => {
    const a = await liveLaunch(w);
    const own = await expectContract("getListing", await w.call("GET", `/api/v1/listings/${a.listingId}`, { cookie: a.maker.cookie }), 200);
    const other = await expectContract("getListing", await w.call("GET", `/api/v1/listings/${a.listingId}`), 200);
    expect(own).toEqual(other);
    expect(keys(own).filter((k) => COUNTLIKE.test(k))).toEqual([]);
    expect(own.locked).toBe(true);
  });
  test("AC-10: the frozen Ranker stars show and never change", async () => {
    const a = await liveLaunch(w);
    await w.repos.launches.setStarsFrozen(a.launchId, 120, w.clock.now);
    await w.repos.launches.setStarsFrozen(a.launchId, 999, w.clock.now);
    expect((await expectContract("getListing", await w.call("GET", `/api/v1/listings/${a.listingId}`), 200)).stars_frozen).toBe(120);
  });
  test("AC-20: an offer shows through its end day and is gone the next PT day", async () => {
    const a = await liveLaunch(w);
    await w.repos.listings.update(a.listingId, { offer_text: "50% off", offer_ends_on: "2026-12-10" } as any, undefined, w.clock.now);
    expect((await (await w.call("GET", `/api/v1/listings/${a.listingId}`)).json() as any).offer).toEqual({ text: "50% off", ends_on: "2026-12-10" });
    w.clock.now = liveAt("2026-12-11") + 1000;
    expect(((await (await w.call("GET", `/api/v1/listings/${a.listingId}`)).json()) as any).offer).toBeNull();
  });
  test("AC-19: a changed price shows the price found, the change date and the last check", async () => {
    const a = await liveLaunch(w);
    const found = [{ name: "Pro", amount_minor: 1200, currency: "USD", billing_period: "month" }];
    await w.repos.listings.recordPriceCheck({ listing_id: a.listingId, week: "2026-W50", outcome: "changed", source: "structured", found }, w.clock.now);
    await w.repos.listings.setPriceState(a.listingId, { price_status: "changed", failed_price_reads: 0, price_changed_on: "2026-12-10" }, w.clock.now, w.clock.now);
    const body = await expectContract("getListing", await w.call("GET", `/api/v1/listings/${a.listingId}`), 200);
    expect(body.price_check).toEqual({ status: "changed", last_checked_at: new Date(w.clock.now).toISOString(), changed_on: "2026-12-10", found });
  });
  test("an unclaimed listing can be viewed (AC-30) and an unknown one is 404", async () => {
    const id = w.deps.newId();
    await w.repos.listings.create({ ...aListing({ id, origin: "seed" }) }, w.clock.now);
    const body = await expectContract("getListing", await w.call("GET", `/api/v1/listings/${id}`), 200);
    expect(body.maker_id).toBeNull();
    await expectContract("getListing", await w.call("GET", `/api/v1/listings/${w.deps.newId()}`), 404);
  });
});

describe("listMentions (AC-29)", () => {
  test("newest first with source, author, date and link; paged; 404 for unknown", async () => {
    const a = await liveLaunch(w);
    await w.repos.listings.saveMentions(a.listingId, [
      { source: "hn", author: "ann", title: "Show HN", url: "https://news.example.test/1", posted_at: w.clock.now - 3000 },
      { source: "reddit", author: null, title: null, url: "https://reddit.example.test/2", posted_at: w.clock.now - 1000 },
      { source: "hn", author: "bob", title: "Ask", url: "https://news.example.test/3", posted_at: w.clock.now - 2000 },
    ], w.clock.now);
    const p1 = await expectContract("listMentions", await w.call("GET", `/api/v1/listings/${a.listingId}/mentions?limit=2`), 200);
    expect(p1.items.map((m: any) => m.url)).toEqual(["https://reddit.example.test/2", "https://news.example.test/3"]);
    expect(p1.has_next).toBe(true);
    const p2 = await expectContract("listMentions", await w.call("GET", `/api/v1/listings/${a.listingId}/mentions?limit=2&after=${p1.next_cursor}`), 200);
    expect(p2.items).toHaveLength(1);
    await expectContract("listMentions", await w.call("GET", `/api/v1/listings/${w.deps.newId()}/mentions`), 404);
  });
});

describe("seal integrity on a sealed day (AC-01, AC-02, NFR)", () => {
  test("no response of these operations carries a field named like a count, rank or score", async () => {
    const a = await liveLaunch(w);
    const voter = await w.signIn();
    await w.call("PUT", `/api/v1/launches/${a.launchId}/vote`, { cookie: voter.cookie, body: { turnstile_token: "ok" } });
    const urls = ["/api/v1/days/today/board", "/api/v1/days/2026-12-10/board", `/api/v1/listings/${a.listingId}`, `/api/v1/listings/${a.listingId}/mentions`, `/badge/${a.listingId}.svg`];
    for (const cookie of [undefined, a.maker.cookie, voter.cookie]) {
      for (const u of urls) {
        const res = await w.call("GET", u, { cookie });
        expect(res.status).toBe(200);
        const text = await res.text();
        if (u.endsWith(".svg")) expect(text).not.toMatch(/rank|score|vote count/i);
        else expect(keys(JSON.parse(text)).filter((k) => COUNTLIKE.test(k))).toEqual([]);
      }
      for (const u of ["/api/v1/days/2026-12-10/results", `/api/v1/launches/${a.launchId}/results`]) expect((await w.call("GET", u, { cookie })).status).toBe(409);
    }
  });
});

// Review 48: a page marker that matches nothing is an error, never a silent restart at page 1.
describe("an unknown page marker is 422 on every list (review 48)", () => {
  const bogus = "00000000-0000-7000-8000-00000000dead";
  test("mentions, my launches, cases and a launch's votes", async () => {
    const { listingId, launchId } = await liveLaunch(w);
    const mod = await signInModerator(w);
    const maker = await w.signIn();
    const paths: [string, string | undefined][] = [
      [`/api/v1/listings/${listingId}/mentions?after=${bogus}`, undefined],
      [`/api/v1/me/launches?after=${bogus}`, maker.cookie],
      [`/api/v1/mod/cases?after=${bogus}`, mod.cookie],
      [`/api/v1/mod/launches/${launchId}/votes?after=${bogus}`, mod.cookie],
    ];
    for (const [path, cookie] of paths) {
      const res = await w.call("GET", path, { cookie });
      if (path.includes("/votes")) continue; // a sealed day answers day.sealed first; its marker is covered below
      expect(res.status, path).toBe(422);
      expect(((await res.json()) as any).details.fields.after).toBeDefined();
    }
  });
  test("a launch's votes on a revealed day", async () => {
    const { launchId, day } = await liveLaunch(w);
    await castAndReveal(w, launchId, day, 2);
    const mod = await signInModerator(w);
    const res = await w.call("GET", `/api/v1/mod/launches/${launchId}/votes?after=${bogus}`, { cookie: mod.cookie });
    expect(res.status).toBe(422);
  });
});
