// The board in a DOM: the light server page, then the client draws the rows and the person's own votes (ADR-0004; review lap 3, N5).
import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { dayEndsAt } from "../../src/domain/launch/calendar";
import { type DomPage, openPage } from "../support/dom";
import { createWorld, liveLaunch, type World } from "../support/world";

let w: World;
let dom: DomPage | null = null;
// the page reads the browser's clock, so it must be the world's: with the real one the 2026-12-10 board is already locked
beforeEach(() => { w = createWorld(); setSystemTime(new Date(w.clock.now)); });
afterEach(() => { dom?.close(); dom = null; setSystemTime(); });
/** A button by what it says; the vote button says its label twice in the text (one copy is hidden), so match the start. */
const buttons = (d: DomPage, label: string) => [...d.doc.querySelectorAll("button")].filter((b) => (b.textContent ?? "").trim().startsWith(label) && (b.textContent ?? "").trim().length <= label.length * 2);
const votes = (d: DomPage) => d.fetches.filter((f) => f.url.includes("/vote"));

describe("board in a DOM (AC-01, AC-03, AC-04, AC-06)", () => {
  test("AC-01: the server page has no rows; after the takeover every launch is drawn with a Vote button and the page shows no count and no rank", async () => {
    await liveLaunch(w); await liveLaunch(w); await liveLaunch(w);
    const m = await w.signIn({}, 30);
    dom = await openPage(w, "/", { cookie: m.cookie, hydrate: false });
    expect(dom.doc.querySelectorAll("button[aria-pressed]")).toHaveLength(0); // the light page
    await dom.hydrate();
    await dom.settle();
    expect(dom.errors).toEqual([]);
    expect(dom.doc.querySelectorAll("button[aria-pressed]")).toHaveLength(3);
    expect(dom.text()).not.toMatch(/\brank\b|#\d|\d+ votes\b/i);
  });
  test("AC-03 and AC-04: Vote seals the vote on the server and the button says Sealed; taking it back asks first, then removes it", async () => {
    const l = await liveLaunch(w);
    const v = await w.signIn({}, 30);
    dom = await openPage(w, "/", { cookie: v.cookie });
    await dom.settle();
    await dom.click(buttons(dom, "Vote")[0]);
    expect(votes(dom)).toEqual([{ method: "PUT", url: `/api/v1/launches/${l.launchId}/vote` }]);
    expect(buttons(dom, "Sealed")).toHaveLength(1);
    expect(dom.text()).toContain("My votes: 1");
    expect((w.dayDbs.get(l.day)!.query("select count(*) n from vote").get() as { n: number }).n).toBe(1);
    await dom.click(buttons(dom, "Sealed")[0]); // asks first: nothing is sent yet
    expect(dom.text()).toContain("Take your vote back?");
    expect(votes(dom)).toHaveLength(1);
    await dom.click(buttons(dom, "Keep my vote")[0]);
    expect(buttons(dom, "Sealed")).toHaveLength(1);
    await dom.click(buttons(dom, "Sealed")[0]);
    await dom.click(buttons(dom, "Take it back")[0]);
    expect(votes(dom).map((f) => f.method)).toEqual(["PUT", "DELETE"]);
    expect(buttons(dom, "Vote")).toHaveLength(1);
    expect(dom.text()).toContain("My votes: 0");
    expect((w.dayDbs.get(l.day)!.query("select count(*) n from vote").get() as { n: number }).n).toBe(0);
  });
  test("AC-06: signed out, Vote leads to sign-in and back to this vote", async () => {
    const l = await liveLaunch(w);
    dom = await openPage(w, "/");
    await dom.settle();
    const link = dom.doc.querySelector('a[href^="/sign-in?next="]') as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(`/sign-in?next=${encodeURIComponent(`/?vote=${l.launchId}`)}`);
  });
  test("AC-03: after 22:00 PT the board says votes are locked and no vote button works", async () => {
    await liveLaunch(w);
    const v = await w.signIn({}, 30);
    w.clock.now = dayEndsAt("2026-12-10") - 60_000;
    setSystemTime(new Date(w.clock.now)); // the page reads the browser's clock at the lock
    dom = await openPage(w, "/", { cookie: v.cookie });
    await dom.settle();
    expect(dom.text()).toContain("locked at 22:00");
    expect(dom.doc.querySelector("button[aria-pressed]")!.outerHTML).toMatch(/disabled/);
  });
});
