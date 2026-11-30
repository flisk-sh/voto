// Review finding 25 (cross-site requests with the cookie), 26 (open redirect), 22 (token in a query string), 46 (GET that changes state).
import { beforeEach, describe, expect, test } from "bun:test";
import { SESSION_COOKIE } from "../../src/adapters/login/token";
import { safeNext } from "../../src/app/routes/signIn";
import { createWorld, liveLaunch, signInModerator, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld();
});

describe("state-changing requests must come from Voto's own pages (review major 25)", () => {
  test("a vote sent from another site, with the cookie, is refused and records nothing", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn();
    for (const origin of ["https://evil.example", "https://sibling.flisk.si", "null", "http://voto.test"]) {
      const res = await w.call("PUT", `/api/v1/launches/${l.launchId}/vote`, { cookie: v.cookie, headers: { origin }, body: { turnstile_token: "x" } });
      expect(res.status, origin).toBe(403);
      expect(((await res.json()) as any).code).toBe("request.cross_site");
    }
    expect(w.dayDbs.size === 0 || (w.dayDbs.get(l.day)!.query("select count(*) c from vote").get() as any).c === 0).toBe(true);
  });
  test("a request with no Origin header is refused too: browsers always send one on these methods", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn();
    const res = await w.call("PUT", `/api/v1/launches/${l.launchId}/vote`, { cookie: v.cookie, headers: { origin: "" }, body: { turnstile_token: "x" } });
    expect(res.status).toBe(403);
  });
  test("the same origin goes through", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn();
    const res = await w.call("PUT", `/api/v1/launches/${l.launchId}/vote`, { cookie: v.cookie, headers: { origin: "https://voto.test" }, body: { turnstile_token: "x" } });
    expect(res.status).toBe(200);
  });
  test("a Moderator cannot be driven to decide, ban or re-score from another site", async () => {
    const mod = await signInModerator(w);
    for (const [method, path] of [["POST", "/api/v1/mod/bans"], ["POST", "/api/v1/mod/cases/00000000-0000-7000-8000-000000000001/decision"], ["POST", "/api/v1/mod/days/2026-12-09/corrections"], ["DELETE", "/api/v1/session"]] as const) {
      const res = await w.call(method, path, { cookie: mod.cookie, headers: { origin: "https://evil.example" }, body: {} });
      expect(res.status, path).toBe(403);
      expect(((await res.json()) as any).code).toBe("request.cross_site");
    }
  });
  test("reads are not affected", async () => {
    const v = await w.signIn();
    expect((await w.call("GET", "/api/v1/me", { cookie: v.cookie, headers: { origin: "https://evil.example" } })).status).toBe(200);
  });
  test("a JSON body must say so: a plain-text or form post is refused", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn();
    const url = new URL(`https://voto.test/api/v1/launches/${l.launchId}/vote`);
    const { matchRoute } = await import("../../src/api/routes");
    const hit = matchRoute("PUT", url.pathname)!;
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]) {
      const request = new Request(url, { method: "PUT", headers: { cookie: v.cookie, origin: "https://voto.test", "content-type": type }, body: JSON.stringify({ turnstile_token: "x" }) });
      const res = await hit.route.handler({ request, url, params: hit.params, deps: w.deps });
      expect(res.status, type).toBe(422);
    }
  });
  test("the session cookie is host-only: the __Host- prefix, Secure, no Domain", async () => {
    expect(SESSION_COOKIE).toBe("__Host-voto_session");
    const v = await w.signIn();
    expect(v.cookie.startsWith("__Host-voto_session=")).toBe(true);
    const res = await w.call("POST", "/api/v1/session", { body: { login_token: "t" } });
    const set = res.headers.get("set-cookie") ?? "";
    expect(set).toContain("__Host-voto_session=");
    expect(set).toMatch(/Secure/);
    expect(set).toMatch(/Path=\//);
    expect(set).not.toMatch(/Domain=/i);
  });
});

describe("where a person goes back to after sign-in (review major 26)", () => {
  test("only a path on this site is accepted", () => {
    for (const bad of ["//evil.example", "/\\evil.example", "/%09/evil.example", "/\t/evil.example", "https://evil.example", "javascript:alert(1)", "/%5Cevil.example", "/%2F/evil.example", "\\\\evil.example", "/ /evil.example", "/\n/evil.example", "", null, "evil"]) expect(safeNext(bad as string | null), String(bad)).toBe("/");
    for (const good of ["/", "/submit", "/me/launches?tab=live", "/?vote=abc", "/listings/1/report?launch=2"]) expect(safeNext(good), good).toBe(good);
  });
});
