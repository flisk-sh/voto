// The partner card under the board (ADR-0015), on the page a visitor gets.
import { beforeEach, describe, expect, test } from "bun:test";
import { choosePartner, readPartnerCards } from "../../src/adapters/ads/client";
import { page } from "../support/render";
import { createWorld, liveLaunch, type World } from "../support/world";

const URL_ = "https://ads.flisk.si/api/place/voto-board";
const card = (n: string, over = {}) => ({ title: `Site ${n}`, text: "A line", link: `https://${n}.example/`, image: "https://ads.flisk.si/i/1", by: `${n}.example`, label: "Partner", report: "https://ads.flisk.si/report?card=1", ...over });
const own = card("own", { label: "From Flisk", report: undefined });
let w: World;
let asked: string[];
beforeEach(() => { w = createWorld(); asked = []; });
const answer = (make: () => Response | Promise<Response>) => { w.deps.partners = () => readPartnerCards(URL_, w.deps.snapshots, async (u) => { asked.push(u); return make(); }); };
const aside = (h: string) => /<aside[\s\S]*?<\/aside>/.exec(h)?.[0] ?? "";

describe("the partner card under the board", () => {
  test("a partner's card shows after the board, labelled, without a vote button", async () => {
    await liveLaunch(w);
    answer(() => Response.json({ cards: [card("a")], own }));
    const { html } = await page(w, "/");
    const box = aside(html);
    expect(box).toContain("Site a");
    expect(box).toContain("Partner");
    expect(box).toContain("nobody paid for it");
    expect(box).toMatch(/rel="[^"]*sponsored[^"]*"/);
    expect(box).not.toContain("<button");
    expect(box).toMatch(/<a [^>]*href="https:\/\/a\.example\/"[^>]*>(?:(?!<\/a>)[\s\S])*data-whole-card/); // the layer that makes the whole card the link
    expect(html.indexOf("<aside")).toBeGreaterThan(html.indexOf("See yesterday"));
  });
  test("a paid card says Sponsored, and not that nobody paid", async () => {
    answer(() => Response.json({ cards: [card("p", { label: "Sponsored" })], own }));
    const box = aside((await page(w, "/")).html);
    expect(box).toContain("Sponsored");
    expect(box).not.toContain("nobody paid");
  });
  test("a product that launches today gets no card, also with www, and ours shows instead", async () => {
    const l = await liveLaunch(w);
    answer(() => Response.json({ cards: [card("x", { link: `https://www.${l.listingId}.example.test/buy` })], own }));
    expect(aside((await page(w, "/")).html)).toContain("Site own");
  });
  test("a day without launches shows it too, and the exchange is asked once for many visits", async () => {
    answer(() => Response.json({ cards: [], own }));
    for (let i = 0; i < 5; i++) expect(aside((await page(w, "/")).html)).toContain("From Flisk");
    expect(asked).toEqual([URL_]);
  });
  test("no card, and a whole board, when the exchange is down, has no such place, or sends something else", async () => {
    await liveLaunch(w);
    const bad = [() => { throw new Error("down"); }, () => Response.json({ error: "No such place." }, { status: 404 }), () => new Response("<html>"), () => Response.json({ cards: [null, {}, card("a", { link: "javascript:alert(1)" }), card("b", { image: "https://b.example/i.png" })], own: null })];
    for (const make of bad) {
      w = createWorld();
      await liveLaunch(w);
      answer(make);
      const p = await page(w, "/");
      expect(p.status).toBe(200);
      expect(p.html).toContain("Loading today");
      expect(aside(p.html)).toBe("");
    }
  });
  test("only the board has it", async () => {
    const l = await liveLaunch(w);
    answer(() => Response.json({ cards: [card("a")], own }));
    expect(aside((await page(w, `/listings/${l.listingId}`)).html)).toBe("");
    expect(asked).toEqual([]);
  });
  test("every partner has the same chance", () => {
    const cards = ["a", "b", "c"].map((n) => ({ ...card(n), report: null }));
    expect([0, 0.5, 0.99].map((r) => choosePartner({ cards, own: null }, [], () => r)?.by)).toEqual(["a.example", "b.example", "c.example"]);
  });
  test("it stays inside the subrequest budget of the board", async () => {
    await liveLaunch(w);
    answer(() => { w.meter.hit(); return Response.json({ cards: [card("a")], own }); });
    w.meter.reset();
    await page(w, "/");
    expect(w.meter.n).toBeLessThanOrEqual(16);
    w.meter.reset();
    await page(w, "/");
    expect(w.meter.n).toBeLessThanOrEqual(3); // the snapshot, as before
  });
});
