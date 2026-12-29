// Two accounts in one browser: a page that was opened as one of them shows and changes nothing after a switch (src/api/auth.ts).
import { beforeEach, describe, expect, test } from "bun:test";
import { nameAccount } from "../../src/client/account";
import worker from "../../src/worker";
import { LOGIN_PUBLIC_KEY, loginToken } from "../support/login-key";
import { createWorld } from "../support/world";

const ORIGIN = "https://voto.test";
let env: Record<string, unknown>;
beforeEach(() => {
  env = { DB: createWorld().d1, DAY_VOTES: {}, SESSION_SECRET: "test-session-secret", LOGIN_PUBLIC_KEY, PUBLIC_ORIGIN: ORIGIN, LOGIN_ORIGIN: "https://login.example.test" };
});
const pick = (res: Response, name: string) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))!.split(";")[0]!;
async function signIn(login: string, id: number) {
  const start = await worker.fetch(new Request(`${ORIGIN}/auth/start?switch=1`), env);
  const to = new URL(start.headers.get("location")!);
  expect(to.searchParams.get("prompt")).toBe("select_account");
  const back = new URL(to.searchParams.get("return")!);
  back.searchParams.set("flisk_token", await loginToken({ login, id }));
  const cookie = pick(await worker.fetch(new Request(back, { headers: { cookie: pick(start, "__Host-flisk_voto_state") } }), env), "__Host-flisk_voto");
  const me = (await (await send("GET", "/api/v1/me", cookie)).json()) as { account: { id: string } };
  return { cookie, id: me.account.id };
}
const send = (method: string, path: string, cookie: string, shown?: string) =>
  worker.fetch(new Request(ORIGIN + path, { method, headers: { cookie, origin: ORIGIN, ...(shown ? { "x-flisk-account": shown } : {}) } }), env);

describe("a tab from before a switch", () => {
  test("reads nothing and signs nobody out, and says why", async () => {
    const ada = await signIn("ada", 1);
    const ben = await signIn("ben", 2);
    const res = await send("GET", "/api/v1/me/launches", ben.cookie, ada.id);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "account.switched" });
    const out = await send("DELETE", "/api/v1/session", ben.cookie, ada.id);
    expect(out.status).toBe(409);
    expect(out.headers.getSetCookie()).toEqual([]);
  });
  test("the shared bar's Log out leaves the other account signed in, and still signs its own out", async () => {
    const ada = await signIn("ada", 1);
    const ben = await signIn("ben", 2);
    const old = await send("POST", `/auth/signout?as=${ada.id}`, ben.cookie);
    expect([old.status, old.headers.get("location"), old.headers.getSetCookie()]).toEqual([303, "/", []]);
    for (const path of [`/auth/signout?as=${ben.id}`, "/auth/signout", "/sign-out"]) expect((await send("POST", path, ben.cookie)).headers.get("set-cookie")).toContain("Max-Age=0");
  });
  test("its own page, and a page from before this check, go on", async () => {
    const ben = await signIn("ben", 2);
    expect((await send("GET", "/api/v1/me/launches", ben.cookie, ben.id)).status).toBe(200);
    expect((await send("GET", "/api/v1/me/launches", ben.cookie)).status).toBe(200);
  });
});

describe("the page names its account", () => {
  const calls: { url: unknown; header: string | null }[] = [];
  const open = (account: string | null) => {
    calls.length = 0;
    const win = { fetch: (async (url: unknown, init?: RequestInit) => { calls.push({ url, header: new Headers(init?.headers).get("x-flisk-account") }); return new Response(); }) as typeof fetch };
    nameAccount(win, { querySelector: () => (account ? { getAttribute: () => account } : null) } as unknown as Document);
    return win;
  };
  test("in calls to Voto's own API only", async () => {
    const win = open("acc-1");
    await win.fetch("/api/v1/me", { headers: { "content-type": "application/json" } });
    await win.fetch("https://elsewhere.example/api/x");
    expect(calls).toEqual([{ url: "/api/v1/me", header: "acc-1" }, { url: "https://elsewhere.example/api/x", header: null }]);
  });
  test("and nothing when nobody is signed in", async () => {
    await open(null).fetch("/api/v1/me");
    expect(calls[0]!.header).toBeNull();
  });
});
