import { type Plan, readPrices, structuredPlans } from "../adapters/ai/price-reader";
import type { ListingRow } from "../adapters/d1/types";
import { notify } from "../api/notify";
import { ptDay, weekKey } from "../domain/launch/calendar";
import { nextPriceState } from "../domain/listing/price";
import { budgetLeft, type JobCtx, once, RESERVE, UNIT_COST } from "./job-run";

export const PRICE_CHECK_EVERY_MS = 7 * 86_400_000;
export const PRICE_CHECK_BATCH = 20;
export const PRICE_READ_TRIES = 2;
export const PRICE_BACKOFF_MS = 10 * 60_000;

/** AC-19: every plan the listing names must be on the page with the same price, currency and period. Extra tiers on the page are not a change.
 * Structured data does not say how often a price is paid (it is read as monthly), so there the period is not compared: a yearly or one-time price that matches is no change. */
export function pricesDiffer(listing: Plan[], found: Plan[], source: "structured" | "ai" = "ai"): boolean {
  return listing.some((p) => !found.some((f) => f.currency === p.currency && f.amount_minor === p.amount_minor && (source === "structured" || f.billing_period === p.billing_period)));
}

async function check(ctx: JobCtx, l: ListingRow, week: string) {
  const { deps, now } = ctx;
  const state = { price_status: l.price_status, failed_price_reads: l.failed_price_reads, price_changed_on: l.price_changed_on };
  const page = await ctx.fetcher.fetchPublic(l.pricing_url!);
  if (!page.ok) {
    // a failed read: after 2 the listing shows "price not checked" until the next good read
    const next = nextPriceState(state, { outcome: "failed" }, ptDay(now));
    await deps.repos.listings.setPriceFailure(l.id, next, now);
    if (next.failed_price_reads >= PRICE_READ_TRIES) await deps.repos.listings.recordPriceCheck({ listing_id: l.id, week, outcome: "failed", source: null, found: null }, now);
    throw new Error(`pricing page not read: ${page.reason}`);
  }
  const read = deps.ai ? await readPrices(page.text, deps.ai) : (() => { const p = structuredPlans(page.text); return p.length ? { source: "structured" as const, plans: p } : null; })();
  if (!read || read.plans.length === 0) {
    // nothing could be read: no change is recorded, the check date moves on
    await deps.repos.listings.setPriceState(l.id, { ...state, failed_price_reads: 0 }, now, now);
    return;
  }
  const outcome = pricesDiffer(l.plans, read.plans, read.source) ? "changed" : "match";
  const next = nextPriceState(state, { outcome }, ptDay(now));
  await deps.repos.listings.recordPriceCheck({ listing_id: l.id, week, outcome, source: read.source, found: outcome === "changed" ? read.plans : null }, now);
  await deps.repos.listings.setPriceState(l.id, next, now, now);
  if (outcome === "changed" && l.price_status !== "changed" && l.maker_id) {
    const maker = await deps.repos.accounts.get(l.maker_id);
    if (maker) await notify(deps, maker, "price_changed", l.id, `The pricing page of ${l.name} shows a different price than your listing. Please update the listing.`, "Your Voto listing price may be out of date");
  }
  await deps.snapshots.dropListing(l.id);
}

/** Weekly: each paid listing with a pricing page, once per ISO week, 2 reads before it is shown as not checked (AC-19). */
export async function priceCheck(ctx: JobCtx): Promise<void> {
  const week = weekKey(ptDay(ctx.now));
  for (const l of await ctx.deps.repos.listings.priceDue(ctx.now - PRICE_CHECK_EVERY_MS, week, Math.min(PRICE_CHECK_BATCH, Math.max(1, Math.floor((budgetLeft(ctx) - RESERVE) / UNIT_COST))))) {
    if (ctx.fetcher.remaining() < 1 || budgetLeft(ctx) < UNIT_COST + RESERVE) return; // the shared budget is spent: the rest waits for a later tick, no partial writes
    await once(ctx, "price_check", `${l.id}:${week}`, () => check(ctx, l, week), { maxAttempts: PRICE_READ_TRIES, backoffMs: PRICE_BACKOFF_MS });
  }
}
