// The whole way in, through the Worker: /auth/start, login.flisk.si (a test key stands in), /auth/done (flisk-sh/connectors ADR 0142).
import { beforeEach, describe, expect, test } from "bun:test";
import worker from "../../src/worker";
import { LOGIN_PUBLIC_KEY, loginToken } from "../support/login-key";
import { createWorld, type World } from "../support/world";

const ORIGIN = "https://voto.test";
let w: World;
let env: Record<string, unknown>;
beforeEach(() => {
  w = createWorld();
  env = { DB: w.d1, DAY_VOTES: {}, SESSION_SECRET: "test-session-secret", LOGIN_PUBLIC_KEY, PUBLIC_ORIGIN: ORIGIN, LOGIN_ORIGIN: "https://login.example.test" };
});

const cookiesOf = (res: Response) => res.headers.getSetCookie();
const named = (res: Response, name: string) => cookiesOf(res).find((c) => c.startsWith(`${name}=`));

/** Presses the button on /sign-in?next=… and returns where login.flisk.si would send the person back to, and the state cookie. */
async function start(next = "/") {
  const res = await worker.fetch(new Request(`${ORIGIN}/auth/start?next=${encodeURIComponent(next)}`), env);
  const to = new URL(res.headers.get("location")!);
  return { res, to, back: new URL(to.searchParams.get("return")!), state: named(res, "__Host-flisk_voto_state")!.split(";")[0]! };
}
const done = (back: URL, token: string | null, cookie: string | null, e = env) => {
  const url = new URL(back);
  if (token) url.searchParams.set("flisk_token", token);
  return worker.fetch(new Request(url, { headers: cookie ? { cookie } : {} }), e);
};

describe("sign-in through login.flisk.si", () => {
  test("the button sends the person to login with a return address on this site and a state cookie only this browser has", async () => {
    const { res, to, back, state } = await start("/?vote=abc");
    expect(res.status).toBe(302);
    expect(to.origin + to.pathname).toBe("https://login.example.test/start");
    expect(back.origin + back.pathname).toBe(`${ORIGIN}/auth/done`);
    expect(state.startsWith("__Host-flisk_voto_state=")).toBe(true);
    const set = named(res, "__Host-flisk_voto_state")!;
    expect(set).toMatch(/HttpOnly/); expect(set).toMatch(/Secure/); expect(set).toMatch(/Max-Age=600/); expect(set).not.toMatch(/Domain=/i);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  test("a good token signs the person in, makes the account, and goes back to the page where they were voting", async () => {
    const { back, state } = await start("/?vote=abc");
    const res = await done(back, await loginToken({ login: "ada", id: 1234 }), state);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/?vote=abc");
    const set = named(res, "__Host-flisk_voto")!;
    expect(set).toMatch(/HttpOnly/); expect(set).toMatch(/Secure/); expect(set).toMatch(/SameSite=Lax/); expect(set).toMatch(/Path=\//); expect(set).not.toMatch(/Domain=/i);
    expect(named(res, "__Host-flisk_voto_state")).toMatch(/Max-Age=0/); // the state is used once
    const account = (await w.repos.accounts.getByProvider("github", "1234"))!;
    expect(account).toMatchObject({ display_name: "ada", avatar_url: "https://avatars.githubusercontent.com/u/1234?v=4", state: "active" });
    const me = await worker.fetch(new Request(`${ORIGIN}/api/v1/me`, { headers: { cookie: set.split(";")[0]! } }), env);
    expect(((await me.json()) as any).account.id).toBe(account.id);
  });
  test("GitHub's creation date for the account counts for trust when the token has it; without it the age is 0", async () => {
    const created = Date.parse("2019-03-04T05:06:07Z");
    let s = await start();
    await done(s.back, await loginToken({ id: 11, created_at: "2019-03-04T05:06:07Z" }), s.state);
    expect((await w.repos.accounts.getByProvider("github", "11"))!.provider_created_at).toBe(created);
    s = await start();
    const before = Date.now();
    await done(s.back, await loginToken({ id: 12 }), s.state);
    expect((await w.repos.accounts.getByProvider("github", "12"))!.provider_created_at).toBeGreaterThanOrEqual(before);
    // a second sign-in does not move the date forward, with a later date or with none
    s = await start();
    await done(s.back, await loginToken({ id: 11, created_at: "2024-01-01T00:00:00Z" }), s.state);
    s = await start();
    await done(s.back, await loginToken({ id: 11 }), s.state);
    expect((await w.repos.accounts.getByProvider("github", "11"))!.provider_created_at).toBe(created);
  });
  test("an account made before login sent GitHub's date gets the real one at the next sign-in", async () => {
    let s = await start();
    await done(s.back, await loginToken({ id: 13 }), s.state);
    const first = (await w.repos.accounts.getByProvider("github", "13"))!;
    s = await start();
    await done(s.back, await loginToken({ id: 13, created_at: "2019-03-04T05:06:07Z" }), s.state);
    const again = (await w.repos.accounts.getByProvider("github", "13"))!;
    expect(again.id).toBe(first.id);
    expect(again.provider_created_at).toBe(Date.parse("2019-03-04T05:06:07Z"));
    s = await start();
    await done(s.back, await loginToken({ id: 13 }), s.state);
    expect((await w.repos.accounts.getByProvider("github", "13"))!.provider_created_at).toBe(again.provider_created_at);
  });
  test("R11, login CSRF: a link with somebody else's token and no state from this browser signs nobody in", async () => {
    const { back } = await start();
    const token = await loginToken();
    for (const cookie of [null, "__Host-flisk_voto_state=other.%2F", "__Host-flisk_voto_state="]) {
      const res = await done(back, token, cookie);
      expect(res.status, String(cookie)).toBe(302);
      expect(res.headers.get("location")).toBe("/sign-in?error=1");
      expect(named(res, "__Host-flisk_voto")).toBeUndefined();
    }
    expect(await w.repos.accounts.getByProvider("github", "1234")).toBeNull();
  });
  test("a token that is expired, made for another site, signed by another key, or missing makes no session and comes back to the page", async () => {
    const s = await start("/submit");
    const now = Date.now();
    for (const token of [await loginToken({}, ORIGIN, now - 3_600_000), await loginToken({}, "https://grow.flisk.si"), "garbage", null]) {
      const res = await done(s.back, token, s.state);
      expect(res.headers.get("location")).toBe("/sign-in?error=1&next=%2Fsubmit");
      expect(named(res, "__Host-flisk_voto")).toBeUndefined();
    }
    const other = await done(s.back, await loginToken(), s.state, { ...env, LOGIN_PUBLIC_KEY: "AAAA" });
    expect(other.headers.get("location")).toBe("/sign-in?error=1&next=%2Fsubmit");
    expect(await w.repos.accounts.getByProvider("github", "1234")).toBeNull();
  });
  test("only a path on this site is a place to come back to", async () => {
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil.example", "/%09/evil.example"]) {
      const { back, state } = await start(bad);
      expect((await done(back, await loginToken(), state)).headers.get("location"), bad).toBe("/");
    }
  });
  test("a banned account still gets a session, and lands on its notice to read and appeal", async () => {
    const { account } = await w.signIn({ provider_user_id: "777" });
    await w.repos.accounts.setState(account.id, "banned", w.clock.now);
    const { back, state } = await start("/");
    const res = await done(back, await loginToken({ login: "bee", id: 777 }), state);
    expect(res.headers.get("location")).toBe("/me/notice");
    const set = named(res, "__Host-flisk_voto")!;
    const me = await worker.fetch(new Request(`${ORIGIN}/api/v1/me`, { headers: { cookie: set.split(";")[0]! } }), env);
    expect(me.status).toBe(200);
    expect(((await me.json()) as any).account.state).toBe("banned");
  });
  test("the old cookie is no session: people sign in once more", async () => {
    await w.signIn({ provider_user_id: "1234" });
    const res = await worker.fetch(new Request(`${ORIGIN}/api/v1/me`, { headers: { cookie: "__Host-voto_session=abc.def" } }), env);
    expect(res.status).toBe(401);
  });
});
