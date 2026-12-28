// Each page has its own title, description and Open Graph tags (review lap 3).
import { beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { headFor } from "../../src/app/head";
import { page } from "../support/render";
import { createWorld, liveLaunch, signInModerator, type World } from "../support/world";

let w: World;
beforeEach(() => { w = createWorld(); });
const tag = (html: string, re: RegExp) => re.exec(html)?.[1];
const title = (h: string) => tag(h, /<title>([^<]*)<\/title>/);
const og = (h: string, key: string) => tag(h, new RegExp(`<meta property="og:${key}" content="([^"]*)">`));
const description = (h: string) => tag(h, /<meta name="description" content="([^"]*)">/);

describe("per-route head tags", () => {
  test("the board, a listing, a past day and a missing page each say what they are", async () => {
    const l = await liveLaunch(w);
    w.d1.raw.run("update listing set name = ?, tagline = ? where id = ?", ['Acme <Notes> & "more"', "Notes that sync", l.listingId]);
    const board = (await page(w, "/")).html;
    expect(title(board)).toBe("Today&#x27;s launches | Flisk Voto".replace("&#x27;", "'"));
    expect(og(board, "image")).toBe("https://voto.flisk.si/og.png");
    const png = readFileSync(new URL("../../public/og.png", import.meta.url));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    const listing = (await page(w, `/listings/${l.listingId}`)).html;
    expect(title(listing)).toBe("Acme &lt;Notes&gt; &amp; &quot;more&quot; on Voto");
    expect(description(listing)).toBe("Notes that sync");
    expect(og(listing, "title")).toBe(title(listing));
    expect(og(listing, "description")).toBe("Notes that sync");
    expect(og(listing, "site_name")).toBe("Voto");
    expect(og(listing, "url")).toBe(`https://voto.test/listings/${l.listingId}`);
    const missing = await page(w, "/nope");
    expect(missing.status).toBe(404);
    expect(title(missing.html)).toBe("Page not found | Voto");
    expect(new Set([title(board), title(listing), title(missing.html)]).size).toBe(3);
  });
  test("a page names its own address for search engines, without the query, and a page kept out of search names none", async () => {
    const l = await liveLaunch(w);
    const canonical = async (path: string) => tag((await page(w, path)).html, /<link rel="canonical" href="([^"]*)">/);
    expect(await canonical("/?ref=x")).toBe("https://voto.test/");
    expect(await canonical(`/listings/${l.listingId}`)).toBe(`https://voto.test/listings/${l.listingId}`);
    expect(await canonical("/sign-in")).toBeUndefined();
    expect(await canonical("/nope")).toBeUndefined();
  });
  test("a page never copies the query string into a tag, and pages of one person are kept out of search", async () => {
    const m = await w.signIn();
    const p = await page(w, "/me/launches?token=tok9f3a", m.cookie);
    expect(p.html).not.toContain("tok9f3a");
    expect(p.html).toContain('<meta name="robots" content="noindex">');
    expect((await page(w, "/")).html).not.toContain("noindex");
    const mod = await signInModerator(w);
    expect(title((await page(w, "/mod", mod.cookie)).html)).toBe("Review queue | Voto");
  });
  test("no title or description of a sealed day carries a number of votes or a rank", () => {
    for (const id of ["SCR-01", "SCR-02", "SCR-03", "SCR-07", "SCR-08"]) {
      const h = headFor(id, { listing: { name: "Acme", tagline: "Notes" }, results: { day: "2026-12-09" } });
      expect(`${h.title} ${h.description}`).not.toMatch(/\brank\b|#\d|\d+ votes/i);
    }
  });
});
