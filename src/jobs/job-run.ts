import type { GuardedFetcher } from "../adapters/fetcher/guarded-fetch";
import type { Deps } from "../app/deps";

/** What every job gets in one dispatcher tick: the deps, the one shared fetcher (and so one outside-call budget) and the tick's time. */
export interface JobCtx {
  deps: Deps;
  fetcher: GuardedFetcher;
  now: number;
  /** What the usage check found this tick, shown in the tick answer so a broken Cloudflare query is visible without an inbox: "off", "ok" or "failed: <reason>". */
  usage?: string;
  /** Ended days that are still sealed, each with the reason, shown in the tick answer. */
  sealedLate?: string[];
}
/** Subrequests left in this invocation (free plan: 50 shared by D1, cache and outside fetches). Unlimited when nothing is metered. */
export const budgetLeft = (ctx: JobCtx): number => ctx.deps.meter?.left() ?? Number.POSITIVE_INFINITY;
/** One unit of work in a loop (a once() of 3 queries, a few writes, one or two outside fetches) needs about this many. */
export const UNIT_COST = 9;
/** The optional jobs leave this much for housekeeping, which runs last. */
export const RESERVE = 6;

export type TickJob = (ctx: JobCtx) => Promise<void>;

/** A job that is not ready yet (for example a day not scored): retried on the next tick, counted as an attempt. */
export class NotYet extends Error {}

export type RunState = "done" | "more" | "skipped" | "failed" | "dead";

/**
 * Runs `fn` once per (job, key). A done or dead key is skipped, so a rerun does nothing. A failure keeps its error and is
 * retried on a later tick until `maxAttempts`, then the key is dead and `onDead` runs.
 */
export async function once(
  ctx: JobCtx, job: string, key: string, fn: () => Promise<unknown>,
  opts: { maxAttempts?: number; backoffMs?: number; onDead?: (error: string) => Promise<void> } = {},
): Promise<RunState> {
  const jobs = ctx.deps.repos.jobs;
  if (opts.backoffMs) {
    // a failed key waits longer after each failure before its next try
    const row = await jobs.get(job, key);
    if (row?.state === "failed" && ctx.now < row.updated_at + opts.backoffMs * row.attempts) return "skipped";
  }
  if ((await jobs.begin(job, key, ctx.now)) === "skip") return "skipped";
  try {
    // "more": a long job did one batch and stays open for the next tick
    if ((await fn()) === "more") return "more";
    await jobs.finish(job, key, ctx.now);
    return "done";
  } catch (e) {
    const message = e instanceof Error ? e.message || e.constructor.name : String(e);
    await jobs.fail(job, key, message, ctx.now, opts.maxAttempts ?? 5);
    const row = await jobs.get(job, key);
    if (row?.state === "dead") {
      await opts.onDead?.(message);
      return "dead";
    }
    return "failed";
  }
}
