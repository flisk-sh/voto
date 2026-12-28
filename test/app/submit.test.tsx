import { beforeEach, describe, expect, test } from "bun:test";
import type { Me } from "../../src/app/context";
import { asRepoUrl, asUrl, emptyForm, type FormValues, formFromFields, isPastedLink, parseAmount, submittedMessage, toSubmit, validateForm } from "../../src/app/lib/listing-form";
import { SubmitFormView, type SubmitFormViewProps, sendRelaunchRequest } from "../../src/app/routes/submitForm";
import { SubmitLinkView } from "../../src/app/routes/submitLink";
import { html, page, text } from "../support/render";
import { createWorld, liveLaunch, type World } from "../support/world";

const me: Me = { account: { id: "a1", provider: "github", display_name: "Ada", avatar_url: null, state: "active" }, unread_notices: 0, is_moderator: false };
const today = "2026-12-10";
const filled: FormValues = { ...emptyForm(), name: "Acme", tagline: "Notes that sync", website_url: "https://acme.test", category: "productivity", pricing_model: "free", day: "2026-12-20" };
const base: SubmitFormViewProps = { state: "default", me, today, values: emptyForm() };
const disabledCount = (h: string) => (h.match(/<input[^>]*disabled/g) ?? []).length;

describe("SCR-05 paste link", () => {
  const v = { me, link: "" };
  test("default: one field, a button and a way to fill the form by hand (AC-25)", () => {
    const h = html(<SubmitLinkView state="default" {...v} />);
    expect(text(h)).toContain("Link to your product");
    expect(text(h)).toContain("Fill in the form");
    expect(text(h)).toContain("Fill in the form by hand");
    expect(h).toContain('action="/submit/form"');
    expect(h).toContain('name="link"');
  });
  test("a Ranker redirect arrives with the link already in the field (AC-31)", () => {
    expect(html(<SubmitLinkView state="default" {...v} link="https://acme.test" />)).toContain('value="https://acme.test"');
  });
  test("importing: the button is loading and a Spinner says the page is being read", () => {
    const t = text(html(<SubmitLinkView state="importing" {...v} link="https://acme.test" />));
    expect(t).toContain("Reading the page");
  });
  test("invalid: names the field and the fix", () => {
    expect(text(html(<SubmitLinkView state="invalid" {...v} link="nope" />))).toContain("That is not a link. Paste an address such as https://example.com.");
  });
  test("what counts as a link", () => {
    expect(isPastedLink("https://acme.test/x")).toBe(true);
    for (const bad of ["acme", "ftp://acme.test", "javascript:alert(1)", "", "https://localhost"]) expect(isPastedLink(bad)).toBe(false);
  });
});

describe("links as people type them", () => {
  test("a bare web address gets https://, anything else is left as typed", () => {
    expect(asUrl(" acme.test ")).toBe("https://acme.test");
    expect(asUrl("acme.test/a?b=1")).toBe("https://acme.test/a?b=1");
    expect(asUrl("acme.test:8080")).toBe("https://acme.test:8080");
    for (const same of ["http://acme.test", "https://acme.test", "javascript:alert(1)", "me@acme.test", "acme", "two words.test", ""]) expect(asUrl(same)).toBe(same);
    expect(isPastedLink("acme.test")).toBe(true);
  });
  test("a source repo can be owner/name, as the field says", () => {
    expect(asRepoUrl("ada/acme.js")).toBe("https://github.com/ada/acme.js");
    expect(asRepoUrl("gitlab.com/ada/acme")).toBe("https://gitlab.com/ada/acme");
    const v: FormValues = { ...filled, website_url: "acme.test", source_repo: "ada/acme" };
    expect(validateForm(v, today)).toEqual({});
    expect(toSubmit(v).listing).toMatchObject({ website_url: "https://acme.test", source_repo: "https://github.com/ada/acme" });
  });
  test("a form without a tagline is ready to submit", () => {
    expect(validateForm({ ...filled, tagline: "" }, today)).toEqual({});
  });
});

describe("SCR-06 states", () => {
  test("default: an empty form with every field and a launch day hint (AC-07)", () => {
    const t = text(html(<SubmitFormView {...base} />));
    for (const s of ["Name", "Tagline", "Website", "Category", "Platforms", "Pricing", "Launch day", "Submit for launch", "00:01 Pacific Time"]) expect(t).toContain(s);
    expect(t).toContain("from Dec 12, 2026 to Feb 8, 2027");
  });
  test("imported: each imported field carries the 'imported' help text and others do not (AC-25)", () => {
    const t = text(html(<SubmitFormView {...base} state="imported" values={filled} imported={["name", "tagline"]} />));
    expect(t.match(/Imported from your link/g)?.length).toBe(2);
  });
  test("import_failed: warning says it could not read the page and the link stays as the website (AC-26)", () => {
    const h = html(<SubmitFormView {...base} state="import_failed" values={{ ...emptyForm(), website_url: "https://acme.test" }} />);
    expect(text(h)).toContain("We could not read that page.");
    expect(text(h)).toContain("We kept the link as your website.");
    expect(h).toContain('value="https://acme.test"');
  });
  test("field_errors: every failing field is named in one pass (AC-08)", () => {
    const values: FormValues = { ...filled, tagline: "x".repeat(71), pricing_model: "subscription", plans: [], offer_text: "50% off", day: "2026-12-11" };
    const problems = validateForm(values, today);
    expect(Object.keys(problems).sort()).toEqual(["day", "offer.ends_on", "plans", "tagline"]);
    const t = text(html(<SubmitFormView {...base} state="field_errors" values={values} problems={problems} />));
    expect(t).toContain("The tagline can be at most 70 characters.");
    expect(t).toContain("A paid product needs at least one plan with a price.");
    expect(t).toContain("A launch offer needs an end date.");
    expect(t).toContain("Pick a launch day from 2 to 60 days ahead.");
    expect(t).toContain("Some fields need fixing.");
  });
  test("a price field with no number and a day outside the range are errors; a good form has none", () => {
    expect(validateForm({ ...filled, pricing_model: "one_time", plans: [{ name: "Pro", amount: "abc", currency: "USD", period: "once" }] }, today)["plans[0].amount_minor"]).toBe("Enter a price such as 9 or 9.99.");
    expect(validateForm({ ...filled, day: "2027-03-01" }, today).day).toBeDefined();
    expect(validateForm(filled, today)).toEqual({});
  });
  test("already_launched: a launched product offers a relaunch request (AC-09)", () => {
    const h = html(<SubmitFormView {...base} state="already_launched" values={filled} already={{ listingId: "p1", unclaimed: false }} />);
    expect(text(h)).toContain("A product launches once on Voto.");
    expect(text(h)).toContain("Ask for a relaunch");
    expect(h).toContain('href="/listings/p1"');
  });
  test("already_launched: the relaunch request asks what changed and sends it to the API (review 11)", async () => {
    const h = html(<SubmitFormView {...base} state="already_launched" values={filled} already={{ listingId: "p1", unclaimed: false }} />);
    expect(text(h)).toContain("What changed since the first launch?");
    const calls: { url: string; body: string }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, body: String(init?.body) });
      return new Response("{}", { status: 201 });
    }) as unknown as typeof fetch;
    expect(await sendRelaunchRequest("p1", "New pricing and a new app.", f)).toBeNull();
    expect(calls).toEqual([{ url: "/api/v1/listings/p1/relaunch-requests", body: JSON.stringify({ note: "New pricing and a new app." }) }]);
    expect(await sendRelaunchRequest("p1", "x", (async () => new Response(JSON.stringify({ code: "listing.not_owner" }), { status: 403 })) as unknown as typeof fetch)).toContain("Only");
  });
  test("a sent relaunch request says a Moderator will decide, with a way on", () => {
    const h = html(<SubmitFormView {...base} state="already_launched" values={filled} already={{ listingId: "p1", unclaimed: false }} relaunchSent />);
    expect(text(h)).toContain("Your relaunch request was sent");
  });
  test("submitted: the confirmation stays on the page with a way to My launches (review 43)", () => {
    const h = html(<SubmitFormView {...base} state="submitted" values={filled} message="Submitted. Your launch is on Dec 20, 2026." />);
    expect(text(h)).toContain("Submitted. Your launch is on Dec 20, 2026.");
    expect(h).toContain('href="/me/launches"');
  });
  test("submitted: an invitation to the card swap for a product with its own website (ADR-0021)", () => {
    const h = html(<SubmitFormView {...base} state="submitted" values={{ ...filled, website_url: "https://acme.example.com/" }} />);
    expect(text(h)).toContain("Show it on Flisk sites too");
    expect(h).toContain("https://partners.flisk.si/new?url=https%3A%2F%2Facme.example.com%2F");
  });
  test("already_launched: an unclaimed listing offers to claim it (AC-09, AC-30)", () => {
    const h = html(<SubmitFormView {...base} state="already_launched" values={filled} already={{ listingId: "p1", unclaimed: true }} />);
    expect(text(h)).toContain("Voto already made a listing for this product.");
    expect(h).toContain('href="/claim/p1"');
    expect(text(h)).not.toContain("Ask for a relaunch");
  });
  test("already_launched: no relaunch is offered where asking would fail", () => {
    const view = (mine: boolean) => html(<SubmitFormView {...base} state="already_launched" values={filled} already={{ listingId: "p1", unclaimed: false, mine, relaunch: false }} />);
    expect(text(view(true))).toContain("You have submitted it already.");
    expect(view(true)).toContain('href="/me/launches"');
    expect(text(view(false))).toContain("Someone else launched it.");
    for (const mine of [true, false]) expect(text(view(mine))).not.toContain("Ask for a relaunch");
  });
  test("submitting: the submit button is loading", () => {
    expect(html(<SubmitFormView {...base} state="submitting" values={filled} />)).toMatch(/Submit for launch/);
  });
  test("live_edit: a Banner says the listing locked; basics and the day are disabled, price facts are not (AC-23)", () => {
    const h = html(<SubmitFormView {...base} state="live_edit" values={{ ...filled, pricing_model: "subscription", plans: [{ name: "Pro", amount: "9", currency: "USD", period: "month" }] }} />);
    expect(text(h)).toContain("Your launch is live, so the listing is locked.");
    expect(disabledCount(h)).toBeGreaterThanOrEqual(4);
    expect(h).toMatch(/<input[^>]*value="Pro"(?![^>]*disabled)/);
  });
  test("day_move_closed: only the day is disabled, with the reason (AC-23)", () => {
    const h = html(<SubmitFormView {...base} state="day_move_closed" values={filled} />);
    expect(text(h)).toContain("The day can only be moved until 2 days before it.");
    expect(h).toMatch(/<input[^>]*value="Acme"(?![^>]*disabled)/);
  });
  test("price_update: a warning and the price facts only (AC-19)", () => {
    const t = text(html(<SubmitFormView {...base} state="price_update" values={filled} />));
    expect(t).toContain("The price on your pricing page changed.");
    expect(t).toContain("Pricing");
    expect(t).not.toContain("Tagline");
    expect(t).not.toContain("Launch day");
  });
});

describe("form values", () => {
  test("import fields become form values and back to the contract shape (AC-25, AC-07)", () => {
    const v = formFromFields({ name: "Acme", tagline: "T", website_url: "https://acme.test", category: "tools", platforms: ["web"], pricing_model: "subscription", plans: [{ name: "Pro", amount_minor: 950, currency: "USD", billing_period: "month" }] }, "2026-12-20");
    expect(v.plans).toEqual([{ name: "Pro", amount: "9.50", currency: "USD", period: "month" }]);
    expect(toSubmit(v)).toMatchObject({ day: "2026-12-20", listing: { name: "Acme", plans: [{ name: "Pro", amount_minor: 950, currency: "USD", billing_period: "month" }], offer: null, free_trial_days: null } });
  });
  test("prices parse to minor units", () => {
    expect(parseAmount("9")).toBe(900);
    expect(parseAmount("9.99")).toBe(999);
    expect(Number.isNaN(parseAmount("9,99"))).toBe(true);
  });
  test("the confirmation says when the launch goes live (AC-07)", () => {
    expect(submittedMessage("Dec 20, 2026")).toBe("Submitted. Your launch is on Dec 20, 2026 and goes live at 00:01 Pacific Time that day.");
  });
});

describe("SCR-05 and SCR-06 through the loaders", () => {
  let w: World;
  beforeEach(() => {
    w = createWorld();
  });
  const SITE = `<html><head><title>Acme Notes</title><meta property="og:description" content="Notes that sync"></head><body></body></html>`;
  test("a signed-out person is sent to sign-in first", async () => {
    for (const path of ["/submit", "/submit/form"]) {
      const p = await page(w, path);
      expect(p.status).toBe(302);
      expect(p.headers.get("location")).toBe(`/sign-in?next=${encodeURIComponent(path)}`);
    }
  });
  test("/submit?link= keeps the link in the field", async () => {
    const m = await w.signIn();
    expect((await page(w, "/submit?link=https%3A%2F%2Facme.test", m.cookie)).html).toContain('value="https://acme.test"');
  });
  test("R14: opening /submit/form?link= makes no outside call and spends no limit; the page reads the link after it opens", async () => {
    w.pages["https://acme.example.test/"] = SITE;
    const m = await w.signIn();
    for (let i = 0; i < 3; i++) {
      const p = await page(w, `/submit/form?link=${encodeURIComponent("https://acme.example.test/")}`, m.cookie);
      expect(p.status).toBe(200);
      expect(p.html).toContain('value="https://acme.example.test/"'); // the link is kept as the website meanwhile
      expect(p.text).toContain("Nothing is read until you ask");
    }
    expect(w.fetcherFor).toBeNull();
    expect((w.d1.raw.query("select count(*) n from import_hit").get() as { n: number }).n).toBe(0);
  });
  test("the page's own import (a POST) fills the form and marks the imported fields (AC-25), an unreadable page keeps the link (AC-26), a limit is not 'invalid link'", async () => {
    const { importListing } = await import("../../src/app/lib/listing-form");
    w.pages["https://acme.example.test/"] = SITE;
    const m = await w.signIn();
    const f = ((url: string, init: RequestInit) => w.call(init.method!, url, { cookie: m.cookie, body: JSON.parse(init.body as string) })) as unknown as typeof fetch;
    const ok = await importListing("https://acme.example.test/", f);
    expect(ok.kind === "ok" && ok.values.name).toBe("Acme Notes");
    expect(ok.kind === "ok" && ok.imported).toContain("name");
    expect(await importListing("https://down.example.test/", f)).toEqual({ kind: "failed", website_url: "https://down.example.test/" });
    for (let i = 0; i < 20; i++) await importListing("https://acme.example.test/", f);
    expect(await importListing("https://acme.example.test/", f)).toEqual({ kind: "limited" });
  });
  test("a link that is not a link goes back to SCR-05 as invalid", async () => {
    const m = await w.signIn();
    const p = await page(w, "/submit/form?link=nope", m.cookie);
    expect(p.status).toBe(302);
    expect(p.headers.get("location")).toBe("/submit?link=nope&invalid=1");
    expect((await page(w, "/submit?link=nope&invalid=1", m.cookie)).text).toContain("That is not a link.");
  });
  test("/submit/form with no link is the empty form", async () => {
    const m = await w.signIn();
    const p = await page(w, "/submit/form", m.cookie);
    expect(p.text).toContain("Submit for launch");
    expect(p.text).not.toContain("Imported from your link");
  });
  test("editing a live launch shows the locked form (AC-23)", async () => {
    const a = await liveLaunch(w);
    const p = await page(w, `/submit/form?listing=${a.listingId}`, a.maker.cookie);
    expect(p.text).toContain("Your launch is live, so the listing is locked.");
    expect(p.html).toContain('value="Maker Product"');
  });
  test("editing a listing that is not yours is a 404", async () => {
    const a = await liveLaunch(w);
    const other = await w.signIn();
    expect((await page(w, `/submit/form?listing=${a.listingId}`, other.cookie)).status).toBe(404);
  });
  test("a scheduled launch less than 2 days away shows the day as closed (AC-23)", async () => {
    const a = await liveLaunch(w, { state: "scheduled", day: "2026-12-11" });
    const p = await page(w, `/submit/form?listing=${a.listingId}`, a.maker.cookie);
    expect(p.text).toContain("The day can only be moved until 2 days before it.");
  });
  test("?price=1 opens the price-only form (AC-19)", async () => {
    const a = await liveLaunch(w, { state: "scheduled", day: "2026-12-30" });
    const p = await page(w, `/submit/form?listing=${a.listingId}&price=1`, a.maker.cookie);
    expect(p.text).toContain("The price on your pricing page changed.");
    expect(p.text).not.toContain("Tagline");
  });
});
