// The submit pages in a DOM (review lap 3, N11): opening the form address imports nothing; the link page's own click does.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { markImportAsked, takeImportAsked } from "../../src/app/lib/listing-form";
import { aListing } from "../fixtures";
import { type DomPage, openPage } from "../support/dom";
import { createWorld, type World } from "../support/world";

let w: World;
let dom: DomPage | null = null;
beforeEach(() => { w = createWorld(); w.pages["https://acme.example.test/"] = `<title>Acme Notes</title><meta name="description" content="Notes that sync">`; });
afterEach(() => { dom?.close(); dom = null; });
const hits = () => (w.d1.raw.query("select count(*) n from import_hit").get() as { n: number }).n;
const FORM = `/submit/form?link=${encodeURIComponent("https://acme.example.test/")}`;

describe("N11: opening the submit form reads nothing", () => {
  test("a signed-in person who opens a form address with a link (a reload, or a link someone sent) makes no import call and spends no allowance", async () => {
    const m = await w.signIn();
    dom = await openPage(w, FORM, { cookie: m.cookie });
    await dom.settle();
    expect(dom.errors).toEqual([]);
    expect(dom.fetches.filter((f) => f.url.includes("/api/v1/imports"))).toEqual([]);
    expect(hits()).toBe(0);
    expect(dom.text()).toContain("Read the page"); // the person can ask for it
  });
  test("pressing the button reads the page once and fills the form", async () => {
    const m = await w.signIn();
    dom = await openPage(w, FORM, { cookie: m.cookie });
    const button = [...dom.doc.querySelectorAll("button")].find((b) => b.textContent === "Read the page")!;
    await dom.click(button);
    expect(dom.fetches.filter((f) => f.url.includes("/api/v1/imports"))).toHaveLength(1);
    expect(hits()).toBe(1);
    const values = [...dom.doc.querySelectorAll("input")].map((i) => (i as HTMLInputElement).value);
    expect(values).toContain("Acme Notes");
  });
  test("the link page's own click is the ask: the record is used once, for that link only", () => {
    const store = new Map<string, string>();
    markImportAsked("https://acme.example.test/", { setItem: (k, v) => void store.set(k, v) });
    const read = { getItem: (k: string) => store.get(k) ?? null, removeItem: (k: string) => void store.delete(k) };
    expect(takeImportAsked("https://evil.example.test/", read)).toBe(false);
    expect(takeImportAsked("https://acme.example.test/", read)).toBe(true);
    expect(takeImportAsked("https://acme.example.test/", read)).toBe(false);
  });
  test("the link page's click and the form page, in one browser tab, read the link without a second click", async () => {
    const m = await w.signIn();
    dom = await openPage(w, FORM, { cookie: m.cookie, hydrate: false });
    markImportAsked("https://acme.example.test/", dom.win.sessionStorage as unknown as Storage);
    await dom.hydrate();
    await dom.settle();
    expect(dom.fetches.filter((f) => f.url.includes("/api/v1/imports"))).toHaveLength(1);
  });
});

describe("a claimed listing that never launched (AC-30)", () => {
  test("its form asks for a launch day and the missing price, and does not say it was saved without them", async () => {
    const m = await w.signIn();
    const id = w.deps.newId();
    await w.repos.listings.create({ ...aListing({ id, origin: "seed" }), pricing_model: "quote" }, w.clock.now);
    await w.repos.listings.setMaker(id, m.account.id, w.clock.now);
    dom = await openPage(w, `/submit/form?listing=${id}`, { cookie: m.cookie });
    await dom.settle();
    await dom.click([...dom.doc.querySelectorAll("button")].find((b) => b.textContent?.includes("Submit for launch"))!);
    expect(dom.errors).toEqual([]);
    expect(dom.text()).toContain("Pick a launch day from 2 to 60 days ahead.");
    expect(dom.text()).toContain("Pick how the product is priced.");
    expect(dom.text()).not.toContain("Listing saved");
  });
});

test("a submit with empty fields moves the person to the first field to fix: the message is far above the button", async () => {
  const m = await w.signIn();
  dom = await openPage(w, "/submit/form", { cookie: m.cookie });
  await dom.click([...dom.doc.querySelectorAll("button")].find((b) => b.textContent?.includes("Submit for launch"))!);
  await dom.settle();
  expect(dom.errors).toEqual([]);
  expect(dom.text()).toContain("Some fields need fixing.");
  expect(dom.doc.activeElement?.getAttribute("aria-invalid")).toBe("true");
});
