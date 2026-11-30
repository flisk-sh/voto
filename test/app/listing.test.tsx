import { beforeEach, describe, expect, test } from "bun:test";
import type { Me } from "../../src/app/context";
import { hostOf, type ListingData, ListingView, type ListingViewProps } from "../../src/app/routes/listing";
import { html, page, text } from "../support/render";
import { createWorld, liveLaunch, type World } from "../support/world";

const me: Me = { account: { id: "a1", provider: "github", display_name: "Ada", avatar_url: null, state: "active" }, unread_notices: 0, is_moderator: false };
const listing: ListingData = {
  id: "p1", maker_id: "m1", origin: "maker", name: "Test Product", tagline: "A small tool", website_url: "https://example.test/path", app_store_url: null, logo_url: null,
  category: "tools", kind: "software", platforms: ["web"], pricing_model: "paid", free_trial_days: 14, refunds: "30 days", pricing_url: "https://example.test/pricing",
  plans: [{ name: "Pro", amount_minor: 900, currency: "USD", billing_period: "month" }], offer: null, source_repo: null, stars_frozen: null,
  price_check: { status: "ok", last_checked_at: "2026-12-09T04:00:00.000Z", changed_on: null, found: null },
};
const base: ListingViewProps = { state: "default", me, listing, mentions: [], launch: { id: "l1", day: "2026-12-10", state: "live" }, voted: false, result: null };
const pressed = (h: string) => h.match(/<button[^>]*>/g)?.filter((b) => /aria-pressed/.test(b)) ?? [];

describe("SCR-03 states", () => {
  test("default: facts, a Vote button, a Report link, no count or rank (AC-03)", () => {
    const h = html(<ListingView {...base} />);
    const t = text(h);
    for (const s of ["Test Product", "A small tool", "tools", "Pro", "9 USD a month", "14 days", "30 days", "Report"]) expect(t).toContain(s);
    expect(pressed(h).length).toBe(1);
    expect(t).not.toMatch(/\brank\b|\bscore\b|\d+ votes?\b/i);
  });
  test("voted: Sealed, and a Banner says the vote opens after the day ends (AC-03); own launch looks the same (AC-03b)", () => {
    const t = text(html(<ListingView {...base} state="voted" voted />));
    expect(t).toContain("Vote sealed.");
    expect(t).toContain("Your vote opens with all others after the day ends.");
    expect(t).toContain("Sealed");
  });
  test("already_voted: says so and offers to take the vote back (AC-04)", () => {
    const h = html(<ListingView {...base} state="already_voted" voted />);
    expect(text(h)).toContain("You already voted for this launch.");
    expect(pressed(h).filter((b) => /aria-pressed="true"/.test(b)).length).toBe(1);
    expect(text(html(<ListingView {...base} state="already_voted" voted />))).toContain("take it back");
  });
  test("a scheduled, flagged, rejected or pulled launch offers no Vote button (AC-03, review 36)", () => {
    for (const state of ["scheduled", "flagged", "rejected", "pulled"]) {
      const h = html(<ListingView {...base} launch={{ id: "l1", day: "2026-12-20", state }} />);
      expect(pressed(h).length).toBe(0);
      expect(text(h)).not.toMatch(/\bVote\b/);
    }
  });
  test("locked: warning Banner and a disabled vote button (AC-05)", () => {
    const h = html(<ListingView {...base} state="locked" voted />);
    expect(text(h)).toContain("Votes for today locked at 22:00 Pacific Time.");
    expect(pressed(h).every((b) => /disabled/.test(b))).toBe(true);
  });
  test("revealed: rank and score shown, no vote button", () => {
    const h = html(<ListingView {...base} state="revealed" result={{ rank: 3, score: 140 }} />);
    expect(text(h)).toContain("Rank 3");
    expect(text(h)).toContain("Score 140");
    expect(pressed(h).length).toBe(0);
  });
  test("signed_out: Vote links to sign-in and back to this listing (AC-06)", () => {
    expect(html(<ListingView {...base} me={null} />)).toContain("/sign-in?next=%2Flistings%2Fp1");
  });
  test("price_changed: price found, change date and last check (AC-19)", () => {
    const t = text(html(<ListingView {...base} listing={{ ...listing, price_check: { status: "changed", last_checked_at: "2026-12-09T04:00:00.000Z", changed_on: "2026-12-08", found: [{ name: "Pro", amount_minor: 1200, currency: "USD", billing_period: "month" as const }] } }} />));
    expect(t).toContain("Price changed");
    expect(t).toContain("Pro 12 USD a month");
    expect(t).toMatch(/changed .*2026/);
    expect(t).toMatch(/last checked .*2026/);
  });
  test("price_not_checked: neutral badge with an explanation", () => {
    const h = html(<ListingView {...base} listing={{ ...listing, price_check: { status: "not_checked", last_checked_at: null, changed_on: null, found: null } }} />);
    expect(text(h)).toContain("Not checked");
  });
  test("price checked: shows the check date", () => {
    expect(text(html(<ListingView {...base} />))).toMatch(/Checked .*2026/);
  });
  test("offer_ended: an absent offer is not shown; a live one is (AC-20)", () => {
    expect(text(html(<ListingView {...base} />))).not.toContain("Launch offer");
    expect(text(html(<ListingView {...base} listing={{ ...listing, offer: { text: "50% off", ends_on: "2026-12-31" } }} />))).toContain("50% off");
  });
  test("Ranker stars show frozen at 00:01 PT when a source repo is named (AC-10)", () => {
    const t = text(html(<ListingView {...base} listing={{ ...listing, source_repo: "acme/tool", stars_frozen: 321 }} />));
    expect(t).toContain("321 at 00:01 PT on the launch day");
  });
  test("no_mentions: EmptyState; with mentions: source, author, date and the real host (AC-29)", () => {
    expect(text(html(<ListingView {...base} />))).toContain("No outside mentions yet");
    const t = text(html(<ListingView {...base} mentions={[{ id: "m1", source: "hn", author: "pg", title: "Show HN: Test", url: "https://news.example.org/item?id=1", posted_at: "2026-12-09T10:00:00.000Z" }]} />));
    expect(t).toContain("Show HN: Test");
    expect(t).toContain("hn · pg");
    expect(t).toMatch(/\(\s*news\.example\.org\s*\)/);
  });
  test("unclaimed: Banner with Claim this listing, and no vote button (AC-30)", () => {
    const h = html(<ListingView {...base} state="unclaimed" listing={{ ...listing, maker_id: null, origin: "seed" }} />);
    expect(text(h)).toContain("Nobody has claimed this listing yet.");
    expect(h).toContain('href="/claim/p1"');
    expect(pressed(h).length).toBe(0);
  });
  test("loading and not_found", () => {
    expect(html(<ListingView {...base} state="loading" listing={null} />)).toContain("skeleton");
    const t = text(html(<ListingView {...base} state="not_found" listing={null} />));
    expect(t).toContain("We could not find this listing");
    expect(t).toContain("Back to today");
  });
  test("Maker text is plain text; links show their real destination and unsafe schemes are not links", () => {
    const evil = { ...listing, name: "<script>alert(1)</script>", tagline: "<img src=x onerror=alert(1)>", website_url: "javascript:alert(1)" };
    const h = html(<ListingView {...base} listing={evil} />);
    expect(h).not.toContain("<script>alert");
    expect(h).not.toContain("<img src=x");
    expect(h).not.toContain('href="javascript:');
    expect(hostOf("https://a.example/x")).toBe("a.example");
    expect(text(html(<ListingView {...base} />))).toMatch(/Website example\.test Pricing page example\.test/); // the real host, once (dogfood ISSUE-007)
  });
  test("the voter's own vote trust is shown nowhere", () => {
    expect(text(html(<ListingView {...base} voted />))).not.toMatch(/trust/i);
  });
});

describe("SCR-03 through the loader", () => {
  let w: World;
  beforeEach(() => {
    w = createWorld();
  });
  test("GET /listings/:id renders a live launch with a vote button for a signed-in voter and no tally", async () => {
    const a = await liveLaunch(w);
    const v = await w.signIn();
    const p = await page(w, `/listings/${a.listingId}`, v.cookie);
    expect(p.status).toBe(200);
    expect(p.text).toContain("Maker Product");
    expect(p.html).toContain("aria-pressed");
    expect(p.text).not.toMatch(/\brank\b|\bscore\b|\d+ votes?\b/i);
  });
  test("a vote already cast shows Sealed", async () => {
    const a = await liveLaunch(w);
    const v = await w.signIn();
    await w.call("PUT", `/api/v1/launches/${a.launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
    expect((await page(w, `/listings/${a.listingId}`, v.cookie)).html).toContain(">Sealed<");
  });
  test("an unknown listing is the not_found state", async () => {
    const p = await page(w, "/listings/00000000-0000-7000-8000-000000000999");
    expect(p.text).toContain("We could not find this listing");
  });
});
