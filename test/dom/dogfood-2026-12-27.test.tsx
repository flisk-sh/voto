// What a new maker ran into on 2026-12-27, each held by a test.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { distinctPlans } from "../../src/api/imports";
import { claimFailure } from "../../src/app/routes/claim";
import { pricesDiffer } from "../../src/jobs/price-check";
import { aListing } from "../fixtures";
import { type DomPage, openPage } from "../support/dom";
import { page } from "../support/render";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
let dom: DomPage | null = null;
beforeEach(() => { w = createWorld(); }); // the clock stands on 2026-12-10
afterEach(() => { dom?.close(); dom = null; });

const facts = (o: Record<string, unknown> = {}) => ({ name: "Acme", tagline: "t", website_url: "https://acme.example.test", category: "ai", kind: "software", platforms: ["web"], pricing_model: "free", plans: [], ...o });
const submit = (cookie: string, o: Record<string, unknown> = {}, day = "2026-12-20") => w.call("POST", "/api/v1/listings", { cookie, body: { listing: facts(o), day } });
const plan = (name: string, amount_minor: number, billing_period: "once" | "month" | "year") => ({ name, amount_minor, currency: "USD", billing_period });
const button = (label: string) => [...dom!.doc.querySelectorAll("button")].find((b) => b.textContent?.includes(label))!;

describe("submitting", () => {
  test("a monthly and a yearly plan with one name are a named field problem, not a server error", async () => {
    const m = await w.signIn();
    const res = await submit(m.cookie, { pricing_model: "subscription", plans: [plan("Pro", 900, "month"), plan("Pro", 9000, "year")] });
    expect(res.status).toBe(422);
    expect(Object.keys(((await res.json()) as any).details.fields)).toEqual(["plans[1].name"]);
    expect((await submit(m.cookie, { pricing_model: "subscription", plans: [plan("Pro", 900, "month"), plan("Pro yearly", 9000, "year")] })).status).toBe(201);
  });
  test("an import names such plans apart", () => {
    expect(distinctPlans([plan("Pro", 900, "month"), plan("Pro", 9000, "year")]).map((p) => p.name)).toEqual(["Pro monthly", "Pro yearly"]);
    expect(distinctPlans([plan("Pro", 900, "month"), plan("Pro", 9000, "month"), plan("Pro", 900, "month")]).map((p) => p.name)).toEqual(["Pro", "Pro 2"]);
    expect(distinctPlans([plan("Free", 0, "month"), plan("Pro", 900, "month")]).map((p) => p.name)).toEqual(["Free", "Pro"]);
  });
  test("an offer that has already ended and an impossible price are refused", async () => {
    const m = await w.signIn();
    const fields = async (o: Record<string, unknown>) => Object.keys(((await (await submit(m.cookie, o)).json()) as any).details.fields);
    expect(await fields({ offer: { text: "50% off", ends_on: "2026-12-09" } })).toEqual(["offer.ends_on"]);
    expect(await fields({ pricing_model: "subscription", plans: [plan("Pro", 1e21, "month")] })).toEqual(["plans[0].amount_minor"]);
    expect((await submit(m.cookie, { offer: { text: "50% off", ends_on: "2026-12-10" } })).status).toBe(201); // it ends today
  });
  test("an edit cannot swap in a shortened link that a submit would have held for a Moderator", async () => {
    const l = await liveLaunch(w, { state: "scheduled", day: "2026-12-20" });
    const res = await w.call("PATCH", `/api/v1/listings/${l.listingId}`, { cookie: l.maker.cookie, body: { website_url: "https://bit.ly/abc" } });
    expect(res.status).toBe(422);
    expect((await w.repos.listings.get(l.listingId))!.website_url).not.toContain("bit.ly");
  });
});

describe("editing a scheduled launch", () => {
  test("a refused day says why; it does not say that the listing was saved", async () => {
    const m = await w.signIn();
    const { listing, launch } = (await (await submit(m.cookie)).json()) as any;
    for (let i = 0; i < 3; i++) await submit(m.cookie, { website_url: `https://full${i}.example.test` }, "2026-12-22");
    dom = await openPage(w, `/submit/form?listing=${listing.id}`, { cookie: m.cookie });
    await dom.settle();
    expect(button("Save changes")).toBeDefined();
    expect(button("Submit for launch")).toBeUndefined();
    const day = [...dom.doc.querySelectorAll("input")].find((i) => /2026/.test((i as HTMLInputElement).value)) as HTMLInputElement;
    await dom.type(day, "Dec 22, 2026");
    await dom.click(button("Save changes"));
    await dom.settle();
    expect(dom.text()).toContain("You can launch at most 3 products on one day.");
    expect(dom.text()).not.toContain("Listing saved.");
    expect((await w.repos.launches.get(launch.id))!.day).toBe("2026-12-20");
  });
  test("saving without touching the day sends no day", async () => {
    const m = await w.signIn();
    const { listing } = (await (await submit(m.cookie)).json()) as any;
    dom = await openPage(w, `/submit/form?listing=${listing.id}`, { cookie: m.cookie });
    await dom.settle();
    await dom.click(button("Save changes"));
    await dom.settle();
    expect(dom.text()).toContain("Listing saved.");
    expect(dom.fetches.filter((f) => f.url.includes("/api/v1/launches/"))).toEqual([]);
  });
});

describe("claiming", () => {
  const claimed = async () => {
    const m = await w.signIn();
    const id = w.deps.newId();
    await w.repos.listings.create({ ...aListing({ id, origin: "seed" }), name: "Claimed Tool" }, w.clock.now);
    await w.repos.listings.setMaker(id, m.account.id, w.clock.now);
    return { m, id };
  };
  test("a claimed product with no launch yet stands in My launches with its next step", async () => {
    const { m, id } = await claimed();
    const p = await page(w, "/me/launches", m.cookie);
    expect(p.text).toContain("Claimed Tool");
    expect(p.text).toContain("Not launched yet");
    expect(p.text).not.toContain("You have not launched anything yet");
    expect(p.html).toContain(`href="/submit/form?listing=${id}"`);
  });
  test("a home page that cannot be read is told apart from one without the code", async () => {
    const m = await w.signIn();
    const id = w.deps.newId();
    await w.repos.listings.create({ ...aListing({ id, origin: "seed" }), website_url: "https://slow.example.test", product_key: "slow.example.test" }, w.clock.now);
    const c = (await (await w.call("POST", `/api/v1/listings/${id}/claims`, { cookie: m.cookie })).json()) as any;
    const check = async () => (await (await w.call("POST", `/api/v1/claims/${c.id}/check`, { cookie: m.cookie })).json()) as any;
    expect(claimFailure(await check())).toBe("unreadable"); // no page answers there
    w.pages["https://slow.example.test"] = "<p>hello</p>";
    expect(claimFailure(await check())).toBe("proof_missing");
    expect(claimFailure({ code: "claim.proof_missing", details: { expired: true } })).toBe("expired");
    expect(claimFailure({ code: "internal.error" })).toBe("failed");
  });
});

test("a yearly price from structured data, which names no period, is not a changed price", () => {
  const yearly = plan("Pro", 9000, "year");
  expect(pricesDiffer([yearly], [plan("Pro", 9000, "month")], "structured")).toBe(false);
  expect(pricesDiffer([yearly], [plan("Pro", 9900, "month")], "structured")).toBe(true);
  expect(pricesDiffer([yearly], [plan("Pro", 9000, "month")], "ai")).toBe(true);
});

test("a listing before its day says when the vote opens", async () => {
  const l = await liveLaunch(w, { state: "scheduled", day: "2026-12-20" });
  expect((await page(w, `/listings/${l.listingId}`)).text).toContain("Voting opens on Dec 20, 2026 at 00:01 Pacific Time.");
});

test("an address with a broken %-sequence is a missing page, not a crash", async () => {
  expect((await page(w, "/listings/%E0%A4%A")).status).toBe(404);
});
