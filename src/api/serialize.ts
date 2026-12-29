import type { CaseRow, LaunchRow, ListingRow } from "../adapters/d1/types";
import type { Deps } from "../app/deps";
import { Outcome } from "../domain/errors";
import { liveAt, ptDay } from "../domain/launch/calendar";
import { isLocked } from "../domain/launch/rules";
import { offerVisible } from "../domain/listing/offer";
import { priceSummary } from "../domain/listing/price-summary";
import { shownTagline } from "../domain/listing/tagline";
import { iso } from "./http";

export function launchBody(l: LaunchRow) {
  return { id: l.id, listing_id: l.listing_id, day: l.day, state: l.state, is_relaunch: !!l.is_relaunch, reject_reason: l.reject_reason, live_at: iso(liveAt(l.day))!, created_at: iso(l.created_at)! };
}

/** The launch that currently represents a listing: the newest one that is not rejected or pulled, else the newest. */
export function currentLaunch(launches: LaunchRow[]): LaunchRow | null {
  return launches.find((l) => l.state !== "rejected" && l.state !== "pulled") ?? launches[0] ?? null;
}

export async function listingBody(deps: Deps, l: ListingRow, launch?: LaunchRow | null) {
  const cur = launch === undefined ? currentLaunch(await deps.repos.launches.getByListing(l.id)) : launch;
  const check = await deps.repos.listings.latestPriceCheck(l.id);
  const today = ptDay(deps.now());
  const offer = l.offer_text && l.offer_ends_on ? { text: l.offer_text, ends_on: l.offer_ends_on } : null;
  return {
    id: l.id, maker_id: l.maker_id, origin: l.origin, name: l.name, tagline: shownTagline(l), website_url: l.website_url, app_store_url: l.app_store_url, logo_url: l.logo_url, picture_url: l.picture_url ?? null, description: l.description ?? null,
    category: l.category, kind: l.kind, platforms: l.platforms, pricing_model: l.pricing_model, plans: l.plans, free_trial_days: l.free_trial_days,
    offer: offerVisible({ offer }, today) ? offer : null, // AC-20
    pricing_url: l.pricing_url, refunds: l.refunds, source_repo: l.source_repo,
    stars_frozen: cur?.stars_frozen ?? null, badge_verified_at: iso(l.badge_verified_at),
    price_check: { status: l.price_status, last_checked_at: iso(l.last_price_check_at), changed_on: l.price_changed_on, found: l.price_status === "changed" ? (check?.found ?? null) : null },
    locked: cur ? isLocked({ state: cur.state as any }) : false,
    created_at: iso(l.created_at)!, updated_at: iso(l.updated_at)!,
  };
}

export function caseBody(c: CaseRow) {
  return {
    id: c.id, kind: c.kind, state: c.state, listing_id: c.listing_id, launch_id: c.launch_id, report_reason: c.report_reason, note: c.note,
    decision: c.decision, decision_reason: c.decision_reason, decided_at: iso(c.decided_at), created_at: iso(c.created_at)!,
  };
}

/** One board row: listing facts only, never a count, a rank or a voted state. */
export function launchCard(launch: LaunchRow, l: ListingRow) {
  return {
    launch_id: launch.id, listing_id: l.id, name: l.name, tagline: shownTagline(l), category: l.category, kind: l.kind, platforms: l.platforms, pricing_model: l.pricing_model,
    price_summary: priceSummary(l), logo_url: l.logo_url, picture_url: l.picture_url ?? null, stars_frozen: launch.stars_frozen,
  };
}
export const awardBody = (a: { period_kind: string; period_key: string; place: number; issued_at: number }) => ({ period_kind: a.period_kind, period_key: a.period_key, place: a.place, issued_at: iso(a.issued_at)! });

/** The results of a revealed or final day, in rank order, with a cursor over launch ids. Pulled launches carry no rank and are left out. */
export async function dayResultsBody(deps: Deps, day: string, q: { after?: string | null; limit?: number } = {}) {
  const d = await deps.repos.launches.getDay(day);
  if (!d) throw new Outcome("resource.not_found");
  if (d.state !== "revealed" && d.state !== "final") throw new Outcome("day.sealed");
  const ranked = await deps.repos.launches.resultCards(day); // one round trip: results, launches, listings, plans, awards
  const limit = Math.min(100, Math.max(1, q.limit ?? 20));
  const at = q.after ? ranked.findIndex((r) => r.result.launch_id === q.after) : -1;
  if (q.after && at < 0) throw new Outcome("validation.failed", { fields: { after: "That page marker is not valid." } }); // an unknown cursor is an error, not page 1 (review minor 48)
  const start = at + 1;
  const slice = ranked.slice(start, start + limit);
  const items = slice.map((r) => ({ rank: r.result.rank!, score: Math.round(r.result.score), launch: launchCard(r.launch, r.listing), awards: r.awards.map(awardBody) }));
  return {
    day, state: d.state, revealed_at: iso(d.revealed_at)!, corrected_at: iso(d.corrected_at), correction_note: d.correction_note, final_at: iso(d.final_at),
    items, has_next: start + limit < ranked.length, has_prev: start > 0, next_cursor: start + limit < ranked.length ? (slice.at(-1)?.result.launch_id ?? null) : null,
  };
}
