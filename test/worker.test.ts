// The Worker entry points (review lap 2, R1): every fetch and every scheduled run is its own invocation with its own 50
// subrequests, so one request can never spend another's budget, however many ran before it in the same isolate.
import { afterEach, describe, expect, test } from "bun:test";
import { createRepos } from "../src/adapters/d1/repos";
import { auth } from "../src/adapters/login/session";
import worker from "../src/worker";
import { testD1 } from "./support/d1";
import { fakeIdentity } from "./support/fakes";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

async function env() {
  const d1 = testD1();
  const e = { DB: d1, DAY_VOTES: {}, SESSION_SECRET: "s", LOGIN_PUBLIC_KEY: "k", PUBLIC_ORIGIN: "https://voto.test" };
  const acct = await createRepos(d1).accounts.upsertFromLogin(fakeIdentity(), Date.now());
  const cookie = (await auth.cookie({ PUBLIC_ORIGIN: "https://voto.test", SESSION_SECRET: "s" }, { login: "ada", id: Number(acct.provider_user_id) })).split(";")[0];
  return { e, cookie };
}
const req = (path: string, cookie: string, init: RequestInit = {}) =>
  new Request(`https://voto.test${path}`, { ...init, headers: { cookie, origin: "https://voto.test", "content-type": "application/json", ...(init.headers ?? {}) } });

describe("one subrequest meter per invocation (R1)", () => {
  test("an import still reads the outside page after many earlier requests on the same environment", async () => {
    const { e, cookie } = await env();
    let outside = 0;
    globalThis.fetch = (async () => { outside++; return new Response("<title>Acme</title>", { headers: { "content-type": "text/html" } }); }) as any;
    for (let i = 0; i < 60; i++) expect((await worker.fetch(req("/api/v1/me", cookie), e)).status).toBe(200);
    const res = await worker.fetch(req("/api/v1/imports", cookie, { method: "POST", body: JSON.stringify({ url: "https://acme.example.test/" }) }), e);
    expect(res.status).toBe(200);
    expect(outside).toBeGreaterThan(0);
  });
  test("a scheduled run is not starved by the requests before it, and does not reset the meter of a running request", async () => {
    const { e, cookie } = await env();
    for (let i = 0; i < 60; i++) await worker.fetch(req("/api/v1/me", cookie), e);
    const logged: string[] = [];
    const realError = console.error;
    console.error = (...a: unknown[]) => { logged.push(a.map(String).join(" ")); };
    try {
      await expect(worker.scheduled({}, e)).resolves.toBeUndefined();
    } finally {
      console.error = realError;
    }
    // review lap 3, N6: resolving is not enough; no job may have run out of its quota, and the work ran (housekeeping reached its owner alert)
    expect(logged.filter((l) => /subrequest|quota|budget/i.test(l))).toEqual([]);
    expect(logged.some((l) => l.includes("OWNER_EMAIL"))).toBe(true);
  });
});

describe("POST /internal/tick starts the same tick from an outside scheduler", () => {
  const TOKEN = "t".repeat(32);
  const tickReq = (init: RequestInit = {}) => new Request("https://voto.test/internal/tick", { method: "POST", ...init });
  test("no TICK_TOKEN configured: the path does not exist", async () => {
    const { e } = await env();
    expect((await worker.fetch(tickReq({ headers: { authorization: `Bearer ${TOKEN}` } }), e)).status).toBe(404);
  });
  test("a wrong, missing or short token, or a GET, is a 404 and runs nothing", async () => {
    const { e } = await env();
    const withToken = { ...e, TICK_TOKEN: TOKEN };
    expect((await worker.fetch(tickReq(), withToken)).status).toBe(404);
    expect((await worker.fetch(tickReq({ headers: { authorization: "Bearer nope" } }), withToken)).status).toBe(404);
    expect((await worker.fetch(tickReq({ headers: { authorization: `Bearer ${TOKEN}x` } }), withToken)).status).toBe(404);
    expect((await worker.fetch(new Request("https://voto.test/internal/tick", { headers: { authorization: `Bearer ${TOKEN}` } }), withToken)).status).toBe(404);
    expect((await worker.fetch(tickReq({ headers: { authorization: "Bearer short" } }), { ...e, TICK_TOKEN: "short" })).status).toBe(404);
  });
  test("when Cloudflare refuses the clock, the tick still runs here and the answer says why", async () => {
    const { e } = await env();
    const realError = console.error;
    console.error = () => {};
    try {
      const TICKER = { idFromName: (n: string) => n, get: () => ({ fetch: async () => { throw new Error("Exceeded allowed rows"); } }) };
      const res = await worker.fetch(tickReq({ headers: { authorization: `Bearer ${TOKEN}` } }), { ...e, TICK_TOKEN: TOKEN, TICKER });
      const body = (await res.json()) as { failed: number; clock_error: string };
      expect(typeof body.failed).toBe("number"); // the tick's own report
      expect(body.clock_error).toBe("Exceeded allowed rows");
    } finally {
      console.error = realError;
    }
  });
  test("the right token runs the tick and reports the counts", async () => {
    const { e } = await env();
    const realError = console.error;
    console.error = () => {}; // housekeeping logs the missing OWNER_EMAIL, as in the scheduled test
    try {
      const res = await worker.fetch(tickReq({ headers: { authorization: `Bearer ${TOKEN}` } }), { ...e, TICK_TOKEN: TOKEN });
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      const body = (await res.json()) as { failed: number; deferred: number };
      expect(typeof body.failed).toBe("number");
      expect(typeof body.deferred).toBe("number");
    } finally {
      console.error = realError;
    }
  });
});
