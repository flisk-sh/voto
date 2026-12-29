// Signing out: the session cookie is HttpOnly, so the page asks the server to clear it, then starts over on the board.
import { afterEach, describe, expect, test } from "bun:test";
import { auth } from "../../src/adapters/login/session";
import { signOut } from "../../src/app/components/page";
import worker from "../../src/worker";
import { page } from "../support/render";
import { createWorld } from "../support/world";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("sign out", () => {
  test("it ends the session on the server, then goes to the board", async () => {
    const seen: { url: string; method?: string }[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      seen.push({ url, method: init?.method });
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    let went = "";
    await signOut((to) => (went = to));
    expect(seen).toEqual([{ url: "/api/v1/session", method: "DELETE" }]);
    expect(went).toBe("/");
  });
  test("a failed request still leaves the page, so the person is never stuck", async () => {
    globalThis.fetch = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    let went = "";
    await signOut((to) => (went = to));
    expect(went).toBe("/");
  });
  test("every page carries the shared Flisk bar, and the policy lets it load", async () => {
    const p = await page(createWorld(), "/");
    expect(p.html).toContain('<script src="https://flisk.si/assets/bar.js" data-product="Voto"');
    const csp = p.headers.get("content-security-policy") ?? "";
    expect(csp.match(/script-src[^;]*/)![0]).toContain("https://flisk.si");
    expect(csp.match(/script-src[^;]*/)![0]).not.toContain("unsafe-inline");
  });
  test("the bar's Log out: a same-origin form POST to /sign-out clears the session and goes to the board", async () => {
    const res = await worker.fetch(new Request("https://voto.flisk.si/auth/signout", { method: "POST", headers: { origin: "https://voto.flisk.si" } }), {});
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/");
    expect(res.headers.get("set-cookie")).toBe(auth.signOut({ PUBLIC_ORIGIN: "https://voto.flisk.si" }));
    expect(res.headers.get("set-cookie")).toMatch(/^__Host-flisk_voto=; .*Max-Age=0/);
  });
  test("a POST from another site cannot sign anybody out", async () => {
    const res = await worker.fetch(new Request("https://voto.flisk.si/auth/signout", { method: "POST", headers: { origin: "https://evil.example" } }), {});
    expect(res.status).toBe(404);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});
