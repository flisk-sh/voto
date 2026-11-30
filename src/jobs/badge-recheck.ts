import type { ListingRow } from "../adapters/d1/types";
import { pageHasBadge } from "../api/badge";
import { ptDay, weekKey } from "../domain/launch/calendar";
import { budgetLeft, type JobCtx, once, RESERVE, UNIT_COST } from "./job-run";

export const BADGE_BATCH = 20;
export const BADGE_READ_TRIES = 2;
export const BADGE_BACKOFF_MS = 10 * 60_000;

async function recheck(ctx: JobCtx, l: ListingRow) {
  const page = await ctx.fetcher.fetchPublic(l.website_url!);
  // a site that is down is not proof that the badge is gone: the verification stays and the read counts as a failed try
  if (!page.ok) throw new Error(`site not read: ${page.reason}`);
  if (!pageHasBadge(page.text, l.id)) {
    await ctx.deps.repos.listings.setBadgeVerified(l.id, null, ctx.now);
    await ctx.deps.snapshots.dropListing(l.id);
  }
}

/** Weekly (AC-27): a verified listing keeps its mark only while the badge is still on its own site. */
export async function badgeRecheck(ctx: JobCtx): Promise<void> {
  const week = weekKey(ptDay(ctx.now));
  for (const l of await ctx.deps.repos.listings.badgeRecheckDue(week, Math.min(BADGE_BATCH, Math.max(1, Math.floor((budgetLeft(ctx) - RESERVE) / UNIT_COST))))) {
    if (ctx.fetcher.remaining() < 1 || budgetLeft(ctx) < UNIT_COST + RESERVE) return;
    await once(ctx, "badge_recheck", `${l.id}:${week}`, () => recheck(ctx, l), { maxAttempts: BADGE_READ_TRIES, backoffMs: BADGE_BACKOFF_MS });
  }
}
