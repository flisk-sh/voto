import { dayEndsAt, ptDay } from "../domain/launch/calendar";
import { weekOf } from "../domain/launch/periods";
import type { JobCtx } from "./job-run";

export const REVEAL_ALERT_AFTER_MS = 15 * 60_000;
export const REQUEST_ALERT_AT = 80_000;
export const REQUEST_ALERT_PT_HOUR = 18;
export const D1_READ_ALERT_AT = 4_000_000;

/** One email to the owner per alert key. The sent mark lives in `job_run` so a later tick does not send it again. */
export async function ownerAlert(ctx: JobCtx, key: string, subject: string, body: string, job: "reveal_handoff" | "seal_probe" = "reveal_handoff"): Promise<boolean> {
  const { deps } = ctx;
  if ((await deps.repos.jobs.begin(job, `alert:${key}`, ctx.now)) === "skip") return false;
  if (!deps.config.ownerEmail) {
    // An alert nobody can receive is not "sent": fail loudly, leave it unmarked, and send it once the address is set.
    await deps.repos.jobs.fail(job, `alert:${key}`, "OWNER_EMAIL is not set", ctx.now, 1000);
    throw new Error(`OWNER_EMAIL is not set: the owner alert "${subject}" cannot be sent`);
  }
  const res = await deps.sendMail({ to: deps.config.ownerEmail, kind: "ops_alert", subject, body });
  if (!res.sent) {
    await deps.repos.jobs.fail(job, `alert:${key}`, "alert email not sent", ctx.now, 1000); // tried again next tick
    return false;
  }
  await deps.repos.jobs.finish(job, `alert:${key}`, ctx.now);
  return true;
}

/** Reveal not finished 15 minutes after 24:00 PT. */
export const revealLate = (day: string, now: number) => now >= dayEndsAt(day) + REVEAL_ALERT_AFTER_MS;

/** Requests over 80,000 by 18:00 PT, D1 reads over 4 million in a day. Needs a usage source; without one nothing is measured. */
export async function usageAlerts(ctx: JobCtx): Promise<void> {
  const usage = ctx.deps.usage;
  if (!usage) {
    ctx.usage = "off";
    // Loud, not silent: say so once a week, and say what to do by hand (runbook, "Usage numbers").
    const week = weekOf(ptDay(ctx.now)).key;
    await ownerAlert(
      ctx,
      `usage-off:${week}`,
      "Voto: usage alerts are off",
      "No Cloudflare analytics token is set, so Voto cannot watch its own request and D1 numbers. Read them by hand from the Cloudflare dashboard (Workers requests today, D1 rows read today) at least once a day; the free plan stops at 100,000 requests a day and 5 million D1 rows read a day. To turn the alerts on, set the optional secrets CF_ANALYTICS_TOKEN (read-only) and the variable CF_ACCOUNT_ID.",
    );
    return;
  }
  const today = ptDay(ctx.now);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", hourCycle: "h23" }).format(ctx.now));
  let u: Awaited<ReturnType<typeof usage>>;
  try {
    u = await usage();
  } catch (e) {
    ctx.usage = `failed: ${e instanceof Error ? e.message : "unknown error"}`;
    // Loud, not silent: a broken query means nothing is being watched, so the owner is told once a day (review lap 2, R29).
    await ownerAlert(ctx, `usage-failed:${today}`, "Voto: the usage query failed", `Voto could not read its Cloudflare usage numbers (${e instanceof Error ? e.message : "unknown error"}). Nothing is watching the daily limits until this works again: read the numbers by hand from the Cloudflare dashboard and check CF_ANALYTICS_TOKEN and CF_ACCOUNT_ID.`);
    return;
  }
  ctx.usage = "ok";
  if (u.requests !== null && u.requests > REQUEST_ALERT_AT && hour >= REQUEST_ALERT_PT_HOUR)
    await ownerAlert(ctx, `requests:${today}`, "Voto: requests near the daily limit", `Requests today: ${u.requests} (alert at ${REQUEST_ALERT_AT}). Shed non-essential requests first.`);
  if (u.d1_reads !== null && u.d1_reads > D1_READ_ALERT_AT)
    await ownerAlert(ctx, `d1reads:${today}`, "Voto: D1 reads over 4 million", `D1 rows read today: ${u.d1_reads} (alert at ${D1_READ_ALERT_AT}).`);
}
