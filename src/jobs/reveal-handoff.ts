import { dayEndsAt, ptDay } from "../domain/launch/calendar";
import { ownerAlert, revealLate } from "./alerts";
import { type JobCtx, NotYet, once } from "./job-run";

export const REARM_AFTER_MS = 30 * 60_000; // earlier than events.md's 01:00 PT so the re-arm has time to work before the job is dead
export const HANDOFF_MAX_TICKS = 12;

/**
 * The reveal itself runs in the day's alarm and writes the results, the day and the launches in one batch (T9). This job checks it
 * happened, and when the day is still unscored after its end it re-arms the alarm.
 */
export async function revealHandoff(ctx: JobCtx): Promise<void> {
  const { deps, now } = ctx;
  const today = ptDay(now);
  // every day that has ended and is still live, plus revealed days whose hand-off is not done
  const days = [...(await deps.repos.launches.dueDays("live", today)), ...(await deps.repos.launches.dueDays("revealed", today))].filter((d) => now >= dayEndsAt(d.day));
  for (const d of days) {
    await once(ctx, "reveal_handoff", d.day, async () => {
      const row = await deps.repos.launches.getDay(d.day);
      if (row && (row.state === "revealed" || row.state === "final")) {
        return; // the reveal changed the day's version, so no cached page of the sealed day can be served any more
      }
      if (revealLate(d.day, now)) await ownerAlert(ctx, `reveal:${d.day}`, `Voto: reveal for ${d.day} not finished`, `The day ended at 24:00 PT and is still unscored. The board stays sealed.`);
      if (now >= dayEndsAt(d.day) + REARM_AFTER_MS) await deps.dayVotes.rearm(d.day);
      throw new NotYet(`day ${d.day} is not scored yet`);
    }, {
      maxAttempts: HANDOFF_MAX_TICKS,
      onDead: (error) => ownerAlert(ctx, `reveal-dead:${d.day}`, `Voto: reveal for ${d.day} gave up`, `Still unscored after ${HANDOFF_MAX_TICKS} ticks: ${error}. The board stays sealed, which is the safe failure.`).then(() => {}),
    });
  }
}
