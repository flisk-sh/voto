import { readStars } from "../adapters/ranker/client";
import { ptDay } from "../domain/launch/calendar";
import { budgetLeft, type JobCtx, once } from "./job-run";

/** The first tick after 00:00 PT: launches go live, the day locks its listings, yesterday's sealed pages are dropped (AC-07). */
async function goLive(ctx: JobCtx, day: string) {
  const { deps } = ctx;
  await deps.repos.launches.startDay(day, ctx.now);
  // The day object's alarm used to be set by the first vote; a day with launches and no votes was revealed 30 minutes late.
  await deps.dayVotes.arm(day);
  // No cache deletes: pages are keyed by the day's version (its updated_at), which startDay just changed, and a day that is not
  // live is never cached, so an empty board cannot outlive the first tick. Deletes would reach one data center only.
}

/** What day start leaves in the invocation's quota for the jobs after it (hand-off, awards, seed, probe, housekeeping). */
export const STARS_LEAVE = 26;

/** Tries a failing repo gets (the first read and two retries after every other launch was read) before it keeps no stars. */
const REPO_TRIES = 3;
/** The job's cursor: the last launch id handled, and how many times each launch whose read failed has been tried. */
interface StarsCursor { a: string; f: Record<string, number> }
function readCursor(raw: string | null | undefined): StarsCursor {
  try {
    const j = JSON.parse(raw ?? "");
    if (j && typeof j.a === "string" && j.f && typeof j.f === "object") return { a: j.a, f: j.f };
  } catch { /* an old cursor was the bare launch id */ }
  return { a: raw ?? "", f: {} };
}

/**
 * Ranker stars as they stand at the start of the day, written once and never again (AC-10). Going live never waits for this.
 *
 * The work is bounded by the invocation's quota (free plan, 50 subrequests): one joined read of the launches that still need
 * their stars (with their repo), one outside call per launch while the quota allows, one write for all the values read, and the
 * position saved in the job's cursor, so each tick makes progress and the jobs after it are not starved (review lap 2, R2).
 *
 * One repo Ranker cannot answer for never stops the rest (review lap 3, N1): its failure is kept in the cursor with a try count,
 * the launches after it are read, and the failed ones are read again after all the others, up to 3 tries each, then they keep no
 * stars. Ranker counts as down only when every read in a tick's slice failed; then, with no progress, the tick is a failed try.
 */
async function freezeStars(ctx: JobCtx, day: string): Promise<"more" | undefined> {
  const { deps, fetcher } = ctx;
  const cur = readCursor((await deps.repos.jobs.get("stars_freeze", day))?.cursor);
  // minus the read above, the write of the values, the cursor and the closing marks
  const allowance = Math.min(fetcher.remaining(), budgetLeft(ctx) - STARS_LEAVE - 4);
  if (allowance < 1) return "more"; // nothing to spend this tick: the next one carries on
  const rows = await deps.repos.launches.starsDue(day, cur.a, allowance + 1);
  const retrying = rows.length === 0; // every launch was read once: the failed ones get their retries now
  const slice = retrying
    ? await deps.repos.launches.starsDueIds(Object.keys(cur.f).filter((id) => cur.f[id] < REPO_TRIES).slice(0, allowance))
    : rows.slice(0, allowance);
  const found: { id: string; stars: number }[] = [];
  let failed = 0;
  for (const row of slice) {
    const read = await readStars(fetcher, deps.config.rankerBase, row.source_repo);
    if (read.kind === "ok") { found.push({ id: row.id, stars: read.stars }); delete cur.f[row.id]; }
    else if (read.kind === "unavailable") { cur.f[row.id] = (cur.f[row.id] ?? 0) + 1; failed++; }
    else delete cur.f[row.id]; // untracked: Ranker does not track this repo, so the listing shows no stars; it is still done
    if (!retrying) cur.a = row.id;
  }
  if (!retrying && slice.length > 0 && failed === slice.length && found.length === 0 && slice.length === failed) {
    // Ranker looks down: nothing was read, so nothing is saved (the cursor stays) and the tick counts as a failed try
    throw new Error("Ranker unavailable");
  }
  await deps.repos.launches.setStarsFrozenMany(found, ctx.now);
  const waiting = Object.values(cur.f).some((tries) => tries < REPO_TRIES);
  if (!retrying && rows.length > allowance) {
    await deps.repos.jobs.batchDone("stars_freeze", day, JSON.stringify(cur), ctx.now); // progress: earlier failures are forgiven, the run stays open
    return "more";
  }
  if (waiting) {
    await deps.repos.jobs.batchDone("stars_freeze", day, JSON.stringify(cur), ctx.now); // the failed ones are tried again on a later tick
    return "more";
  }
  await deps.repos.launches.markStarsFrozen(day, ctx.now);
}

export async function dayStart(ctx: JobCtx): Promise<void> {
  const today = ptDay(ctx.now);
  for (const d of await ctx.deps.repos.launches.dueDays("scheduled", today)) {
    await once(ctx, "day_start", d.day, () => goLive(ctx, d.day));
  }
  // stars: every live day whose stars are not frozen yet, in day order
  for (const d of await ctx.deps.repos.launches.dueDays("live", today)) {
    if (d.stars_frozen_at === null) await once(ctx, "stars_freeze", d.day, () => freezeStars(ctx, d.day), { maxAttempts: 3 });
  }
}
