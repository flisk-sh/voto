import { beforeEach, describe, expect, test } from "bun:test";
import { exchangeLoginToken, providerHref, readLoginToken, withoutLoginToken } from "../../src/app/lib/login-handoff";
import { type DayResultsData, ResultsView, resultsState } from "../../src/app/routes/dayResults";
import { SignInView, safeNext } from "../../src/app/routes/signIn";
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
  const data = { loginBase: "https://login.example.test", returnTo: "https://voto.test/sign-in?next=%2F" };
  test("default: GitHub and Google through the shared Flisk login, and a promise to come back", () => {
    const h = html(<SignInView state="default" data={data} />);
    expect(text(h)).toContain("Continue with GitHub");
    expect(text(h)).toContain("Continue with Google");
    expect(text(h)).toContain("You come back to what you were doing.");
    expect(h).toContain(`href="${providerHref(data, "github").replace(/&/g, "&amp;")}"`);
  });
  test("redirecting: a spinner and a loading button, no provider buttons", () => {
    const t = text(html(<SignInView state="redirecting" data={data} />));
    expect(t).toContain("Taking you to sign in");
    expect(t).not.toContain("Continue with GitHub");
  });
  test("error: a Banner and the buttons again", () => {
    const t = text(html(<SignInView state="error" data={data} />));
    expect(t).toContain("Sign-in did not finish.");
    expect(t).toContain("Continue with Google");
  });
  test("only a path on this site is a place to come back to", () => {
    expect(safeNext("/days/2026-12-08")).toBe("/days/2026-12-08");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});

describe("the login hand-off lives in one adapter (review 22, 46)", () => {
  test("the token is read from `flisk_token` (login.flisk.si puts it in the query), and taken out of the address", () => {
    expect(readLoginToken({ search: "?next=%2F&state=s&flisk_token=q1", hash: "" })).toBe("q1");
    expect(readLoginToken({ search: "?next=%2F", hash: "#flisk_token=abc" })).toBe("abc");
    expect(readLoginToken({ search: "?login_token=old", hash: "" })).toBeNull(); // the old assumed name is not read
    expect(readLoginToken({ search: "", hash: "" })).toBeNull();
    expect(withoutLoginToken(new URL("https://voto.test/sign-in?next=%2Fdays&flisk_token=q1#flisk_token=h1"))).toBe("/sign-in?next=%2Fdays");
  });
  test("the exchange is a POST with the token in the body, and maps the answers", async () => {
    const seen: { url: string; method?: string; body?: unknown }[] = [];
    const answer = (status: number, body: object = {}) => (async (url: string, init?: RequestInit) => {
      seen.push({ url, method: init?.method, body: init?.body });
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    expect(await exchangeLoginToken("t1", answer(200))).toEqual({ kind: "ok" });
    expect(seen[0]).toEqual({ url: "/api/v1/session", method: "POST", body: JSON.stringify({ login_token: "t1" }) });
    expect(await exchangeLoginToken("t1", answer(403, { code: "account.banned" }))).toEqual({ kind: "banned" });
    expect(await exchangeLoginToken("t1", answer(401, { code: "auth.invalid_token" }))).toEqual({ kind: "failed" });
    expect(await exchangeLoginToken("t1", (async () => { throw new Error("offline"); }) as unknown as typeof fetch)).toEqual({ kind: "failed" });
  });
});

describe("the sign-in page offers only the providers the login supports (review 31)", () => {
  const data = { loginBase: "https://login.example.test", returnTo: "https://voto.test/sign-in?next=%2F" };
  test("GitHub only: no Google button", () => {
    const t = text(html(<SignInView state="default" data={{ ...data, providers: ["github"] }} />));
    expect(t).toContain("Continue with GitHub");
    expect(t).not.toContain("Continue with Google");
  });
  test("both", () => {
    const t = text(html(<SignInView state="default" data={{ ...data, providers: ["github", "google"] }} />));
    expect(t).toContain("Continue with Google");
  });
  test("the loader reads the list from the LOGIN_PROVIDERS setting, GitHub only by default", async () => {
    const w2 = createWorld();
    expect((await page(w2, "/sign-in")).text).not.toContain("Continue with Google");
    (w2.deps as any).config = { ...w2.deps.config, loginProviders: ["github", "google"] };
    expect((await page(w2, "/sign-in")).text).toContain("Continue with Google");
  });
});

describe("SCR-04 through the loader", () => {
  let w: World;
  beforeEach(() => {
    w = createWorld();
  });
  test("the page offers both providers and carries the way back", async () => {
    const p = await page(w, "/sign-in?next=%2Fdays%2F2026-12-08");
    expect(p.status).toBe(200);
    expect(p.html).toContain("login.example.test/start?return=");
    const href = p.html.match(/href="(https:\/\/login\.example\.test\/start[^"]*)"/)![1].replace(/&amp;/g, "&");
    expect(new URL(href).searchParams.get("return")).toBe("https://voto.test/sign-in?next=%2Fdays%2F2026-12-08"); // login.flisk.si sends the person back to exactly this address
  });
  test("opening the sign-in address with a token changes nothing: no session, no account (review 46)", async () => {
    const p = await page(w, "/sign-in?next=%2F&flisk_token=good");
    expect(p.status).toBe(200);
    expect(p.headers.get("set-cookie")).toBeNull();
    expect(p.html).not.toContain("flisk_token=good");
  });
  test("someone already signed in is sent straight back", async () => {
    const v = await w.signIn();
    const p = await page(w, "/sign-in?next=%2F", v.cookie);
    expect(p.status).toBe(302);
  });
  test("R11: login CSRF: a token in a link is traded only with the state this browser stored; a link somebody else made carries none", async () => {
    const { startLogin, loginStateMatches, clearLoginState, returnAddress, LOGIN_STATE_COOKIE } = await import("../../src/app/lib/login-handoff");
    const jar = { cookie: "" };
    const state = startLogin(jar, () => "nonce-1");
    expect(state).toBe("nonce-1");
    expect(jar.cookie).toContain(`${LOGIN_STATE_COOKIE}=nonce-1`);
    expect(jar.cookie).toMatch(/Secure/);
    expect(jar.cookie).not.toMatch(/Domain=/i); // a __Host- cookie has none
    expect(returnAddress("https://voto.test", "/", state)).toBe("https://voto.test/sign-in?next=%2F&state=nonce-1");
    const cookies = "a=b; __Host-voto-login=nonce-1";
    expect(loginStateMatches("?next=%2F&state=nonce-1", cookies)).toBe(true);
    expect(loginStateMatches("?next=%2F", cookies)).toBe(false); // the attacker's link: no state
    expect(loginStateMatches("?state=guess", cookies)).toBe(false);
    expect(loginStateMatches("?state=nonce-1", "a=b")).toBe(false); // no cookie: nobody pressed a button here
    expect(loginStateMatches("?state=", "__Host-voto-login=")).toBe(false);
    clearLoginState(jar);
    expect(jar.cookie).toContain("Max-Age=0");
    expect(withoutLoginToken(new URL("https://voto.test/sign-in?next=%2F&state=n&flisk_token=q#flisk_token=h"))).toBe("/sign-in?next=%2F");
  });
});
