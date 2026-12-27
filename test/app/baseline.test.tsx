// A markup baseline for the main screens (test plan, visual-regression tier). It is a snapshot of the HTML a browser receives, with the
// generated class names removed, so a change to what a screen says or contains shows up in review. It does not compare pixels; it does not
// check any layout width: the 320 and 375 px layouts have not been checked in a real browser by this test.
import { describe, expect, test } from "bun:test";
import type { Me } from "../../src/app/context";
import { badgeSvg } from "../../src/app/lib/badge-svg";
import { type BoardData, BoardView } from "../../src/app/routes/board";
import { type DayResultsData, ResultsView } from "../../src/app/routes/dayResults";
import { type ListingData, ListingView } from "../../src/app/routes/listing";
import { MyLaunchesView } from "../../src/app/routes/myLaunches";
import { html } from "../support/render";

const card = (n: number) => ({ launch_id: `l${n}`, listing_id: `p${n}`, name: `Product ${n}`, tagline: `Tagline ${n}`, category: "tools", kind: "software", platforms: ["web", "ios"], pricing_model: "free", price_summary: "Free", logo_url: null });
const board: BoardData = { day: "2026-12-10", sealed: true, vote_lock_at: "2026-12-11T05:59:00.000Z", next_day_starts_at: "2026-12-11T08:01:00.000Z", launches: [card(1), card(2)] };
const me: Me = { account: { id: "a1", provider: "github", display_name: "Ada", avatar_url: null, state: "active" }, unread_notices: 0, is_moderator: false };
// Date wording comes from the platform's ICU: macOS writes "Dec 9, 2026 at 12:00 AM", Linux CI "Dec 9, 2026, 12:00 AM". One form for both.
const sameDateWording = (h: string) => h.replace(/(\d{4}) at (\d{1,2}:\d{2})/g, "$1, $2");
const bare = (h: string) => sameDateWording(h.replace(/ class="[^"]*"/g, "").replace(/ style="[^"]*"/g, "").replace(/></g, ">\n<"));

const listing: ListingData = {
  id: "p1", maker_id: "m1", origin: "maker", name: "Test Product", tagline: "A small tool", website_url: "https://example.test/path", app_store_url: null, logo_url: null,
  category: "tools", kind: "software", platforms: ["web"], pricing_model: "paid", free_trial_days: 14, refunds: "30 days", pricing_url: "https://example.test/pricing",
  plans: [{ name: "Pro", amount_minor: 900, currency: "USD", billing_period: "month" }], offer: null, source_repo: null, stars_frozen: null,
  price_check: { status: "ok", last_checked_at: "2026-12-09T04:00:00.000Z", changed_on: null, found: null },
};

describe("markup baseline", () => {
  test("SCR-03 listing, a voter, the launch is live", () =>
    expect(bare(html(<ListingView state="default" me={me} listing={listing} mentions={[]} launch={{ id: "l1", day: "2026-12-10", state: "live" }} voted={false} result={null} />))).toMatchSnapshot());
  test("SCR-01 board, a visitor", () => expect(bare(html(<BoardView state="default" me={null} board={board} voted={[]} locked={false} />))).toMatchSnapshot());
  test("SCR-01 board, a voter who voted, after the lock", () => expect(bare(html(<BoardView state="default" me={me} board={board} voted={["l1"]} locked />))).toMatchSnapshot());
  test("SCR-07 my launches", () =>
    expect(bare(html(<MyLaunchesView state="default" me={me} rows={[{ id: "l1", listing_id: "p1", day: "2026-12-20", state: "scheduled", is_relaunch: false, reject_reason: null, listing_name: "Acme" }]} />))).toMatchSnapshot());
  const result: DayResultsData = {
    day: "2026-12-08", state: "final", revealed_at: "2026-12-09T08:00:00.000Z", corrected_at: "2026-12-10T10:00:00.000Z", correction_note: "One account was a bot.", final_at: "2026-12-12T08:00:00.000Z", has_next: false,
    items: [1, 2].map((n) => ({ rank: n, score: 40 - n, launch: card(n), awards: n === 1 ? [{ period_kind: "day" as const, period_key: "2026-12-08", place: 1, issued_at: "2026-12-12T08:00:00.000Z" }] : [] })),
  };
  test("SCR-02 results, a corrected final day with an award", () => expect(bare(html(<ResultsView me={null} results={result} />))).toMatchSnapshot());
  test("the badge image, sealed and revealed with an award", () => {
    expect(badgeSvg({ small: "Launching today on" })).toMatchSnapshot();
    expect(badgeSvg({ small: "Voto award, Dec 8, 2026", big: "#1 of the day", award: true })).toMatchSnapshot();
  });
});
