import { beforeEach, describe, expect, test } from "bun:test";
import { type DayResultsData, ResultsView, resultsState } from "../../src/app/routes/dayResults";
import { SignInView, safeNext, startHref } from "../../src/app/routes/signIn";
import { html, page, text } from "../support/render";
import { castAndReveal, createWorld, liveLaunch, signInModerator, type World } from "../support/world";

const card = (n: number) => ({ launch_id: `l${n}`, listing_id: `p${n}`, name: `Product ${n}`, tagline: `Tagline ${n}`, category: "tools", kind: "software", platforms: ["web"], pricing_model: "free", price_summary: "Free", logo_url: null });
const results = (o: Partial<DayResultsData> = {}): DayResultsData => ({
  day: "2026-12-08", state: "revealed", revealed_at: "2026-12-09T08:00:00.000Z", corrected_at: null, correction_note: null, final_at: null, has_next: false,
  items: [1, 2, 3].map((n) => ({ rank: n, score: 40 - n, launch: card(n), awards: [] })), ...o,
});

describe("SCR-02 results states (AC-12, AC-22, AC-28)", () => {
  test("default: ranks and whole-number scores in order, the may-be-corrected note, previous day and today", () => {
    const t = text(html(<ResultsView me={null} results={results()} />));
    expect(t.indexOf("Product 1")).toBeLessThan(t.indexOf("Product 2"));
    expect(t).toContain("Score 39");
    expect(t).toContain("These results may still be corrected.");
    expect(t).toContain("Previous day");
    expect(html(<ResultsView me={null} results={results()} />)).toContain('href="/days/2026-12-07"');
    expect(t).not.toMatch(/votes? (received|counted)|not counted/i); // AC-12: no raw vote count, no not-counted count
  });
  test("corrected: a warning with the correction date and note replaces the open-window note", () => {
    const r = results({ corrected_at: "2026-12-10T10:00:00.000Z", correction_note: "One account was a bot." });
    expect(resultsState(r)).toBe("corrected");
    const t = text(html(<ResultsView me={null} results={r} />));
    expect(t).toContain("These results were corrected on Dec 10, 2:00 AM PT.");
    expect(t).toContain("One account was a bot.");
    expect(t).not.toContain("may still be corrected");
  });
  test("final: award badges show with the place", () => {
    const r = results({ state: "final", final_at: "2026-12-12T08:00:00.000Z" });
    r.items[0].awards = [{ period_kind: "day", period_key: "2026-12-08", place: 1, issued_at: "2026-12-12T08:00:00.000Z" }];
    const t = text(html(<ResultsView me={null} results={r} />));
    expect(resultsState(r)).toBe("final");
    expect(t).toContain("day award 1");
    expect(t).not.toContain("may still be corrected");
  });
  test("loading and empty", () => {
    expect(html(<ResultsView me={null} results={null} />)).toContain('aria-busy="true"');
    const empty = results({ items: [] });
    expect(resultsState(empty)).toBe("empty");
    expect(text(html(<ResultsView me={null} results={empty} />))).toContain("No launches on this day");
  });
});

describe("SCR-02 through the loader", () => {
  let w: World;
  beforeEach(() => {
    w = createWorld();
  });
  test("a revealed day renders ranks and scores; a sealed day redirects to the board; an unknown day is 404", async () => {
    const a = await liveLaunch(w);
    expect((await page(w, `/days/${a.day}`)).status).toBe(302);
    expect((await page(w, `/days/${a.day}`)).headers.get("location")).toBe("/");
    await castAndReveal(w, a.launchId, a.day, 2);
    const p = await page(w, `/days/${a.day}`);
    expect(p.status).toBe(200);
    expect(p.text).toContain("Maker Product");
    expect(p.text).toContain("Score 2");
    expect((await page(w, "/days/2020-01-01")).status).toBe(404);
  });
  test("a corrected day shows the correction", async () => {
    const a = await liveLaunch(w);
    const voters = await castAndReveal(w, a.launchId, a.day, 2);
    const mod = await signInModerator(w);
    await w.call("POST", `/api/v1/mod/days/${a.day}/corrections`, { cookie: mod.cookie, body: { zeroed: [{ launch_id: a.launchId, voter_ids: [voters[0].account.id] }], correction_note: "A bot." } });
    expect((await page(w, `/days/${a.day}`)).text).toContain("were corrected on");
  });
});

describe("SCR-04 sign-in (AC-06)", () => {
  test("default: GitHub through the shared Flisk login, and a promise to come back", () => {
    const h = html(<SignInView state="default" data={{ next: "/days/2026-12-08" }} />);
    expect(text(h)).toContain("Continue with GitHub");
    expect(text(h)).not.toContain("Continue with Google"); // login.flisk.si offers GitHub only
    expect(text(h)).toContain("You come back to what you were doing.");
    expect(h).toContain(`href="/auth/start?next=%2Fdays%2F2026-12-08"`);
  });
  test("error: a Banner and the button again", () => {
    const t = text(html(<SignInView state="error" data={{}} />));
    expect(t).toContain("Sign-in did not finish.");
    expect(t).toContain("Continue with GitHub");
  });
  test("only a path on this site is a place to come back to", () => {
    expect(safeNext("/days/2026-12-08")).toBe("/days/2026-12-08");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext(null)).toBe("/");
    expect(startHref("//evil.example")).toBe("/auth/start?next=%2F");
    expect(startHref(undefined)).toBe("/auth/start?next=%2F");
  });
});

describe("SCR-04 through the loader", () => {
  let w: World;
  beforeEach(() => {
    w = createWorld();
  });
  test("the page offers GitHub and carries the way back", async () => {
    const p = await page(w, "/sign-in?next=%2Fdays%2F2026-12-08");
    expect(p.status).toBe(200);
    expect(p.html).toContain('href="/auth/start?next=%2Fdays%2F2026-12-08"'); // /auth/start sends the person to login.flisk.si and back to the same page
    expect(p.text).not.toContain("Continue with Google");
  });
  test("opening the sign-in address with a token changes nothing: no session, no account (review 46)", async () => {
    const p = await page(w, "/sign-in?next=%2F&flisk_token=good");
    expect(p.status).toBe(200);
    expect(p.headers.get("set-cookie")).toBeNull();
    expect(p.html).not.toContain("flisk_token=good");
  });
  test("a sign-in that did not finish comes back with the banner", async () => {
    expect((await page(w, "/sign-in?error=1")).text).toContain("Sign-in did not finish.");
    expect((await page(w, "/sign-in")).text).not.toContain("Sign-in did not finish.");
  });
  test("someone already signed in is sent straight back", async () => {
    const v = await w.signIn();
    const p = await page(w, "/sign-in?next=%2F", v.cookie);
    expect(p.status).toBe(302);
  });
});
