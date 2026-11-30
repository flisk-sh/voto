// Page-level tests: the HTML exactly as a browser receives it, and the bundle it loads (review blocker 1, the reason a green suite
// did not mean a working site). No fakes that pass by default: the real renderPage, the real build.
import { beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildClient } from "../../scripts/build-assets";
import { page } from "../support/render";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
beforeEach(() => {
  w = createWorld();
});

describe("the HTML a browser receives", () => {
  test("it carries the client bundle, a root to take over, the data the loaders produced and the browser-check key", async () => {
    const a = await liveLaunch(w);
    const p = await page(w, "/");
    expect(p.html).toContain('<div id="root">');
    expect(p.html).toContain('<script type="module" src="/assets/client.js"></script>');
    expect(p.html).toContain('<meta name="voto-turnstile-key" content="1x00000000000000000000AA">');
    const json = /<script type="application\/json" id="voto-data">([\s\S]*?)<\/script>/.exec(p.html)?.[1];
    expect(json).toBeTruthy();
    const data = JSON.parse(json!);
    expect(data.loaderData["SCR-01"].board.launches).toHaveLength(1);
    expect(data.loaderData["SCR-01"].board.launches[0].launch_id).toBe(a.launchId);
    expect(data.loaderData["SCR-01"].me).toBeNull(); // the page is the same for everybody
  });
  test("no inline script runs: every script is the bundle or inert JSON, and the policy forbids the rest", async () => {
    await liveLaunch(w);
    const p = await page(w, "/");
    for (const m of p.html.matchAll(/<script\b([^>]*)>/g)) expect(m[1], m[0]).toMatch(/src="\/assets\/client\.js"|type="application\/json"/);
    const csp = p.headers.get("content-security-policy") ?? "";
    expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com");
    expect(csp.match(/script-src[^;]*/)![0]).not.toContain("unsafe-inline");
    expect(csp).toContain("frame-src https://challenges.cloudflare.com");
    expect(p.headers.get("x-content-type-options")).toBe("nosniff");
  });
  test("a name that tries to close the data block cannot", async () => {
    const a = await liveLaunch(w);
    w.d1.raw.run("update listing set name = ? where id = ?", ["</script><img src=x onerror=alert(1)>", a.listingId]);
    const p = await page(w, "/");
    expect(p.html).not.toContain("</script><img");
    expect(p.html).toContain("\\u003c/script>");
  });
  test("a page that does not exist is a plain page, not the router's developer error screen (review major 28)", async () => {
    for (const path of ["/days/2020-01-01", "/nothing/here", "/listings/00000000-0000-4000-8000-000000000000", "/me/launches/not-a-launch/results"]) {
      const p = await page(w, path, (await w.signIn()).cookie);
      expect(p.status, path).toBe(404);
      expect(p.text, path).toMatch(/We could not find (that|this listing)/);
      expect(p.text, path).not.toMatch(/Unexpected Application Error|Hey developer|errorElement/i);
      if (path.startsWith("/days/") || path.startsWith("/me/")) expect(p.html, path).not.toContain('id="voto-data"'); // a failed route is left as the server drew it
    }
  });
  test("a sealed day's results page sends the person back to the board, not to an error", async () => {
    await liveLaunch(w);
    const res = await (await import("../../src/app/render")).renderPage(new Request("https://voto.test/days/2026-12-10"), w.deps);
    expect([302, 303]).toContain(res.status);
  });
});

describe("the browser bundle", () => {
  test("it builds with no server code in it and is small enough for a static asset", async () => {
    const dir = mkdtempSync(join(tmpdir(), "voto-bundle-"));
    try {
      const out = await buildClient(dir);
      expect(out.logs.join("\n")).toBe("");
      expect(out.ok).toBe(true);
      const file = join(dir, "client.js");
      expect(statSync(file).size).toBeGreaterThan(100_000);
      expect(statSync(file).size).toBeLessThan(5_000_000); // a static asset may be 25 MiB
      const code = readFileSync(file, "utf8");
      for (const server of ["bun:sqlite", "DAY_VOTES", "SESSION_SECRET", "TURNSTILE_SECRET", "voto.internal", "cf-connecting-ip"]) expect(code, server).not.toContain(server);
      expect(code).toContain("voto-data");
      expect(code).toContain("challenges.cloudflare.com/turnstile/v0/api.js");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
