import { describe, expect, test } from "bun:test";
import { canLaunch, claimTransition } from "../../../src/domain/listing/claim";
import { offerVisible } from "../../../src/domain/listing/offer";
import { nextPriceState, type PriceState } from "../../../src/domain/listing/price";
import { type ListingInput, validateListing } from "../../../src/domain/listing/validate";

const ok = (over: Partial<ListingInput> = {}): ListingInput => ({
  name: "Voto", tagline: "Fair launches", website_url: "https://voto.example.test", category: "tools", kind: "software",
  platforms: ["web"], pricing_model: "free", ...over,
});
const fields = (i: ListingInput) => Object.keys(validateListing(i)).sort();

describe("validateListing (AC-08)", () => {
  test("a good free listing has no problems", () => expect(validateListing(ok())).toEqual({}));
  test("name 1 to 60", () => {
    expect(fields(ok({ name: "" }))).toEqual(["name"]);
    expect(fields(ok({ name: "x".repeat(60) }))).toEqual([]);
    expect(fields(ok({ name: "x".repeat(61) }))).toEqual(["name"]);
  });
  test("tagline: optional, at most 70", () => {
    expect(fields(ok({ tagline: "x".repeat(70) }))).toEqual([]);
    expect(fields(ok({ tagline: "x".repeat(71) }))).toEqual(["tagline"]);
    for (const tagline of ["", null, undefined]) expect(fields(ok({ tagline }))).toEqual([]); // optional
  });
  test("category 40, refunds 200, offer text 140", () => {
    expect(fields(ok({ category: "x".repeat(41) }))).toEqual(["category"]);
    expect(fields(ok({ category: "x".repeat(40) }))).toEqual([]);
    expect(fields(ok({ refunds: "x".repeat(201) }))).toEqual(["refunds"]);
    expect(fields(ok({ refunds: "x".repeat(200) }))).toEqual([]);
    expect(fields(ok({ offer: { text: "x".repeat(141), ends_on: "2027-01-01" } }))).toEqual(["offer.text"]);
    expect(fields(ok({ offer: { text: "x".repeat(140), ends_on: "2027-01-01" } }))).toEqual([]);
  });
  test("platforms at most 10, plans at most 10", () => {
    expect(fields(ok({ platforms: Array(11).fill("web") }))).toEqual(["platforms"]);
    expect(fields(ok({ platforms: Array(10).fill("web") }))).toEqual([]);
    const plan = (n: number) => ({ name: "P" + n, amount_minor: 100, currency: "USD", billing_period: "month" as const });
    expect(fields(ok({ pricing_model: "subscription", plans: Array.from({ length: 11 }, (_, i) => plan(i)) }))).toEqual(["plans"]);
    expect(fields(ok({ pricing_model: "subscription", plans: Array.from({ length: 10 }, (_, i) => plan(i)) }))).toEqual([]);
  });
  test("a paid model needs a plan with a price", () => {
    for (const m of ["subscription", "one_time"] as const) {
      expect(fields(ok({ pricing_model: m }))).toEqual(["plans"]);
      expect(fields(ok({ pricing_model: m, plans: [] }))).toEqual(["plans"]);
    }
    expect(fields(ok({ pricing_model: "freemium" }))).toEqual([]);
    expect(fields(ok({ pricing_model: "quote" }))).toEqual([]);
  });
  test("plan fields: name 1 to 40, amount above 0 on a paid plan, 3-letter currency", () => {
    const base = { name: "Pro", amount_minor: 900, currency: "USD", billing_period: "month" as const };
    const f = (p: object) => fields(ok({ pricing_model: "subscription", plans: [{ ...base, ...p }] }));
    expect(f({})).toEqual([]);
    expect(f({ name: "" })).toEqual(["plans[0].name"]);
    expect(f({ name: "x".repeat(41) })).toEqual(["plans[0].name"]);
    expect(f({ amount_minor: -1 })).toEqual(["plans[0].amount_minor"]);
    expect(f({ amount_minor: 0 })).toEqual(["plans[0].amount_minor"]); // review major 13: a paid plan needs a price above 0
    expect(f({ currency: "US" })).toEqual(["plans[0].currency"]);
    expect(f({ currency: "usd" })).toEqual(["plans[0].currency"]);
  });
  test("an offer needs an end date", () => {
    expect(fields(ok({ offer: { text: "50% off", ends_on: "" } }))).toEqual(["offer.ends_on"]);
    expect(fields(ok({ offer: { text: "50% off", ends_on: "soon" } }))).toEqual(["offer.ends_on"]);
  });
  test("at least one of website or app store page", () => {
    expect(fields(ok({ website_url: null }))).toEqual(["website_url"]);
    expect(fields(ok({ website_url: null, app_store_url: "https://apps.apple.com/app/id1" }))).toEqual([]);
  });
  test("free trial must be positive", () => {
    expect(fields(ok({ free_trial_days: 0 }))).toEqual(["free_trial_days"]);
    expect(fields(ok({ free_trial_days: 14 }))).toEqual([]);
    for (const bad of [1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(fields(ok({ free_trial_days: bad }))).toEqual(["free_trial_days"]); // R25: whole days only
  });
  test("names every failing field in one result, with a plain reason (AC-08)", () => {
    const r = validateListing(ok({ pricing_model: "subscription", tagline: "x".repeat(71), offer: { text: "off", ends_on: "" } }));
    expect(Object.keys(r).sort()).toEqual(["offer.ends_on", "plans", "tagline"]);
    for (const v of Object.values(r)) expect(v.length).toBeGreaterThan(8);
  });
});

describe("offerVisible (AC-20)", () => {
  const offer = { text: "Launch deal", ends_on: "2026-12-10" };
  test("shown through the end day in PT, hidden from the next day", () => {
    expect(offerVisible({ offer }, "2026-12-09")).toBe(true);
    expect(offerVisible({ offer }, "2026-12-10")).toBe(true);
    expect(offerVisible({ offer }, "2026-12-11")).toBe(false);
  });
  test("no offer is never visible", () => expect(offerVisible({ offer: null }, "2026-12-09")).toBe(false));
});

describe("price state machine (AC-19)", () => {
  const s0: PriceState = { price_status: "unchecked", failed_price_reads: 0, price_changed_on: null };
  test("match becomes ok and resets failures", () => {
    const s = nextPriceState({ ...s0, failed_price_reads: 1 }, { outcome: "match" }, "2026-12-01");
    expect(s).toEqual({ price_status: "ok", failed_price_reads: 0, price_changed_on: null });
  });
  test("changed records the PT day", () => {
    const s = nextPriceState(s0, { outcome: "changed" }, "2026-12-01");
    expect(s).toEqual({ price_status: "changed", failed_price_reads: 0, price_changed_on: "2026-12-01" });
  });
  test("a changed day is kept while it stays changed", () => {
    const s = nextPriceState({ price_status: "changed", failed_price_reads: 0, price_changed_on: "2026-12-01" }, { outcome: "changed" }, "2026-12-08");
    expect(s.price_changed_on).toBe("2026-12-01");
  });
  test("first failure keeps the status, second failure is not_checked, a good read resets", () => {
    const a = nextPriceState({ ...s0, price_status: "ok" }, { outcome: "failed" }, "d");
    expect(a).toEqual({ price_status: "ok", failed_price_reads: 1, price_changed_on: null });
    const b = nextPriceState(a, { outcome: "failed" }, "d");
    expect(b.price_status).toBe("not_checked");
    expect(b.failed_price_reads).toBe(2);
    const c = nextPriceState(b, { outcome: "match" }, "d");
    expect(c.price_status).toBe("ok");
    expect(c.failed_price_reads).toBe(0);
  });
});

describe("claim state machine (AC-30)", () => {
  test("pending moves to claimed or expired only", () => {
    expect(claimTransition("pending", "claimed")).toBe("claimed");
    expect(claimTransition("pending", "expired")).toBe("expired");
    expect(claimTransition("claimed", "expired")).toBeNull();
    expect(claimTransition("expired", "claimed")).toBeNull();
  });
  test("an unclaimed listing cannot launch or take votes", () => {
    expect(canLaunch({ maker_id: null })).toBe(false);
    expect(canLaunch({ maker_id: "m1" })).toBe(true);
  });
});

describe("validateListing, the gaps the review found (AC-07, AC-08, review major 13)", () => {
  const bad = (over: Record<string, unknown>) => fields(ok(over as Partial<ListingInput>));
  test("an empty category or no platforms is refused", () => {
    expect(bad({ category: "" })).toContain("category");
    expect(bad({ category: "   " })).toContain("category");
    expect(bad({ platforms: [] })).toContain("platforms");
    expect(bad({ platforms: ["web", ""] })).toContain("platforms");
  });
  test("a kind or pricing model outside the lists is refused", () => {
    expect(bad({ kind: "spaceship" })).toContain("kind");
    expect(bad({ pricing_model: "free-ish" })).toContain("pricing_model");
  });
  test("a paid plan priced 0 is refused, a free plan may be 0", () => {
    const paid = { pricing_model: "subscription", plans: [{ name: "Pro", amount_minor: 0, currency: "USD", billing_period: "month" }] };
    expect(bad(paid)).toContain("plans[0].amount_minor");
    expect(bad({ pricing_model: "freemium", plans: [{ name: "Free", amount_minor: 0, currency: "USD", billing_period: "month" }] })).toEqual([]);
  });
  test("only http and https links are accepted, never javascript: or data:", () => {
    expect(bad({ website_url: "javascript:alert(1)" })).toContain("website_url");
    expect(bad({ website_url: null, app_store_url: "https://apps.apple.com/app/x/id1", logo_url: "data:text/html,x" })).toContain("logo_url");
    expect(bad({ website_url: "https://voto.example.test", app_store_url: "javascript:1" })).toContain("app_store_url");
    expect(bad({ website_url: "https://voto.example.test", pricing_url: "ftp://x" })).toContain("pricing_url");
  });
  test("a code host is not a product's own website", () => {
    expect(bad({ website_url: "https://github.com/alice/one" })).toContain("website_url");
    expect(bad({ website_url: "https://www.npmjs.com/package/x" })).toContain("website_url");
  });
  test("a wrong type is a field problem, never a throw", () => {
    for (const over of [{ name: 5 }, { tagline: null }, { category: {} }, { platforms: "web" }, { plans: "x" }, { plans: [null] }, { offer: "x" }, { free_trial_days: "7" }, { refunds: 3 }])
      expect(() => validateListing(ok(over as any))).not.toThrow();
    expect(bad({ name: 5 })).toContain("name");
    expect(bad({ platforms: "web" })).toContain("platforms");
  });
});

describe("validateListing: picture and description", () => {
  const base: ListingInput = { name: "Acme", category: "other", kind: "software", platforms: ["web"], pricing_model: "free", website_url: "https://acme.example" };
  test("a short plain description and a picture link pass", () => {
    expect(fields({ ...base, description: "Reads 500 files a second. Voting open to teams.", picture_url: "https://acme.example/og.png" })).toEqual([]);
  });
  test("a long one, a tally or a bad link is named", () => {
    for (const description of ["x".repeat(601), "We were #1 on Product Hunt", "Loved by users: 500 votes", 5 as any]) expect(fields({ ...base, description })).toEqual(["description"]);
    expect(fields({ ...base, picture_url: "javascript:alert(1)" })).toEqual(["picture_url"]);
  });
});
