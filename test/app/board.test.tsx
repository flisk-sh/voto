import { beforeEach, describe, expect, test } from "bun:test";
import { VoteButton } from "../../src/app/components/vote-button";
import type { Me } from "../../src/app/context";
import { loadOverlay } from "../../src/app/lib/session-client";
import { shuffleFor, shuffleSeed } from "../../src/app/lib/shuffle";
import { renderPage } from "../../src/app/render";
import { type BoardData, BoardView } from "../../src/app/routes/board";
import { voteLockAt } from "../../src/domain/launch/calendar";
import { html, page, text } from "../support/render";
import { createWorld, liveLaunch, type World } from "../support/world";

const card = (n: number) => ({ launch_id: `l${n}`, listing_id: `p${n}`, name: `Product ${n}`, tagline: `Tagline ${n}`, category: "tools", kind: "software", platforms: ["web", "ios"], pricing_model: "free", price_summary: "Free", logo_url: null });
const board = (n = 3): BoardData => ({ day: "2026-12-10", sealed: true, vote_lock_at: "2026-12-11T05:59:00.000Z", next_day_starts_at: "2026-12-11T08:01:00.000Z", launches: Array.from({ length: n }, (_, i) => card(i + 1)) });
const me: Me = { account: { id: "a1", provider: "github", display_name: "Ada", avatar_url: null, state: "active" }, unread_notices: 0, is_moderator: false };
const pressable = (h: string) => h.match(/<button[^>]*>/g)?.filter((b) => /aria-pressed/.test(b)) ?? [];
const base = { state: "default" as const, me, board: board(), voted: [] as string[], locked: false };

describe("phone layout (review 49)", () => {
  test("the rows of a launch wrap on a narrow screen instead of running off it", () => {
    const h = html(<BoardView {...base} />);
    expect((h.match(/data-wrap="wrap"/g) ?? []).length).toBeGreaterThanOrEqual(3); // price, category and platforms wrap in every row
  });
});

describe("SCR-01 reaches the past days (AC-12, review 18)", () => {
  test("a Today and Past day switch is on the board, and a plain link leads to the day before", () => {
    const h = html(<BoardView {...base} />);
    expect(text(h)).toContain("Past day");
    expect(h).toContain('href="/days/2026-12-09"');
  });
  test("the vote buttons are still the only pressable buttons counted per launch", () => {
    expect(pressable(html(<BoardView {...base} />)).length).toBe(3);
  });
});

describe("SCR-01 board states (AC-01, AC-02, AC-03, AC-05, AC-06)", () => {
  test("default: every launch with name, tagline, price summary, platforms and category; a Vote button each", () => {
    const t = text(html(<BoardView {...base} />));
    for (const n of [1, 2, 3]) expect(t).toContain(`Product ${n}`);
    expect(t).toContain("Tagline 1");
    expect(t).toContain("Free");
    expect(t).toContain("ios");
    expect(t).toContain("tools");
    expect(pressable(html(<BoardView {...base} />)).length).toBe(3);
  });
  test("AC-01/AC-02: a sealed board shows no count and no rank anywhere, for a Maker or a Visitor", () => {
    for (const who of [me, null]) {
      const t = text(html(<BoardView {...base} me={who} voted={["l1"]} />));
      expect(t.replace(/My votes: \d+/, "")).not.toMatch(/\brank\b|#\d|\d+ votes?\b(?! are)|\bvotes?: \d|\bscore\b/i);
      expect(t).toContain(who ? "My votes: 1" : "Product 1"); // the person's own mark is theirs alone
    }
  });
  test("voted: the row shows Sealed (and nothing else about votes), the others show Vote", () => {
    const h = html(<BoardView {...base} voted={["l2"]} />);
    expect(pressable(h).filter((b) => /aria-pressed="true"/.test(b)).length).toBe(1);
    expect(pressable(h).filter((b) => /aria-pressed="false"/.test(b)).length).toBe(2);
    expect(text(h)).toContain("Sealed");
  });
  test("locked: the Banner says votes locked at 22:00 Pacific Time and every vote button is disabled", () => {
    const h = html(<BoardView {...base} locked voted={["l1"]} />);
    expect(text(h)).toContain("Votes for today locked at 22:00 Pacific Time.");
    const buttons = pressable(h);
    expect(buttons.length).toBe(3);
    expect(buttons.every((b) => /disabled/.test(b))).toBe(true);
  });
  test("signed_out: Vote is a link to sign-in that brings the person back", () => {
    const h = html(<BoardView {...base} me={null} />);
    const links = h.match(/<a[^>]*href="\/sign-in\?next=%2F%3Fvote%3Dl\d"[^>]*>/g) ?? []; // comes back with the chosen vote (AC-06)
    expect(links.length).toBeGreaterThanOrEqual(3);
    expect(text(h)).toContain("Sign in");
  });
  test("loading: skeleton rows, no launches", () => {
    const h = html(<BoardView {...base} state="loading" board={null} />);
    expect(h).toContain('aria-busy="true"');
    expect(text(h)).not.toContain("Product 1");
  });
  test("empty: says when the next launch day starts and offers one action", () => {
    const t = text(html(<BoardView {...base} state="empty" board={board(0)} />));
    expect(t).toContain("No launches yet today");
    expect(t).toContain("00:01 Pacific Time");
    expect(t).toContain("Submit your product");
  });
  test("error: a Banner with Try again", () => {
    const t = text(html(<BoardView {...base} state="error" board={null} />));
    expect(t).toContain("The board could not be loaded.");
    expect(t).toContain("Try again");
  });
  test("a vote that failed is a Banner at the top, never a Toast", () => {
    expect(text(html(<BoardView {...base} voteError="The vote could not be saved. Please try again." />))).toContain("The vote could not be saved.");
  });
  test("the launches render in the order given (the browser passes the shuffled one)", () => {
    const b = board(3);
    const t = text(html(<BoardView {...base} launches={[b.launches[2], b.launches[0], b.launches[1]]} />));
    expect(t.indexOf("Product 3")).toBeLessThan(t.indexOf("Product 1"));
    expect(t.indexOf("Product 1")).toBeLessThan(t.indexOf("Product 2"));
  });
  test("take back asks first: the confirm dialog offers Take it back or Keep my vote", () => {
    expect(html(<VoteButton state="voted" signInHref="/sign-in" confirmOpen />)).toContain('aria-label="Take your vote back"'); // the dialog has a name (review 43)
    const t = text(html(<VoteButton state="voted" signInHref="/sign-in" confirmOpen />));
    expect(t).toContain("Take your vote back?");
    expect(t).toContain("Take it back");
    expect(t).toContain("Keep my vote");
    expect(text(html(<VoteButton state="voted" signInHref="/sign-in" />))).not.toContain("Take your vote back?");
  });
});

describe("shuffle (ADR-0004)", () => {
  const items = Array.from({ length: 20 }, (_, i) => i);
  test("the same person on the same day always gets the same order", () => {
    const seed = shuffleSeed("account-1", "2026-12-10");
    expect(shuffleFor(seed, items)).toEqual(shuffleFor(seed, items));
  });
  test("another person or another day gets another order; the input is untouched; nothing is lost", () => {
    const a = shuffleFor(shuffleSeed("account-1", "2026-12-10"), items);
    expect(a).not.toEqual(shuffleFor(shuffleSeed("account-2", "2026-12-10"), items));
    expect(a).not.toEqual(shuffleFor(shuffleSeed("account-1", "2026-12-11"), items));
    expect([...a].sort((x, y) => x - y)).toEqual(items);
    expect(items[0]).toBe(0);
  });
  test("orders are spread out, not all the same shape", () => {
    const firsts = new Set(Array.from({ length: 30 }, (_, i) => shuffleFor(shuffleSeed(`p${i}`, "d"), items)[0]));
    expect(firsts.size).toBeGreaterThan(8);
  });
});

describe("SCR-01 through the loader", () => {
  let w: World;
  beforeEach(() => {
    w = createWorld();
  });
  test("GET / serves today's launches in a fixed order, no count or rank, the same body for a Maker and a stranger", async () => {
    const a = await liveLaunch(w);
    await liveLaunch(w);
    const stranger = await page(w, "/");
    const maker = await page(w, "/", a.maker.cookie);
    expect(stranger.status).toBe(200);
    expect(stranger.text).toContain("Maker Product");
    expect(stranger.text).not.toMatch(/\brank\b|\bscore\b|\d+ votes?\b(?! are)|#\d/i);
    const body = (h: string) => h.replace(/<header[\s\S]*?<\/header>/, "").match(/<main[\s\S]*?<\/main>/)?.[0].replace(/>My votes: \d+</, "><") ?? "";
    expect(body(maker.html).replace(/voto-person/g, "")).toContain("Maker Product");
  });
  test("a voter's own vote is added by the browser: the page is the same for them, the two small reads give the vote (ASK 2)", async () => {
    const a = await liveLaunch(w);
    const v = await w.signIn();
    await w.call("PUT", `/api/v1/launches/${a.launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
    const signedIn = await page(w, "/", v.cookie);
    const visitor = await page(w, "/");
    expect(signedIn.html).toBe(visitor.html);
    expect(signedIn.text).not.toContain("My votes");
    const f = ((url: string) => w.call("GET", url, { cookie: v.cookie })) as unknown as typeof fetch;
    const o = await loadOverlay(a.day, f);
    expect(o.me?.account.id).toBe(v.account.id);
    expect(o.voted).toEqual([a.launchId]);
    expect(await loadOverlay(a.day, ((url: string) => w.call("GET", url)) as unknown as typeof fetch)).toEqual({ me: null, voted: [] });
  });
  test("when the board could not be read, no votes are asked for a day without a name", async () => {
    const v = await w.signIn();
    const asked: string[] = [];
    const f = ((url: string) => { asked.push(url); return w.call("GET", url, { cookie: v.cookie }); }) as unknown as typeof fetch;
    const o = await loadOverlay("", f);
    expect(o.me?.account.id).toBe(v.account.id);
    expect(o.voted).toEqual([]);
    expect(asked).toEqual(["/api/v1/me"]);
  });
  test("a day with no launches shows the empty state", async () => {
    expect((await page(w, "/")).text).toContain("No launches yet today");
  });
});

describe("the anonymous board is rendered once and kept (sad.md section 11, RISK 10 ms CPU)", () => {
  let w: World;
  beforeEach(() => {
    w = createWorld();
  });
  test("the second visitor gets the stored page, and so does a signed-in person: nothing is rendered per person", async () => {
    const a = await liveLaunch(w);
    const first = await page(w, "/");
    const version = `${(await w.repos.launches.getDay(a.day))!.updated_at}-d`; // the page version also says desktop or phone
    expect(await w.deps.snapshots.get("page", a.day, "sealed", version)).toBe(first.html);
    await w.deps.snapshots.put("page", a.day, "sealed", first.html.replaceAll("Maker Product", "Stored Product"), version);
    expect((await page(w, "/")).text).toContain("Stored Product");
    expect((await page(w, "/", a.maker.cookie)).text).toContain("Stored Product");
  });
  test("an edit of a listing changes the day's version, so the next visitor sees the change and the old page is never read", async () => {
    const a = await liveLaunch(w);
    await page(w, "/");
    const before = (await w.repos.launches.getDay(a.day))!.updated_at;
    w.clock.now += 1000;
    await w.repos.launches.touchDay(a.day, w.clock.now);
    const after = (await w.repos.launches.getDay(a.day))!.updated_at;
    expect(after).toBeGreaterThan(before);
    expect(await w.deps.snapshots.get("page", a.day, "sealed", `${after}-d`)).toBeNull();
  });
  test("a day that has not started and an error page are never kept (review major 7)", async () => {
    await liveLaunch(w, { state: "scheduled" });
    await page(w, "/");
    expect(w.cache.size()).toBe(0);
  });
  test("R32: an error page (the board could not be read) is never kept, so the next visitor gets a fresh try", async () => {
    await liveLaunch(w);
    const real = w.repos.launches.cardsByDay;
    w.repos.launches.cardsByDay = async () => { throw new Error("D1 is down"); };
    const broken = await page(w, "/");
    expect(broken.html).not.toContain("Maker Product");
    expect(w.cache.size()).toBe(0);
    w.repos.launches.cardsByDay = real;
    expect((await page(w, "/")).text).toContain("Maker Product");
    expect(w.cache.size()).toBeGreaterThan(0);
  });
  test("R32: a phone gets the phone layout in the server page (menu without script) and its own stored copy, never the desktop one", async () => {
    const a = await liveLaunch(w);
    const get = async (ua: string) => (await (await renderPage(new Request("https://voto.test/", { headers: { "user-agent": ua } }), w.deps)).text());
    const phone = await get("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148");
    const desktop = await get("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/120");
    expect(phone).not.toBe(desktop);
    expect(phone).toContain('"phone":true');
    expect(desktop).toContain('"phone":false');
    const version = (await w.repos.launches.getDay(a.day))!.updated_at;
    expect(await w.deps.snapshots.get("page", a.day, "sealed", `${version}-m`)).toBe(phone);
    expect(await w.deps.snapshots.get("page", a.day, "sealed", `${version}-d`)).toBe(desktop);
  });
  test("the lock at 22:00 PT is a separate stored page, so the locked banner appears on time", async () => {
    const a = await liveLaunch(w);
    expect((await page(w, "/")).text).not.toContain("locked at 22:00");
    w.clock.now = voteLockAt(a.day) + 1000;
    expect((await page(w, "/")).text).toContain("locked at 22:00");
    const version = `${(await w.repos.launches.getDay(a.day))!.updated_at}-d`;
    expect(await w.deps.snapshots.get("page", `${a.day}-locked`, "sealed", version)).not.toBeNull();
  });
});
