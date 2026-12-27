import { beforeEach, describe, expect, test } from "bun:test";
import { expectContract } from "../support/contract";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld();
});

/** Everything the badge says: the visible lines, and the label, which also reads out the drawn "voto". */
const words = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>|aria-label="([^"]*)"/g)].map((m) => m[1] ?? m[2]).join(" ");

describe("the badge says only what is true for the launch's state (AC-27, review 21)", () => {
  test("scheduled for another day: it names that day, not today", async () => {
    const { listingId } = await liveLaunch(w, { day: "2026-12-20", state: "scheduled" });
    const t = words(await (await w.call("GET", `/badge/${listingId}.svg`)).text());
    expect(t).toContain("Launching on");
    expect(t).toContain("Dec 20, 2026");
    expect(t).not.toContain("today");
  });
  for (const state of ["flagged", "rejected", "pulled"]) {
    test(`${state}: the badge claims no launch`, async () => {
      const { listingId } = await liveLaunch(w, { day: "2026-12-20", state });
      const t = words(await (await w.call("GET", `/badge/${listingId}.svg`)).text());
      expect(t).toContain("Listed on Voto");
      expect(t).not.toMatch(/Launching|Rank|award/i);
    });
  }
  test("a pulled launch does not keep its award or rank", async () => {
    const { listingId, launchId, day } = await liveLaunch(w);
    w.d1.raw.run("update launch_day set state = 'final' where day = ?", [day]);
    await w.repos.launches.writeResults(day, [{ launch_id: launchId, rank: 1, score: 5, votes_received: 7, nc_automated: 0, nc_coordinated: 0, nc_low_trust: 0, rules_version: "t" }], w.clock.now);
    await w.repos.launches.issueAward({ launch_id: launchId, period_kind: "day", period_key: day, place: 1 }, w.clock.now);
    await w.repos.launches.setState(launchId, "pulled", w.clock.now);
    const t = words(await (await w.call("GET", `/badge/${listingId}.svg`)).text());
    expect(t).not.toMatch(/award|Rank/i);
    expect(t).toContain("Listed on Voto");
  });
});

describe("getBadge (AC-27)", () => {
  test("sealed day: says launching today, links no count and no rank", async () => {
    const { listingId } = await liveLaunch(w);
    const res = await w.call("GET", `/badge/${listingId}.svg`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    const svg = await res.text();
    expect(svg).toContain("Launching today");
    expect(svg).toContain('width="220" height="48"');
    expect(words(svg)).toContain("Launching today on Voto");
    expect(words(svg)).not.toMatch(/rank|\d/i); // visible words only: no count, no rank, no number at all
  });
  test("revealed day: shows the final rank and date", async () => {
    const { listingId, launchId, day } = await liveLaunch(w);
    w.d1.raw.run("update launch_day set state = 'revealed', revealed_at = ? where day = ?", [w.clock.now, day]);
    await w.repos.launches.writeResults(day, [{ launch_id: launchId, rank: 2, score: 5, votes_received: 7, nc_automated: 0, nc_coordinated: 0, nc_low_trust: 0, rules_version: "t" }], w.clock.now);
    const svg = await (await w.call("GET", `/badge/${listingId}.svg`)).text();
    expect(svg).toContain("Rank #2");
    expect(day).toBe("2026-12-10");
    expect(svg).toContain("Dec 10, 2026");
  });
  test("N15: a relaunch waiting for the Maker to pick its day does not take over the badge: it keeps the rank of the launch that happened", async () => {
    const { listingId, launchId, day, maker } = await liveLaunch(w);
    w.d1.raw.run("update launch_day set state = 'revealed', revealed_at = ? where day = ?", [w.clock.now, day]);
    await w.repos.launches.writeResults(day, [{ launch_id: launchId, rank: 1, score: 5, votes_received: 7, nc_automated: 0, nc_coordinated: 0, nc_low_trust: 0, rules_version: "t" }], w.clock.now);
    expect(await (await w.call("GET", `/badge/${listingId}.svg`)).text()).toContain("Rank #1");
    await w.repos.launches.create({ id: w.deps.newId(), listing_id: listingId, maker_id: maker.account.id, day, state: "scheduled", is_relaunch: true }, w.clock.now + 1000); // the placeholder an approved relaunch makes
    w.deps.snapshots && (await w.deps.snapshots.dropBadge(listingId));
    const svg = await (await w.call("GET", `/badge/${listingId}.svg`)).text();
    expect(svg).toContain("Rank #1");
    expect(svg).not.toContain("Launching on");
  });
  test("an award shows on the badge later", async () => {
    const { listingId, launchId, day } = await liveLaunch(w);
    w.d1.raw.run("update launch_day set state = 'final' where day = ?", [day]);
    await w.repos.launches.writeResults(day, [{ launch_id: launchId, rank: 1, score: 5, votes_received: 7, nc_automated: 0, nc_coordinated: 0, nc_low_trust: 0, rules_version: "t" }], w.clock.now);
    await w.repos.launches.issueAward({ launch_id: launchId, period_kind: "day", period_key: day, place: 1 }, w.clock.now);
    const t = words(await (await w.call("GET", `/badge/${listingId}.svg`)).text());
    expect(t).toContain("Voto award, Dec 10, 2026");
    expect(t).toContain("#1 of the day");
  });
  test("the sealed and revealed images are cached apart", async () => {
    const { listingId, day } = await liveLaunch(w);
    await w.call("GET", `/badge/${listingId}.svg`);
    expect(await w.deps.snapshots.get("badge", listingId, "sealed")).toContain("Launching today");
    expect(await w.deps.snapshots.get("badge", listingId, "revealed")).toBeNull();
    void day;
  });
  test("an unknown listing is 404", async () => {
    expect((await w.call("GET", `/badge/${w.deps.newId()}.svg`)).status).toBe(404);
  });
});

describe("verifyBadge (AC-27)", () => {
  test("found on the product site: the listing is verified", async () => {
    const { maker, listingId } = await liveLaunch(w);
    w.pages[`https://${listingId}.example.test`] = `<img src="https://voto.flisk.si/badge/${listingId}.svg">`;
    const body = await expectContract("verifyBadge", await w.call("POST", `/api/v1/listings/${listingId}/badge-verification`, { cookie: maker.cookie }), 200);
    expect(body.listing_id).toBe(listingId);
    expect((await w.repos.listings.get(listingId))!.badge_verified_at).toBe(w.clock.now);
  });
  test("not on the site yet: 409 badge.not_found and the listing stays unverified", async () => {
    const { maker, listingId } = await liveLaunch(w);
    w.pages[`https://${listingId}.example.test`] = "<p>nothing</p>";
    const body = await expectContract("verifyBadge", await w.call("POST", `/api/v1/listings/${listingId}/badge-verification`, { cookie: maker.cookie }), 409);
    expect(body.code).toBe("badge.not_found");
    expect((await w.repos.listings.get(listingId))!.badge_verified_at).toBeNull();
  });
  test("only the Maker: 401 anonymous, 403 someone else", async () => {
    const { listingId } = await liveLaunch(w);
    await expectContract("verifyBadge", await w.call("POST", `/api/v1/listings/${listingId}/badge-verification`), 401);
    const other = await w.signIn();
    expect((await expectContract("verifyBadge", await w.call("POST", `/api/v1/listings/${listingId}/badge-verification`, { cookie: other.cookie }), 403)).code).toBe("listing.not_owner");
  });
});
