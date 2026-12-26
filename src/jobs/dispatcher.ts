import type { Deps } from "../app/deps";
import { housekeeping } from "./housekeeping";
import { budgetLeft, type JobCtx } from "./job-run";
import { jobRegistry } from "./registry";

const MIN_TO_START = 5;
export interface TickReport { ran: string[]; failed: { job: string; error: string }[]; deferred: string[]; outsideCalls: number; usage?: string; sealedLate?: string[] }

/**
 * One cron tick every 5 minutes (ADR-0009). The due work comes from D1 state, never from the clock alone, so a missed tick is
 * repaired by the next one. Jobs run one after another and share one fetcher, so one budget of outside calls covers the tick.
 * A job that throws is recorded and the rest still run. The free plan allows 50 subrequests per invocation, so a job that finds
 * the quota nearly spent is deferred to the next tick (day jobs come first and are never starved by the optional ones).
 */
export async function runTick(deps: Deps, jobs: Record<string, (ctx: JobCtx) => Promise<void>> = jobRegistry): Promise<TickReport> {
  deps.meter?.reset(); // every cron run is its own invocation with its own 50 subrequests
  const ctx: JobCtx = { deps, fetcher: deps.fetcher(), now: deps.now() };
  const report: TickReport = { ran: [], failed: [], deferred: [], outsideCalls: 0 };
  for (const [name, job] of [...Object.entries(jobs), ["housekeeping", housekeeping] as const]) {
    if (budgetLeft(ctx) < MIN_TO_START) {
      report.deferred.push(name); // not enough of the quota left: the due work is still in D1 state and the next tick picks it up
      continue;
    }
    try {
      await job(ctx);
      report.ran.push(name);
    } catch (e) {
      report.failed.push({ job: name, error: e instanceof Error ? e.message : String(e) });
    }
  }
  report.outsideCalls = ctx.fetcher.used();
  report.usage = ctx.usage;
  report.sealedLate = ctx.sealedLate;
  return report;
}
