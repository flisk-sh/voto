import { CLAIM_TTL_MS } from "../api/claims";
import { usageAlerts } from "./alerts";
import type { JobCtx } from "./job-run";

export const JOB_ROW_DAYS = 90;

/** Every tick: expired claim codes are closed, old job rows go, and the usage alerts are checked. */
export async function housekeeping(ctx: JobCtx): Promise<void> {
  await ctx.deps.repos.listings.expireOldClaims(ctx.now - CLAIM_TTL_MS, ctx.now);
  await ctx.deps.repos.jobs.purgeOlderThan(ctx.now, JOB_ROW_DAYS);
  await ctx.deps.repos.imports.purgeOlderThan(ctx.now);
  await usageAlerts(ctx);
}
