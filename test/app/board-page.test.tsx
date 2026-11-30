// The board as the server really sends it (review lap 3, N5): the light page. The earlier board tests render BoardView with its rows,
// which is the page after the browser took over, not the page a visitor first gets or the one a browser without script keeps.
import { beforeEach, describe, expect, test } from "bun:test";
import { page, text } from "../support/render";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
beforeEach(() => { w = createWorld(); });
/** The order of the launches is the day's shuffle of random ids, so the list items are sorted before the page is compared. */
const sortItems = (h: string) => h.replace(/(?:<li>\n[\s\S]*?<\/li>\n?)+/, (m) => `${(m.match(/<li>\n[\s\S]*?<\/li>/g) ?? []).sort().join("\n")}\n`);
const bare = (h: string) => sortItems(h.replace(/ class="[^"]*"/g, "").replace(/ style="[^"]*"/g, "").replace(/<style>[\s\S]*?<\/style>/g, "<style/>").replace(/<script type="application\/json"[\s\S]*?<\/script>/, "<data/>").replace(/></g, ">\n<").replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{22}/g, "ID"));

async function two() {
  const a = await liveLaunch(w);
  const b = await liveLaunch(w);
  for (const [l, n, tag] of [[a, "Alpha Notes", "Notes that sync"], [b, "Beta Mail", "Mail for teams"]] as const)
    w.d1.raw.run("update listing set name = ?, tagline = ?, platforms = ?, category = ? where id = ?", [n, tag, '["web","ios"]', "productivity", l.listingId]);
  return { a, b };
}

describe("SCR-01 as the server sends it: the light page", () => {
  test("a markup baseline of the whole page, a visitor", async () => {
    await two();
    const p = await page(w, "/");
    expect(p.status).toBe(200);
    expect(bare(p.html)).toMatchSnapshot();
  });
  test("the page carries no rows and no Vote button: the browser draws them after it takes the page over", async () => {
    await two();
    const p = await page(w, "/");
    expect(p.html).toContain("Loading today&#x27;s launches");
    expect(p.html).not.toContain("aria-pressed");
    expect(p.text.replace(/Today, [A-Za-z]+ \d+, \d+/, "")).not.toContain("Vote Alpha");
  });
  test("AC-01: without script, the list has every launch with its name, tagline, price summary, platforms and category, and no count or rank", async () => {
    await two();
    const p = await page(w, "/");
    const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(p.html)?.[1] ?? "";
    expect(noscript).toContain("<li>");
    const list = text(noscript.replace(/&lt;/g, "<").replace(/&gt;/g, ">")); // the markup inside <noscript> is escaped text in the HTML
    const items = noscript.split("<li>").slice(1);
    expect(items).toHaveLength(2);
    for (const [name, tagline, price] of [["Alpha Notes", "Notes that sync", "Free"], ["Beta Mail", "Mail for teams", "Free"]]) {
      const item = items.find((i) => i.includes(name))!;
      expect(item, name).toBeDefined();
      for (const field of [tagline, price, "productivity", "web", "ios"]) expect(item, `${name}: ${field}`).toContain(field);
      expect(item).toMatch(/href="\/listings\/[0-9a-f-]+"/);
    }
    expect(list).not.toMatch(/\brank\b|#\d|\bvotes?\b.*\d|\bscore\b/i);
    expect(noscript).toContain("Sign in");
  });
  test("the same page is sent to everybody: a signed-in person's page is the visitor's page plus no personal row data", async () => {
    await two();
    const m = await w.signIn({}, 30);
    const visitor = await page(w, "/");
    const person = await page(w, "/", m.cookie);
    expect(bare(person.html)).toBe(bare(visitor.html));
  });
});
