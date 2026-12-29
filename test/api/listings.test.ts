import { beforeEach, describe, expect, test } from "bun:test";
import { liveAt, ptDay } from "../../src/domain/launch/calendar";
import { expectContract } from "../support/contract";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld(); // 2026-12-10, 01:01 PT
});

const listing = (o: object = {}) => ({
  name: "Test Product", tagline: "A small tool for testing", website_url: "https://testproduct.example.test", category: "developer-tools", kind: "software",
  platforms: ["web"], pricing_model: "free", ...o,
});
const submit = (cookie: string, over: object = {}, day = "2026-12-15") => w.call("POST", "/api/v1/listings", { cookie, body: { listing: listing(over), day } });

describe("submitListing (AC-07, AC-08, AC-09, AC-11)", () => {
  test("AC-07: creates the listing, makes the caller its Maker and schedules the launch for 00:01 PT", async () => {
    const m = await w.signIn();
    const body = await expectContract("submitListing", await submit(m.cookie), 201);
    expect(body.listing.maker_id).toBe(m.account.id);
    expect(body.launch).toMatchObject({ state: "scheduled", day: "2026-12-15", is_relaunch: false, live_at: new Date(liveAt("2026-12-15")).toISOString() });
    expect(body.listing.locked).toBe(false);
    expect((await w.repos.launches.getDay("2026-12-15"))!.launch_count).toBe(1);
  });
  test("a product from a blocked place is refused without a reason, when it is new and when it is changed", async () => {
    const m = await w.signIn();
    w.blocked = ["bad.example.test"];
    const refused = async (r: Response, op: string) => expect((await expectContract(op, r, 422)).details.fields).toEqual({ website_url: "This product cannot be listed on Voto." });
    await refused(await submit(m.cookie, { website_url: "https://bad.example.test" }), "submitListing");
    await refused(await submit(m.cookie, { source_repo: "https://bad.example.test/x" }), "submitListing");
    const { listing } = await expectContract("submitListing", await submit(m.cookie), 201);
    await refused(await w.call("PATCH", `/api/v1/listings/${listing.id}`, { cookie: m.cookie, body: { website_url: "https://bad.example.test" } }), "updateListing");
  });
  test("the tagline is optional: a listing without one says so everywhere, also after its name changes", async () => {
    const m = await w.signIn();
    for (const [i, tagline] of [undefined, null, "", "  "].entries()) {
      const body = await expectContract("submitListing", await submit(m.cookie, { tagline, website_url: `https://none${i}.example.test` }, `2026-12-${15 + i}`), 201);
      expect(body.listing.tagline).toBe("");
    }
    const { listing } = await expectContract("submitListing", await submit(m.cookie, { tagline: "" }), 201);
    const patch = async (body: object) => (await expectContract("updateListing", await w.call("PATCH", `/api/v1/listings/${listing.id}`, { cookie: m.cookie, body }), 200)).tagline;
    expect(await patch({ name: "Renamed Product" })).toBe("");
    expect(await patch({ tagline: "Now with a tagline" })).toBe("Now with a tagline");
    expect(await patch({ name: "Again" })).toBe("Now with a tagline");
    expect(await patch({ tagline: "" })).toBe("");
  });
  test("a paid listing keeps its plans and a source repo is kept", async () => {
    const m = await w.signIn();
    const plans = [{ name: "Pro", amount_minor: 900, currency: "USD", billing_period: "month" }];
    const body = await expectContract("submitListing", await submit(m.cookie, { pricing_model: "subscription", plans, source_repo: "https://github.com/example/test", pricing_url: "https://testproduct.example.test/pricing" }), 201);
    expect(body.listing.plans).toEqual(plans);
    expect(body.listing.source_repo).toBe("https://github.com/example/test");
  });
  test("AC-08: names every failing field at once", async () => {
    const m = await w.signIn();
    const res = await submit(m.cookie, { pricing_model: "subscription", tagline: "x".repeat(71), offer: { text: "50% off", ends_on: "" } }, "2026-12-11");
    const body = await expectContract("submitListing", res, 422);
    expect(Object.keys(body.details.fields).sort()).toEqual(["day", "offer.ends_on", "plans", "tagline"]);
    expect(await w.repos.listings.getByProductKey("testproduct.example.test")).toBeNull();
  });
  test("AC-08: the day must be 2 to 60 days ahead", async () => {
    const m = await w.signIn();
    for (const day of ["2026-12-10", "2026-12-11", "2027-02-09", "nope"]) {
      const body = await expectContract("submitListing", await submit(m.cookie, {}, day), 422);
      expect(Object.keys(body.details.fields)).toEqual(["day"]);
    }
    await expectContract("submitListing", await submit(m.cookie, {}, "2026-12-12"), 201);
  });
  test("AC-09: the same website, from the same or another Maker, is blocked with an offer to ask for a relaunch", async () => {
    const a = await w.signIn(); const b = await w.signIn();
    const first = await expectContract("submitListing", await submit(a.cookie), 201);
    for (const who of [a, b]) {
      const body = await expectContract("submitListing", await submit(who.cookie, { website_url: "https://www.TestProduct.example.test/other" }), 409);
      expect(body.code).toBe("product.already_launched");
      expect(body.details.listing_id).toBe(first.listing.id);
      // No relaunch before the results are out, and never for someone else.
      expect(body.details).toMatchObject({ mine: who === a, relaunch: false });
    }
  });
  test("AC-09: the same app store page is the same product when there is no website", async () => {
    const a = await w.signIn();
    const app = { website_url: null, app_store_url: "https://apps.apple.com/us/app/foo/id1" };
    await expectContract("submitListing", await submit(a.cookie, app), 201);
    await expectContract("submitListing", await submit(a.cookie, { ...app, app_store_url: "https://apps.apple.com/us/app/foo/id1?mt=8" }), 409);
  });
  test("R13 / R12 through the API: the same Apple app from another country is blocked; two Google Site pages are not accepted as websites", async () => {
    const a = await w.signIn();
    await expectContract("submitListing", await submit(a.cookie, { website_url: null, app_store_url: "https://apps.apple.com/us/app/a/id77" }), 201);
    expect((await expectContract("submitListing", await submit(a.cookie, { website_url: null, app_store_url: "https://apps.apple.com/gb/app/a/id77" }), 409)).code).toBe("product.already_launched");
    const site = await expectContract("submitListing", await submit(a.cookie, { website_url: "https://sites.google.com/view/alice" }), 422);
    expect(Object.keys(site.details.fields)).toContain("website_url");
  });
  test("N4 through the API: a Maker's second product on the same github.io subdomain is not blocked as already launched; the same page is", async () => {
    const a = await w.signIn();
    await expectContract("submitListing", await submit(a.cookie, { website_url: "https://alice.github.io/one" }), 201);
    await expectContract("submitListing", await submit(a.cookie, { website_url: "https://alice.github.io/two" }), 201);
    expect((await expectContract("submitListing", await submit(a.cookie, { website_url: "https://alice.github.io/one/docs" }), 409)).code).toBe("product.already_launched");
  });
  test("an unclaimed listing for the same product answers listing.unclaimed with its id", async () => {
    const seeded = w.deps.newId();
    await w.repos.listings.create({ ...(await import("../fixtures")).aListing({ id: seeded, origin: "seed" }), product_key: "testproduct.example.test" }, w.clock.now);
    const m = await w.signIn();
    const body = await expectContract("submitListing", await submit(m.cookie), 409);
    expect(body).toMatchObject({ code: "listing.unclaimed", details: { listing_id: seeded } });
  });
  test("AC-11: a spam-flagged submission is saved as flagged with a case, and is never scheduled", async () => {
    const m = await w.signIn();
    const body = await expectContract("submitListing", await submit(m.cookie, { website_url: "https://bit.ly/abc" }), 201);
    expect(body.launch.state).toBe("flagged");
    const cases = await w.repos.moderation.openCases("flagged_submission");
    expect(cases).toHaveLength(1);
    expect(cases[0].launch_id).toBe(body.launch.id);
    const row = await w.repos.launches.get(body.launch.id);
    expect(row!.spam_reason).toMatch(/shortener/i);
  });
  test("rate limit: the 4th submission for one launch day is 422 naming day, and nothing is stored", async () => {
    const m = await w.signIn();
    for (let i = 0; i < 3; i++) await expectContract("submitListing", await submit(m.cookie, { website_url: `https://p${i}.example.test` }), 201);
    const body = await expectContract("submitListing", await submit(m.cookie, { website_url: "https://p4.example.test" }), 422);
    expect(Object.keys(body.details.fields)).toEqual(["day"]);
    expect(await w.repos.listings.getByProductKey("p4.example.test")).toBeNull();
    await expectContract("submitListing", await submit(m.cookie, { website_url: "https://p5.example.test" }, "2026-12-16"), 201);
  });
  test("401 without a session, 403 when banned", async () => {
    await expectContract("submitListing", await w.call("POST", "/api/v1/listings", { body: { listing: listing(), day: "2026-12-15" } }), 401);
    const m = await w.signIn();
    await w.repos.accounts.setState(m.account.id, "banned", w.clock.now);
    await expectContract("submitListing", await submit(m.cookie), 403);
  });
});

describe("updateListing (AC-23, AC-30, AC-20)", () => {
  test("the Maker edits a scheduled listing and its snapshot is dropped", async () => {
    const m = await w.signIn();
    const { listing: l } = await expectContract("submitListing", await submit(m.cookie), 201);
    await w.deps.snapshots.put("badge", l.id, "sealed", "<old>");
    const body = await expectContract("updateListing", await w.call("PATCH", `/api/v1/listings/${l.id}`, { cookie: m.cookie, body: { tagline: "Better tagline", category: "tools" } }), 200);
    expect(body.tagline).toBe("Better tagline");
    expect(await w.deps.snapshots.get("badge", l.id, "sealed")).toBeNull();
  });
  test("someone else's listing is 403 listing.not_owner; an unclaimed one is 403 listing.unclaimed; unknown is 404", async () => {
    const a = await w.signIn(); const b = await w.signIn();
    const { listing: l } = await expectContract("submitListing", await submit(a.cookie), 201);
    expect((await expectContract("updateListing", await w.call("PATCH", `/api/v1/listings/${l.id}`, { cookie: b.cookie, body: { tagline: "x" } }), 403)).code).toBe("listing.not_owner");
    const seeded = w.deps.newId();
    await w.repos.listings.create((await import("../fixtures")).aListing({ id: seeded, origin: "seed" }), w.clock.now);
    expect((await expectContract("updateListing", await w.call("PATCH", `/api/v1/listings/${seeded}`, { cookie: a.cookie, body: { tagline: "x" } }), 403)).code).toBe("listing.unclaimed");
    await expectContract("updateListing", await w.call("PATCH", `/api/v1/listings/${w.deps.newId()}`, { cookie: a.cookie, body: { tagline: "x" } }), 404);
    await expectContract("updateListing", await w.call("PATCH", `/api/v1/listings/${l.id}`, { body: { tagline: "x" } }), 401);
  });
  test("AC-23: while live only listing facts can change", async () => {
    const { maker, listingId } = await liveLaunch(w);
    const locked = await expectContract("updateListing", await w.call("PATCH", `/api/v1/listings/${listingId}`, { cookie: maker.cookie, body: { name: "New Name" } }), 409);
    expect(locked.code).toBe("listing.locked");
    const facts = await expectContract("updateListing", await w.call("PATCH", `/api/v1/listings/${listingId}`, { cookie: maker.cookie, body: { pricing_model: "freemium", refunds: "30 days", offer: { text: "Launch day", ends_on: "2026-12-20" } } }), 200);
    expect(facts.locked).toBe(true);
    expect(facts.refunds).toBe("30 days");
    expect(facts.offer).toEqual({ text: "Launch day", ends_on: "2026-12-20" });
  });
  test("invalid edits name the fields", async () => {
    const m = await w.signIn();
    const { listing: l } = await expectContract("submitListing", await submit(m.cookie), 201);
    const body = await expectContract("updateListing", await w.call("PATCH", `/api/v1/listings/${l.id}`, { cookie: m.cookie, body: { tagline: "x".repeat(71), pricing_model: "subscription" } }), 422);
    expect(Object.keys(body.details.fields).sort()).toEqual(["plans", "tagline"]);
  });
  test("AC-20: an offer past its end day is not shown", async () => {
    const m = await w.signIn();
    const { listing: l } = await expectContract("submitListing", await submit(m.cookie, { offer: { text: "Deal", ends_on: "2026-12-12" } }), 201);
    expect(l.offer).toEqual({ text: "Deal", ends_on: "2026-12-12" });
    w.clock.now = liveAt("2026-12-13");
    const again = await expectContract("updateListing", await w.call("PATCH", `/api/v1/listings/${l.id}`, { cookie: m.cookie, body: { refunds: "none" } }), 200);
    expect(again.offer).toBeNull();
  });
});

describe("moveLaunchDay (AC-23)", () => {
  test("moves a scheduled launch up to 2 days before it", async () => {
    const m = await w.signIn();
    const { launch } = await expectContract("submitListing", await submit(m.cookie, {}, "2026-12-15"), 201);
    const body = await expectContract("moveLaunchDay", await w.call("PATCH", `/api/v1/launches/${launch.id}`, { cookie: m.cookie, body: { day: "2026-12-20" } }), 200);
    expect(body.day).toBe("2026-12-20");
    expect((await w.repos.launches.getDay("2026-12-15"))!.launch_count).toBe(0);
  });
  test("less than 2 days before the day it is launch.day_move_closed", async () => {
    const m = await w.signIn();
    const { launch } = await expectContract("submitListing", await submit(m.cookie, {}, "2026-12-15"), 201);
    w.clock.now = liveAt("2026-12-14");
    const body = await expectContract("moveLaunchDay", await w.call("PATCH", `/api/v1/launches/${launch.id}`, { cookie: m.cookie, body: { day: "2026-12-30" } }), 409);
    expect(body.code).toBe("launch.day_move_closed");
  });
  test("owner only, unknown 404, the new day must be 2 to 60 days ahead", async () => {
    const a = await w.signIn(); const b = await w.signIn();
    const { launch } = await expectContract("submitListing", await submit(a.cookie, {}, "2026-12-25"), 201);
    expect((await expectContract("moveLaunchDay", await w.call("PATCH", `/api/v1/launches/${launch.id}`, { cookie: b.cookie, body: { day: "2026-12-28" } }), 403)).code).toBe("launch.not_owner");
    await expectContract("moveLaunchDay", await w.call("PATCH", `/api/v1/launches/${w.deps.newId()}`, { cookie: a.cookie, body: { day: "2026-12-28" } }), 404);
    const body = await expectContract("moveLaunchDay", await w.call("PATCH", `/api/v1/launches/${launch.id}`, { cookie: a.cookie, body: { day: "2026-12-11" } }), 422);
    expect(Object.keys(body.details.fields)).toEqual(["day"]);
    await expectContract("moveLaunchDay", await w.call("PATCH", `/api/v1/launches/${launch.id}`, { body: { day: "2026-12-28" } }), 401);
  });
  test("a live launch cannot move", async () => {
    const { maker, launchId } = await liveLaunch(w);
    const body = await expectContract("moveLaunchDay", await w.call("PATCH", `/api/v1/launches/${launchId}`, { cookie: maker.cookie, body: { day: "2026-12-30" } }), 409);
    expect(body.code).toBe("launch.day_move_closed");
  });
});

describe("requestReview (AC-11b) and requestRelaunch (AC-09)", () => {
  test("a rejected launch goes back to flagged and a case is opened", async () => {
    const m = await w.signIn();
    const { launch } = await expectContract("submitListing", await submit(m.cookie), 201);
    await w.repos.launches.setState(launch.id, "rejected", w.clock.now, { reject_reason: "Looks like spam" });
    const body = await expectContract("requestReview", await w.call("POST", `/api/v1/launches/${launch.id}/review-requests`, { cookie: m.cookie }), 201);
    expect(body.state).toBe("flagged");
    expect((await w.repos.moderation.openCases("flagged_submission")).some((c) => c.launch_id === launch.id)).toBe(true);
  });
  test("only a rejected launch of the caller", async () => {
    const a = await w.signIn(); const b = await w.signIn();
    const { launch } = await expectContract("submitListing", await submit(a.cookie), 201);
    expect((await expectContract("requestReview", await w.call("POST", `/api/v1/launches/${launch.id}/review-requests`, { cookie: a.cookie }), 409)).code).toBe("launch.invalid_state");
    await w.repos.launches.setState(launch.id, "rejected", w.clock.now);
    expect((await expectContract("requestReview", await w.call("POST", `/api/v1/launches/${launch.id}/review-requests`, { cookie: b.cookie }), 403)).code).toBe("launch.not_owner");
    await expectContract("requestReview", await w.call("POST", `/api/v1/launches/${launch.id}/review-requests`), 401);
  });
  test("a relaunch request opens a case for a Moderator, the owner only, the note required", async () => {
    const a = await w.signIn(); const b = await w.signIn();
    const { listing: l, launch } = await expectContract("submitListing", await submit(a.cookie), 201);
    const path = `/api/v1/listings/${l.id}/relaunch-requests`;
    await w.repos.launches.setState(launch.id, "revealed", w.clock.now); // a relaunch is asked for after the first launch was revealed (AC-09)
    const body = await expectContract("requestRelaunch", await w.call("POST", path, { cookie: a.cookie, body: { note: "Version 2 adds offline sync." } }), 201);
    expect(body).toMatchObject({ kind: "relaunch_request", state: "open", listing_id: l.id, note: "Version 2 adds offline sync." });
    expect((await expectContract("requestRelaunch", await w.call("POST", path, { cookie: b.cookie, body: { note: "n" } }), 403)).code).toBe("listing.not_owner");
    await expectContract("requestRelaunch", await w.call("POST", path, { cookie: a.cookie, body: { note: "" } }), 422);
    await expectContract("requestRelaunch", await w.call("POST", path, { body: { note: "n" } }), 401);
  });
});

describe("listMyLaunches", () => {
  test("the caller's launches with state, reject reason and go-live time", async () => {
    const m = await w.signIn(); const other = await w.signIn();
    const a = await expectContract("submitListing", await submit(m.cookie, { website_url: "https://one.example.test" }, "2026-12-15"), 201);
    const b = await expectContract("submitListing", await submit(m.cookie, { website_url: "https://two.example.test" }, "2026-12-16"), 201);
    await w.repos.launches.setState(b.launch.id, "rejected", w.clock.now, { reject_reason: "Spam" });
    await expectContract("submitListing", await submit(other.cookie, { website_url: "https://three.example.test" }), 201);
    const page = await expectContract("listMyLaunches", await w.call("GET", "/api/v1/me/launches", { cookie: m.cookie }), 200);
    expect(page.items.map((i: any) => i.launch.id).sort()).toEqual([a.launch.id, b.launch.id].sort());
    const rejected = page.items.find((i: any) => i.launch.id === b.launch.id);
    expect(rejected).toMatchObject({ listing_name: "Test Product", launch: { state: "rejected", reject_reason: "Spam" } });
    expect(ptDay(Date.parse(rejected.launch.live_at))).toBe("2026-12-16");
    await expectContract("listMyLaunches", await w.call("GET", "/api/v1/me/launches"), 401);
  });
});

describe("product identity, review findings 12, 13, 33", () => {
  test("the same app store page is one product even when the websites differ (AC-09)", async () => {
    const a = await w.signIn(); const b = await w.signIn();
    const store = "https://apps.apple.com/us/app/acme/id42";
    await expectContract("submitListing", await submit(a.cookie, { website_url: "https://acme-one.example.test", app_store_url: store }), 201);
    const res = await submit(b.cookie, { website_url: "https://acme-two.example.test", app_store_url: store, name: "Other" });
    expect((await expectContract("submitListing", res, 409)).code).toBe("product.already_launched");
  });
  test("editing the website recomputes the product key, so once-per-product cannot be dodged (AC-09)", async () => {
    const a = await w.signIn(); const b = await w.signIn();
    const one = await expectContract("submitListing", await submit(a.cookie), 201);
    await expectContract("submitListing", await submit(b.cookie, { website_url: "https://taken.example.test", name: "Taken" }, "2026-12-16"), 201);
    const clash = await w.call("PATCH", `/api/v1/listings/${one.listing.id}`, { cookie: a.cookie, body: { website_url: "https://www.taken.example.test/x" } });
    expect((await clash.json() as any).code).toBe("product.already_launched");
    const fine = await w.call("PATCH", `/api/v1/listings/${one.listing.id}`, { cookie: a.cookie, body: { website_url: "https://moved.example.test" } });
    expect(fine.status).toBe(200);
    expect((await w.repos.listings.get(one.listing.id))!.product_key).toBe("moved.example.test");
    const after = await submit(b.cookie, { website_url: "https://testproduct.example.test", name: "Reuse" }, "2026-12-17"); // the old key is free again
    expect(after.status).toBe(201);
  });
  test("bad enums, empty category and platforms, javascript links and wrong types answer 422 with named fields, never 500 (AC-08)", async () => {
    const m = await w.signIn();
    for (const [over, field] of [[{ pricing_model: "x" }, "pricing_model"], [{ kind: "x" }, "kind"], [{ category: "" }, "category"], [{ platforms: [] }, "platforms"], [{ website_url: "javascript:alert(1)", app_store_url: "https://apps.apple.com/a/id1" }, "website_url"], [{ name: 5 }, "name"], [{ plans: "x" }, "plans"]] as [object, string][]) {
      const res = await submit(m.cookie, over);
      expect(res.status, JSON.stringify(over)).toBe(422);
      expect(Object.keys((await res.json() as any).details.fields)).toContain(field);
    }
  });
});

describe("a claimed listing gets its first launch (AC-30, ADR-0016)", () => {
  const claimed = async (cookieOwner: string) => {
    const id = w.deps.newId();
    await w.repos.listings.create({ ...(await import("../fixtures")).aListing({ id, origin: "seed" }), product_key: "testproduct.example.test" }, w.clock.now);
    await w.repos.listings.setMaker(id, cookieOwner, w.clock.now);
    return id;
  };
  test("its Maker submits it with a day: the same listing, with the new facts, is scheduled; a second try is blocked", async () => {
    const m = await w.signIn();
    const id = await claimed(m.account.id);
    const plans = [{ name: "Pro", amount_minor: 900, currency: "USD", billing_period: "month" }];
    const body = await expectContract("submitListing", await submit(m.cookie, { tagline: "New words", pricing_model: "subscription", plans }), 201);
    expect(body.listing).toMatchObject({ id, tagline: "New words", plans });
    expect(body.launch).toMatchObject({ state: "scheduled", day: "2026-12-15", is_relaunch: false });
    expect((await w.repos.launches.getDay("2026-12-15"))!.launch_count).toBe(1);
    expect((await expectContract("submitListing", await submit(m.cookie), 409)).code).toBe("product.already_launched");
  });
  test("nobody else can launch it, and a pulled launch cannot be replaced this way", async () => {
    const m = await w.signIn(); const other = await w.signIn();
    await claimed(m.account.id);
    expect((await expectContract("submitListing", await submit(other.cookie), 409)).code).toBe("product.already_launched");
    const { launch } = await expectContract("submitListing", await submit(m.cookie), 201);
    await w.repos.launches.setState(launch.id, "pulled", w.clock.now);
    expect((await expectContract("submitListing", await submit(m.cookie), 409)).code).toBe("product.already_launched");
  });
  test("an app store page that belongs to another listing is refused before anything changes", async () => {
    const m = await w.signIn();
    const id = await claimed(m.account.id);
    const app = "https://apps.apple.com/us/app/a/id77";
    await expectContract("submitListing", await submit(m.cookie, { website_url: "https://else.example.test", app_store_url: app }), 201);
    const before = await w.repos.listings.get(id);
    expect((await w.call("POST", "/api/v1/listings", { cookie: m.cookie, body: { listing: listing({ app_store_url: app, tagline: "Changed" }), day: "2026-12-16" } })).status).toBe(409);
    expect(await w.repos.listings.get(id)).toEqual(before);
  });
});

describe("picture and description", () => {
  test("are saved, returned in the contract's shape, changed and cleared", async () => {
    const m = await w.signIn();
    const made = await expectContract("submitListing", await submit(m.cookie, { picture_url: "https://acme.example.test/shot.png", description: "  Keeps notes.\nSyncs them.  " }), 201);
    expect(made.listing).toMatchObject({ picture_url: "https://acme.example.test/shot.png", description: "Keeps notes.\nSyncs them." });
    const changed = await expectContract("updateListing", await w.call("PATCH", `/api/v1/listings/${made.listing.id}`, { cookie: m.cookie, body: { description: "" } }), 200);
    expect(changed).toMatchObject({ picture_url: "https://acme.example.test/shot.png", description: null });
  });
});
