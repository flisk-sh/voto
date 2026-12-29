// The products Voto lists itself, under the launches (ADR-0016), on the page a visitor gets.
import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { readdirSync } from "node:fs";
import { CATEGORIES, PLATFORMS } from "../../src/app/lib/listing-form";
import { CATALOG, CATALOG_KEY } from "../../src/data/catalog";
import { productKey } from "../../src/domain/launch/product-key";
import { runTick } from "../../src/jobs/dispatcher";
import { type DomPage, openPage } from "../support/dom";
import { page } from "../support/render";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
let dom: DomPage | null = null;
beforeEach(() => { w = createWorld(); setSystemTime(new Date(w.clock.now)); });
afterEach(() => { dom?.close(); dom = null; setSystemTime(); });
const section = (h: string) => /<section aria-labelledby="listed-products"[\s\S]*?<\/section>/.exec(h)?.[0] ?? "";
const linked = (h: string) => [...section(h).matchAll(/\/listings\/([0-9a-f-]{36})/g)].map((m) => m[1]!);
const fill = async () => { for (let i = 0; i < 4; i++) { await runTick(w.deps); w.clock.now += 300_000; } };

describe("the catalog", () => {
  test("every product has its own website, a name and a tagline that fit, and appears once", () => {
    const keys = CATALOG.map((c) => productKey(c.website_url, null));
    expect(new Set(keys).size).toBe(CATALOG.length);
    for (const c of CATALOG) {
      expect(c.website_url).toStartWith("https://");
      expect(CATEGORIES).toContain(c.category); // the form of a Maker who claims it offers these
      for (const p of c.platforms) expect(PLATFORMS).toContain(p);
      expect(c.name.length).toBeLessThanOrEqual(60);
      expect(c.tagline.length).toBeLessThanOrEqual(70);
    }
  });
  test("ticks save all of it as unclaimed listings, once, and make no launch", async () => {
    await fill();
    const n = () => (w.d1.raw.query("select count(*) n from listing where origin = 'seed' and maker_id is null").get() as { n: number }).n;
    expect(n()).toBe(CATALOG.length);
    await fill();
    expect(n()).toBe(CATALOG.length);
    expect(w.d1.raw.query("select count(*) n from launch").get()).toEqual({ n: 0 } as never);
  });
});

describe("logos", () => {
  test("every logo Voto serves itself is a file in public/logos, and every file is used", async () => {
    const own = CATALOG.flatMap((c) => (c.logo_url?.startsWith("https://voto.flisk.si/") ? [c.logo_url.replace("https://voto.flisk.si/logos/", "")] : []));
    expect(readdirSync("public/logos").sort()).toEqual(own.sort());
  });
  test("a listing saved before it had a logo gets one, a claimed listing keeps its own", async () => {
    await fill();
    const m = await w.signIn();
    w.d1.raw.run("update listing set logo_url = null");
    const zed = (await w.repos.listings.getByProductKey("zed.dev"))!;
    await w.repos.listings.setMaker(zed.id, m.account.id, w.clock.now);
    w.d1.raw.run("delete from job_run where run_key = ?", [CATALOG_KEY]); // what a new key does
    await fill();
    expect((await w.repos.listings.getByProductKey("penpot.app"))!.logo_url).toBe("https://voto.flisk.si/logos/penpot.svg");
    expect((await w.repos.listings.getByProductKey("zed.dev"))!.logo_url).toBeNull();
  });
});

describe("listed products on the board", () => {
  test("12 of them show on a day without launches, the same for everybody and others the next day", async () => {
    await fill();
    const today = linked((await page(w, "/")).html);
    expect(new Set(today).size).toBe(12);
    expect(linked((await page(w, "/")).html)).toEqual(today);
    w.clock.now += 86_400_000;
    expect(linked((await page(w, "/")).html)).not.toEqual(today);
  });
  test("after the takeover the rows are cards that say they did not launch, with no vote button, count or rank", async () => {
    await liveLaunch(w);
    await fill();
    dom = await openPage(w, "/");
    await dom.settle();
    expect(dom.errors).toEqual([]);
    const box = dom.doc.querySelector('section[aria-labelledby="listed-products"]')!;
    expect(box.querySelectorAll("h3")).toHaveLength(12);
    expect(box.querySelectorAll("button")).toHaveLength(0);
    expect(box.textContent).toContain("have not launched here");
    expect(box.textContent).toContain("From Flisk");
    expect(box.textContent).not.toMatch(/\brank\b|#\d|\d+ votes?\b/i);
  });
  test("a claimed product leaves the list; with none left, or when it cannot be read, the board is whole without it", async () => {
    await fill();
    const m = await w.signIn();
    w.d1.raw.run("update listing set maker_id = ?", [m.account.id]);
    expect(section((await page(w, "/")).html)).toBe("");
    w.deps.repos.listings.listUnclaimed = async () => { throw new Error("D1 is down"); };
    w.clock.now += 86_400_000;
    const p = await page(w, "/");
    expect(p.status).toBe(200);
    expect(p.text).toContain("Today's launches");
  });
  test("a price nobody checked is not shown as a price on request", async () => {
    await fill();
    const l = (await w.repos.listings.getByProductKey("zed.dev"))!;
    expect((await page(w, `/listings/${l.id}`)).text).toContain("Not checked yet");
  });
});

describe("the foot of a product's page", () => {
  test("shows the Maker by name and up to three listed products of the same category, never itself", async () => {
    await fill();
    const zed = (await w.repos.listings.getByProductKey("zed.dev"))!;
    const t = (await page(w, `/listings/${zed.id}`)).html;
    expect(t).toContain("More in Developer tools");
    expect(t).not.toContain("Made by");
    const rows = [...t.matchAll(/class="voto-row"[\s\S]*?\/listings\/([0-9a-f-]{36})/g)].map((m) => m[1]);
    expect(rows).toHaveLength(3);
    expect(rows).not.toContain(zed.id);
    const m = await w.signIn({ display_name: "ada-maker" });
    await w.repos.listings.setMaker(zed.id, m.account.id, w.clock.now);
    const claimed = (await page(w, `/listings/${zed.id}`)).text;
    expect(claimed).toContain("Made by");
    expect(claimed).toContain("ada-maker");
  });
});

describe("the picture and the description on a product's page", () => {
  test("both show when the listing has them, and a listing with neither shows no heading for them", async () => {
    await fill();
    const zed = (await w.repos.listings.getByProductKey("zed.dev"))!;
    expect((await page(w, `/listings/${zed.id}`)).html).not.toContain("What it does");
    await w.repos.listings.update(zed.id, { picture_url: "https://zed.dev/a b\").png", description: "An editor you share with your team." }, undefined, w.clock.now);
    const { html, text } = await page(w, `/listings/${zed.id}`);
    expect(text).toContain("What it does");
    expect(text).toContain("An editor you share with your team.");
    expect(html).toContain('class="voto-picture"');
    expect(html).toContain("a%20b%22).png"); // the address cannot end its own url("...")
  });
});
