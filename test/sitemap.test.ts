import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(`public/${file}`, "utf8");

test("the sitemap lists the board and the guide, and robots.txt names the sitemap", () => {
  const pages = Array.from(read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g), (m) => String(m[1]));
  expect(pages).toEqual(["https://voto.flisk.si/", "https://voto.flisk.si/guide"]);
  expect(read("robots.txt")).toContain("\nSitemap: https://voto.flisk.si/sitemap.xml\n");
});
