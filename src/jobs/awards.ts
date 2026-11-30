import type { Deps } from "../app/deps";
import { addDays, ptDay } from "../domain/launch/calendar";
import { monthOf, type Period, weekOf } from "../domain/launch/periods";
import { canCorrect } from "../domain/moderation/correction";
import { rankLaunches } from "../domain/trust/rank";
import { budgetLeft, type JobCtx, once } from "./job-run";

export const MIN_LAUNCHES_FOR_AWARDS = 10;
export const AWARD_PLACES = 3;

/** What the jobs after awards (seed, probe, housekeeping) need left in the invocation's quota. */
export const AWARDS_LEAVE = 16;
/** One period or day of awards: the job rows (3), the results read, the award write. */
const UNIT = 6;
/** How far back finished weeks and months are still looked at. */
export const PERIOD_LOOKBACK_DAYS = 70;
const DONE_ROWS_MS = 85 * 86_400_000; // job rows are purged after 90 days (housekeeping)

/**
 * Award the top 3 of a set of scored launches: by score, ties to the earlier submission. False below 10 launches (AC-28).
 * One write for all three awards, and one cache delete per winner (its badge): the old ten deletes per award were nine keys nobody
 * ever wrote. A delete reaches one data center only; the badge snapshot lives 5 minutes and the day pages are keyed by their
 * version, so nothing here has to reach every data center (review lap 2, R3).
 */
async function issue(ctx: JobCtx, kind: "day" | "week" | "month", key: string, rows: { launch_id: string; score: number; created_at: number; listing_id: string }[]) {
  if (rows.length < MIN_LAUNCHES_FOR_AWARDS) return;
  const order = rankLaunches(rows.map((r) => ({ launch_id: r.launch_id, score: r.score, submitted_at: r.created_at }))).slice(0, AWARD_PLACES);
  // the unique key (kind, key, place) makes a rerun a no-op; the award carries the time it was earned
  const issued = await ctx.deps.repos.launches.issueAwards(order.map((o, i) => ({ period_kind: kind, period_key: key, place: i + 1, launch_id: o.launch_id })), ctx.now);
  if (issued) for (const o of order) await ctx.deps.snapshots.dropBadge(rows.find((r) => r.launch_id === o.launch_id)!.listing_id); // the badge now shows the award
}

/**
 * After a day's correction window: the day becomes final and gets its awards; a finished week or month gets its own (AC-28).
 * A finished period is remembered in its job row, and one read of those rows (not two queries per period) tells a tick what to skip,
 * so a tick with nothing to do costs 3 queries however long the history is, and a first run over 70 days of history works
 * through the periods across ticks within the quota.
 */
export async function awards(ctx: JobCtx): Promise<void> {
  const { repos } = ctx.deps;
  const today = ptDay(ctx.now);
  const room = () => budgetLeft(ctx) >= UNIT + AWARDS_LEAVE;
  for (const d of await repos.launches.dueDays("revealed", today)) {
    if (canCorrect(d.revealed_at, ctx.now)) continue;
    if (!room()) return;
    await once(ctx, "awards", d.day, async () => {
      await repos.launches.finalizeDay(d.day, ctx.now);
      await issue(ctx, "day", d.day, await repos.launches.resultsBetween(d.day, d.day));
    });
  }
  const from = addDays(today, -PERIOD_LOOKBACK_DAYS);
  const days = await repos.launches.daysBetween(addDays(from, -31), today); // a month that starts before the window still needs all its days
  const periods = new Map<string, Period>();
  for (const d of days) if (d.state === "final" && d.day >= from) for (const p of [weekOf(d.day), monthOf(d.day)]) periods.set(`${p.kind}:${p.key}`, p);
  if (!periods.size) return;
  const done = await repos.jobs.doneKeys("awards", "%:%", ctx.now - DONE_ROWS_MS);
  for (const [key, p] of periods) {
    if (done.has(key) || today <= p.last) continue; // finished already, or the period is still running
    if (days.some((d) => d.day >= p.first && d.day <= p.last && d.state !== "final")) continue; // a day is not past its correction window
    if (!room()) return;
    await once(ctx, "awards", key, async () => issue(ctx, p.kind, p.key, await repos.launches.resultsBetween(p.first, p.last)));
  }
}

/**
 * A ban or a restored appeal changed the ranks of a day: the awards of that day, its week and its month are set again from the
 * current ranks, so a place left by a pulled launch goes to the next launch and a restored launch gets its place back (AC-18,
 * AC-28; review lap 2, R27). Which periods: every one the awards job has already finished or that holds awards, not only the ones
 * with award rows left, so a period that fell below 10 launches and rose again gets its awards back (review lap 3, N2). A place
 * that does not change hands keeps its date; a period that had none left takes the date its awards job finished (N12).
 */
export async function reissueAwards(deps: Deps, day: string, now: number): Promise<void> {
  const week = weekOf(day);
  const month = monthOf(day);
  const periods = new Map<string, { kind: "day" | "week" | "month"; key: string; first: string; last: string }>();
  for (const p of [{ kind: "day" as const, key: day, first: day, last: day }, { kind: "week" as const, key: week.key, first: week.first, last: week.last }, { kind: "month" as const, key: month.key, first: month.first, last: month.last }]) {
    const jobKey = p.kind === "day" ? p.key : `${p.kind}:${p.key}`;
    periods.set(`${p.kind}:${p.key}`, p);
    if ((await deps.repos.jobs.get("awards", jobKey))?.state !== "done" && !(await deps.repos.launches.awardsOf(p.kind, p.key)).length) periods.delete(`${p.kind}:${p.key}`); // never awarded: the job will do it
  }
  for (const p of periods.values()) {
    const old = await deps.repos.launches.awardsOf(p.kind, p.key);
    const jobRow = await deps.repos.jobs.get("awards", p.kind === "day" ? p.key : `${p.kind}:${p.key}`);
    const rows = await deps.repos.launches.resultsBetween(p.first, p.last);
    const order = rows.length < MIN_LAUNCHES_FOR_AWARDS ? [] : rankLaunches(rows.map((r) => ({ launch_id: r.launch_id, score: r.score, submitted_at: r.created_at }))).slice(0, AWARD_PLACES);
    const original = old.length ? undefined : jobRow?.updated_at ?? now;
    const list = order.map((o, i) => ({ place: i + 1, launch_id: o.launch_id, issued_at: old.find((a) => a.place === i + 1 && a.launch_id === o.launch_id)?.issued_at ?? original ?? now }));
    await deps.repos.launches.replaceAwards(p.kind, p.key, list);
    for (const id of new Set([...old.map((a) => a.launch_id), ...list.map((a) => a.launch_id)])) {
      const listing = rows.find((r) => r.launch_id === id)?.listing_id ?? (await deps.repos.launches.get(id))?.listing_id;
      if (listing) await deps.snapshots.dropBadge(listing); // the badge shows the award
    }
  }
}
