// What the 2026-11-30 dogfood pass found on voto.flisk.si, each held by a test (dogfood-output/report.md in the session).
import { describe, expect, test } from "bun:test";
import { fitTagline } from "../../src/api/import/extract";
import { namesProduct } from "../../src/app/loaders";
import { repoLabel } from "../../src/app/routes/listing";
import { signInWords } from "../../src/app/routes/signIn";
import { page } from "../support/render";
import { createWorld } from "../support/world";

describe("dogfood 2026-11-30", () => {
  test("ISSUE-001: a past day with no launches is an empty results page, not a 404", async () => {
    const w = createWorld();
    const p = await page(w, "/days/2026-12-09");
    expect(p.status).toBe(200);
    expect(p.text).toContain("No launches on this day");
    expect((await page(w, "/days/not-a-day")).status).toBe(404);
    expect((await page(w, "/days/2026-12-20")).status).toBe(404); // a day still ahead is not a past day
  });
  test("ISSUE-002: the phone menu is a MobileNav drawer, not content under main", async () => {
    const src = await Bun.file("src/app/components/page.tsx").text();
    expect(src).toMatch(/content: \(\s*\/?\/?[^\n]*\n?\s*<MobileNav/);
  });
  test("ISSUE-003: the sign-in card says what the person came to do", () => {
    expect(signInWords("/submit").title).toBe("Sign in to launch your product");
    expect(signInWords("/me/launches").title).toBe("Sign in to continue");
    expect(signInWords("/?vote=x").title).toBe("Sign in to vote");
    expect(signInWords(undefined).title).toBe("Sign in to vote");
  });
  test("ISSUE-004: opening the notices page marks them read, so the badge clears", async () => {
    const w = createWorld();
    const v = await w.signIn();
    await w.repos.notices.add({ account_id: v.account.id, kind: "claimed", subject_id: null, body: "You are now the Maker of X." }, w.clock.now);
    expect((await w.repos.notices.unread(v.account.id)).length).toBe(1);
    const p = await page(w, "/me/notice", v.cookie);
    expect(p.text).toContain("You are now the Maker of X.");
    expect(p.text).not.toContain("1 new");
    expect((await w.repos.notices.unread(v.account.id)).length).toBe(0);
  });
  test("ISSUE-005: a mention must name the product as a word", () => {
    expect(namesProduct({ title: "NSA Official Positively Compares Metadata Searches To Stop And Frisk", url: "https://news.ycombinator.com/item?id=1" }, "Flisk CLI")).toBe(false);
    expect(namesProduct({ title: "Show HN: Flisk CLI runs your whole stack", url: "https://news.ycombinator.com/item?id=2" }, "Flisk CLI")).toBe(true);
    expect(namesProduct({ title: null, url: "https://github.com/flisk-sh/flisk-cli" }, "Flisk CLI")).toBe(true);
    expect(namesProduct({ title: "Flisking around", url: "https://x.test" }, "Flisk")).toBe(false);
  });
  test("ISSUE-006: an imported tagline is cut at a whole word, with an ellipsis", () => {
    const t = fitTagline("Run your whole multi-service app locally with one command. An MCP server too.");
    expect(t.length).toBeLessThanOrEqual(70);
    expect(t).toBe("Run your whole multi-service app locally with one command. An MCP…");
    expect(fitTagline("Short and sweet.")).toBe("Short and sweet.");
  });
  test("ISSUE-007: a repo link reads owner/name", () => {
    expect(repoLabel("https://github.com/flisk-sh/flisk-cli")).toBe("flisk-sh/flisk-cli");
    expect(repoLabel("https://github.com/flisk-sh/flisk-cli.git")).toBe("flisk-sh/flisk-cli");
    expect(repoLabel("https://example.com/")).toBe("example.com");
  });
});
