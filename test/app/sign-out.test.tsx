// Signing out: the session cookie is HttpOnly, so the page asks the server to clear it, then starts over on the board.
import { afterEach, describe, expect, test } from "bun:test";
import { signOut } from "../../src/app/components/page";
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
  test("the header names Flisk above Voto", async () => {
    const p = await page(createWorld(), "/");
    expect(p.html).toContain("Flisk");
    expect(p.html).toContain('href="https://flisk.sh"');
  });
});
