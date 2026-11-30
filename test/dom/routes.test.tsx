// Every page route taken over in a DOM by the client code, against the real loaders and handlers (review lap 3, ASK 14).
// The hydration mismatch of lap 2 (React #418 on the board) is what this catches: `errors` holds recoverable errors and console errors.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { type DomPage, openPage } from "../support/dom";
import { createWorld, liveLaunch, signInModerator, type World } from "../support/world";

let w: World;
let dom: DomPage | null = null;
beforeEach(() => { w = createWorld(); });
afterEach(() => { dom?.close(); dom = null; });

/** A launch that went live yesterday and was revealed, with its result, so the results pages have something to show. */
async function revealedYesterday() {
  const l = await liveLaunch(w, { day: "2026-12-09", state: "revealed" });
  w.d1.raw.run("update launch_day set state = 'revealed', revealed_at = ? where day = '2026-12-09'", [w.clock.now - 3_600_000]);
  await w.repos.launches.writeResults("2026-12-09", [{ launch_id: l.launchId, rank: 1, score: 7, votes_received: 3, nc_automated: 0, nc_coordinated: 0, nc_low_trust: 0, rules_version: "t" }], w.clock.now);
  return l;
}
async function open(path: string, cookie?: string) {
  dom = await openPage(w, path, { cookie });
  await dom.settle();
  return dom;
}

describe("every route takes over its server page with no mismatch", () => {
  test("SCR-01 board, a visitor: rows are drawn and every launch has a Vote link to sign-in", async () => {
    await liveLaunch(w); await liveLaunch(w);
    const d = await open("/");
    expect(d.errors).toEqual([]);
    expect(d.doc.querySelectorAll('a[href^="/sign-in?next="]').length).toBeGreaterThanOrEqual(2);
    expect(d.text()).toContain("Maker Product");
    expect(d.text()).not.toMatch(/\brank\b|#\d|\d+ votes\b/i);
  });
  test("SCR-02 results of a revealed day", async () => {
    await revealedYesterday();
    const d = await open("/days/2026-12-09");
    expect(d.errors).toEqual([]);
    expect(d.text()).toContain("Maker Product");
  });
  test("SCR-03 listing", async () => {
    const l = await liveLaunch(w);
    const d = await open(`/listings/${l.listingId}`);
    expect(d.errors).toEqual([]);
    expect(d.text()).toContain("Maker Product");
  });
  test("SCR-04 sign-in offers the provider buttons", async () => {
    const d = await open("/sign-in");
    expect(d.errors).toEqual([]);
    expect(d.text()).toMatch(/GitHub/);
  });
  test("SCR-05 link page: a bad link is refused on the page, a good one leaves for the form", async () => {
    const m = await w.signIn();
    const d = await open("/submit", m.cookie);
    expect(d.errors).toEqual([]);
    const input = d.doc.querySelector("input")!;
    await d.type(input, "https://localhost/"); // valid for the browser, not a product link
    await d.click([...d.doc.querySelectorAll("button")].find((b) => /Fill in the form/.test(b.textContent ?? ""))!);
    expect(d.text()).toContain("That is not a link");
    expect(d.navigations).toEqual([]);
    await d.type(input, "https://acme.example.test/");
    await d.click([...d.doc.querySelectorAll("button")].find((b) => /Fill in the form/.test(b.textContent ?? ""))!);
    expect(d.navigations).toEqual(["/submit/form?link=https%3A%2F%2Facme.example.test%2F"]);
    expect(d.fetches.filter((f) => f.url.includes("/imports"))).toEqual([]); // the next page reads it, not this one
  });
  test("SCR-06 submit form, by hand and editing a listing", async () => {
    const l = await liveLaunch(w, { state: "scheduled", day: "2026-12-20" });
    const blank = await open("/submit/form", (await w.signIn()).cookie);
    expect(blank.errors).toEqual([]);
    expect(blank.text()).toContain("Submit for launch");
    blank.close();
    const edit = await open(`/submit/form?listing=${l.listingId}`, l.maker.cookie);
    expect(edit.errors).toEqual([]);
    expect([...edit.doc.querySelectorAll("input")].map((i) => (i as HTMLInputElement).value)).toContain("Maker Product");
  });
  test("SCR-07 my launches", async () => {
    const l = await liveLaunch(w, { state: "scheduled", day: "2026-12-20" });
    const d = await open("/me/launches", l.maker.cookie);
    expect(d.errors).toEqual([]);
    expect(d.text()).toContain("Maker Product");
  });
  test("SCR-08 my results and SCR-09 badge page", async () => {
    const l = await revealedYesterday();
    const results = await open(`/me/launches/${l.launchId}/results`, l.maker.cookie);
    expect(results.errors).toEqual([]);
    results.close();
    const badge = await open(`/me/launches/${l.launchId}/badge`, l.maker.cookie);
    expect(badge.errors).toEqual([]);
    expect(badge.text()).toMatch(/badge/i);
  });
  test("SCR-10 claim page of an unclaimed listing", async () => {
    const id = w.deps.newId();
    await w.repos.listings.create({ id, product_key: "seeded.example.test", maker_id: null, origin: "seed", name: "Seeded", tagline: "t", website_url: "https://seeded.example.test", app_store_url: null, logo_url: null, category: "tools", kind: "software", platforms: ["web"], pricing_model: "free", plans: [], free_trial_days: null, offer_text: null, offer_ends_on: null, pricing_url: null, refunds: null, source_repo: null } as never, w.clock.now);
    const m = await w.signIn();
    const d = await open(`/claim/${id}`, m.cookie);
    expect(d.errors).toEqual([]);
    expect(d.text()).toMatch(/claim/i);
  });
  test("SCR-11 report page", async () => {
    const l = await liveLaunch(w);
    const m = await w.signIn();
    const d = await open(`/listings/${l.listingId}/report`, m.cookie);
    expect(d.errors).toEqual([]);
    expect(d.text()).toMatch(/report/i);
  });
  test("SCR-12 moderator queue and SCR-13 a case", async () => {
    const l = await liveLaunch(w, { state: "flagged", day: "2026-12-15" });
    const caseId = w.deps.newId();
    await w.repos.moderation.createCase({ id: caseId, kind: "flagged_submission", listing_id: l.listingId, launch_id: l.launchId, note: "shortener" }, w.clock.now);
    const mod = await signInModerator(w);
    const queue = await open("/mod", mod.cookie);
    expect(queue.errors).toEqual([]);
    expect(queue.text()).toContain("Flagged submission");
    expect(queue.text()).toContain("shortener");
    queue.close();
    const one = await open(`/mod/cases/${caseId}`, mod.cookie);
    expect(one.errors).toEqual([]);
    expect(one.text()).toMatch(/shortener/);
  });
  test("SCR-14 notices", async () => {
    const m = await w.signIn();
    const d = await open("/me/notice", m.cookie);
    expect(d.errors).toEqual([]);
  });
  test("an address nobody serves is the 404 page, and takes over without a mismatch", async () => {
    const d = await open("/nope/at/all");
    expect(d.status).toBe(404);
    expect(d.errors).toEqual([]);
  });
});
