import { dayEndsAt, ptDay } from "../domain/launch/calendar";
import { ownerAlert, revealLate } from "./alerts";
import { type JobCtx, NotYet, once } from "./job-run";

/** The day's own alarm gets this long before the hand-off scores the day itself. */
export const REARM_AFTER_MS = 5 * 60_000;
/** After this many tries the owner is told once more, and the tries go on more slowly. */
export const HANDOFF_ALERT_TRIES = 12;
const SLOW_RETRY_MS = 60 * 60_000;

/**
 * The reveal itself runs in the day's alarm and writes the results, the day and the launches in one batch (T9). This job checks it
 * happened, and when the day is still unscored after its end it asks the day to score itself now. It never gives a day up: a cause that
 * is fixed later (a missing secret, say) lets the day open by itself within the hour. Why a day failed is in the job row and the tick's answer.
 */
export async function revealHandoff(ctx: JobCtx): Promise<void> {
  const { deps, now } = ctx;
  const today = ptDay(now);
  const { jobs, launches } = deps.repos;
  // every day that has ended and is still live, plus revealed days whose hand-off is not done
  const days = [...(await launches.dueDays("live", today)), ...(await launches.dueDays("revealed", today))].filter((d) => now >= dayEndsAt(d.day));
  const late: { day: string; reason: string; tries: number }[] = [];
  const reasons: string[] = [];
  for (const d of days) {
    const row = await jobs.get("reveal_handoff", d.day);
    if (row?.state === "dead") await jobs.batchDone("reveal_handoff", d.day, null, now); // given up before this job stopped giving up
    if (row?.state === "failed" && row.attempts >= HANDOFF_ALERT_TRIES && now < row.updated_at + SLOW_RETRY_MS) {
      reasons.push(`${d.day}: ${row.last_error}`);
      continue;
    }
    const revealed = async () => { const state = (await launches.getDay(d.day))?.state; return state === "revealed" || state === "final"; };
    let reason = `day ${d.day} is not scored yet`;
    const state = await once(ctx, "reveal_handoff", d.day, async () => {
      if (await revealed()) return; // the reveal changed the day's version, so no cached page of the sealed day can be served any more
      if (now >= dayEndsAt(d.day) + REARM_AFTER_MS) {
        const { error } = await deps.dayVotes.rearm(d.day).catch((e: unknown) => ({ error: e instanceof Error ? e.message || e.name : String(e) }));
        if (!error && (await revealed())) return;
        if (error) reason = error;
      }
      throw new NotYet(reason);
    }, { maxAttempts: Number.MAX_SAFE_INTEGER });
    if (state !== "failed") continue;
    reasons.push(`${d.day}: ${reason}`);
    late.push({ day: d.day, reason, tries: (row?.attempts ?? 0) + 1 });
  }
  if (reasons.length) ctx.sealedLate = reasons;
  for (const { day, reason, tries } of late) {
    // The alerts come after the try: an email that cannot be sent must never stop a day, or the days after it, from being scored.
    if (revealLate(day, now)) await ownerAlert(ctx, `reveal:${day}`, `Voto: reveal for ${day} not finished`, `The day ended at 24:00 PT and is still unscored: ${reason}. The board stays sealed.`);
    if (tries >= HANDOFF_ALERT_TRIES) await ownerAlert(ctx, `reveal-dead:${day}`, `Voto: reveal for ${day} keeps failing`, `Still unscored after ${HANDOFF_ALERT_TRIES} tries: ${reason}. The board stays sealed, which is the safe failure. It is tried again every hour and opens by itself once the cause is fixed.`);
  }
}
