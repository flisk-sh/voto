// The launch guide (SCR-15): readable by anyone, and its numbers are the ones the code uses.
import { beforeEach, describe, expect, test } from "bun:test";
import { CLAIM_TTL_MS } from "../../src/api/claims";
import { SECTIONS, TIMES } from "../../src/app/routes/guide";
import { dayEndsAt, liveAt, voteLockAt } from "../../src/domain/launch/calendar";
import { MAX_DAYS_AHEAD, MIN_DAYS_AHEAD } from "../../src/domain/launch/rules";
import { validateListing } from "../../src/domain/listing/validate";
import { CORRECTION_WINDOW_MS } from "../../src/domain/moderation/correction";
import { AWARD_PLACES, MIN_LAUNCHES_FOR_AWARDS } from "../../src/jobs/awards";
import { PRICE_CHECK_EVERY_MS } from "../../src/jobs/price-check";
import { openPage } from "../support/dom";
import { page } from "../support/render";
import { createWorld, type World } from "../support/world";

const DAY_MS = 86_400_000;
let w: World;
beforeEach(() => { w = createWorld(); });

describe("SCR-15 launch guide", () => {
  test("a visitor reads all of it from the server's HTML, and every entry in the contents leads to a section", async () => {
    const p = await page(w, "/guide");
    expect(p.status).toBe(200);
    expect(p.html).toContain("<title>How to launch on Voto: the complete guide</title>");
    expect(p.html).not.toContain("noindex");
    for (const s of SECTIONS) {
      expect(p.html, s.id).toContain(`href="#${s.id}"`);
      expect(p.html, s.id).toContain(`id="${s.id}"`);
    }
    expect(new Set(SECTIONS.map((s) => s.id)).size).toBe(SECTIONS.length);
  });

  test("the browser takes the page over with no mismatch, signed out and signed in", async () => {
    for (const cookie of [undefined, (await w.signIn()).cookie]) {
      const d = await openPage(w, "/guide", { cookie });
      await d.settle();
      expect(d.errors).toEqual([]);
      d.close();
    }
  });

  test("the times in the table are the ones the launch day uses", () => {
    const show = (at: number, timeZone: string) => {
      const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at).map((x) => [x.type, x.value]));
      return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
    };
    for (const day of ["2026-12-10", "2027-07-10"])
      for (const [i, at] of [liveAt(day), voteLockAt(day), dayEndsAt(day)].entries())
        for (const [key, zone] of [["pt", "America/Los_Angeles"], ["ny", "America/New_York"], ["london", "Europe/London"], ["cet", "Europe/Berlin"]] as const) {
          const s = show(at, zone);
          const expected = key === "pt" && s.day !== day ? "24:00" : `${s.time}${s.day === day ? "" : " next day"}`;
          expect(TIMES[i]![key], `${day} ${key}`).toBe(expected);
        }
  });

  test("the rules it states match the code", async () => {
    const { text } = await page(w, "/guide");
    expect(text).toContain(`${MIN_DAYS_AHEAD} to ${MAX_DAYS_AHEAD} days ahead`);
    expect(MIN_DAYS_AHEAD).toBe(2); // "until two days before it"
    expect(text).toContain(`at least ${MIN_LAUNCHES_FOR_AWARDS} products launched`);
    expect(text).toContain(`the top ${AWARD_PLACES} of the day`);
    expect(text).toContain(`For ${CORRECTION_WINDOW_MS / DAY_MS} days, Moderators can still correct`);
    expect(PRICE_CHECK_EVERY_MS).toBe(7 * DAY_MS); // "about once a week"
    expect(text).toContain(`a code that works for ${CLAIM_TTL_MS / DAY_MS} days`);
    const listing = { name: "A", category: "ai", kind: "app", platforms: ["web"], pricing_model: "free" as const, website_url: "https://a.example.test" };
    expect(text).toContain("The tagline: 70 characters");
    expect(validateListing({ ...listing, tagline: "x".repeat(70) })).toEqual({});
    expect(validateListing({ ...listing, tagline: "x".repeat(71) }).tagline).toBeDefined();
  });
});
