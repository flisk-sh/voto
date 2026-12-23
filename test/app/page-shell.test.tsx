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
  test("the Flisk analytics snippet is in the head, and its script and beacon hosts are allowed by the policy", async () => {
    await liveLaunch(w);
    const p = await page(w, "/");
    const head = /<head>([\s\S]*?)<\/head>/.exec(p.html)?.[1] ?? "";
    expect(head).toContain('<script defer data-domain="voto.flisk.si" src="https://flisk.sh/a.js"></script>');
    const csp = p.headers.get("content-security-policy") ?? "";
    expect(csp.match(/script-src[^;]*/)![0]).toContain("https://flisk.sh");
    expect(csp.match(/connect-src[^;]*/)![0]).toContain("https://analytics.flisk.si");
  });
  test("the typeface is Flisk Sans: its stylesheet comes first in the head, the policy allows it, and no old font is left", async () => {
    await liveLaunch(w);
    for (const path of ["/", "/no-such-page"]) {
      const p = await page(w, path);
      const head = /<head>([\s\S]*?)<\/head>/.exec(p.html)?.[1] ?? "";
      const link = '<link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=1">';
      expect(head, path).toContain(link);
      expect(head.indexOf(link), path).toBeLessThan(head.indexOf("/assets/astryx.css"));
      expect(head, path).not.toContain("theme-fonts.css");
      expect(p.html, path).toContain('"Flisk Sans"');
      expect(p.html, path).not.toMatch(/Montserrat|Figtree|fonts\.googleapis|fonts\.gstatic/);
      const csp = p.headers.get("content-security-policy") ?? "";
      expect(csp.match(/style-src[^;]*/)![0]).toContain("https://flisk.si");
      expect(csp.match(/font-src[^;]*/)![0]).toContain("https://raw.githubusercontent.com");
      expect(csp).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
    }
  });
  test("the head links the icon files delivered from flisk-emoji, and they are in public/", async () => {
    await liveLaunch(w);
    const p = await page(w, "/");
    const head = /<head>([\s\S]*?)<\/head>/.exec(p.html)?.[1] ?? "";
    expect(head).toContain('<link rel="icon" href="/icon.svg" type="image/svg+xml">');
    expect(head).toContain('<link rel="icon" href="/favicon.ico" sizes="48x48">');
    expect(head).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png">');
    const file = (n: string) => readFileSync(join(import.meta.dir, "../../public", n));
    expect(file("icon.svg").toString().startsWith("<svg")).toBe(true);
    expect([...file("favicon.ico").subarray(0, 4)]).toEqual([0, 0, 1, 0]);
    const png = file("apple-touch-icon.png");
    expect([...png.subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180]);
  });
  test("no inline script runs: every script is the bundle or inert JSON, and the policy forbids the rest", async () => {
    await liveLaunch(w);
    const p = await page(w, "/");
    for (const m of p.html.matchAll(/<script\b([^>]*)>/g)) expect(m[1], m[0]).toMatch(/src="\/assets\/client\.js"|src="https:\/\/flisk\.si\/assets\/bar\.js"|src="https:\/\/flisk\.sh\/a\.js"|type="application\/json"/);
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
