import type { Refused } from "../adapters/dayvotes/DayVotes";
import { Outcome } from "../domain/errors";
import { dayEndsAt, ptDay } from "../domain/launch/calendar";
import { decideCast, decideTakeBack } from "../domain/vote/rules";
import { requireAccount } from "./auth";
import { iso, isPtDay, isUuid, noContent, ok, readJson } from "./http";
import type { Ctx, Handler } from "./types";
import { voteSignals } from "./vote-signals";

async function loadLaunch(ctx: Ctx) {
  const id = ctx.params.launch_id;
  const launch = isUuid(id) ? await ctx.deps.repos.launches.get(id) : null;
  if (!launch) throw new Outcome("resource.not_found");
  return launch;
}

/**
 * A call to the vote storage. Cloudflare refuses it once the account's daily allowance is used up, and Voto refuses it at its own share
 * (ADR-0018). Either way the person hears that voting is paused, not that something broke.
 */
async function stored<T extends object>(call: Promise<T>): Promise<Exclude<T, Refused>> {
  let res: T;
  try {
    res = await call;
  } catch (e) {
    console.error("the vote storage did not answer:", e instanceof Error ? e.message : String(e));
    throw new Outcome("vote.paused");
  }
  if ("kind" in res && res.kind === "refused") throw new Outcome((res as unknown as Refused).why === "too_many" ? "rate.limited" : "vote.paused");
  return res as Exclude<T, Refused>;
}

export const handlers: Record<string, Handler> = {
  castVote: async (ctx) => {
    const account = await requireAccount(ctx); // 401 auth.required, 403 account.banned
    const { turnstile_token } = await readJson<{ turnstile_token?: unknown }>(ctx);
    if (typeof turnstile_token !== "string") throw new Outcome("validation.failed", { fields: { turnstile_token: "The browser check is missing." } });
    const launch = await loadLaunch(ctx);
    const now = ctx.deps.now();
    const pre = decideCast({ launch: { state: launch.state as any, day: launch.day, maker_id: launch.maker_id }, voter: account, activeBan: false, existingVote: false, now });
    if (pre.kind === "locked") throw new Outcome("vote.locked");
    if (pre.kind === "not_live") throw new Outcome("launch.not_live");
    if (pre.kind !== "recorded") throw new Outcome("account.banned");

    const { ok: passed } = await ctx.deps.verifyTurnstile(turnstile_token); // a failure is a signal, never an error
    const activeDays = account.active_days + (account.last_active_on === ptDay(now) ? 0 : 1);
    const res = await stored(ctx.deps.dayVotes.cast(launch.day, {
      voter: { id: account.id, provider: account.provider, provider_age_days: Math.max(0, Math.floor((now - account.provider_created_at) / 86_400_000)), voto_active_days: activeDays },
      launch_id: launch.id, is_self: pre.is_self, turnstile_ok: passed, signals: await voteSignals(ctx),
    }));
    if (res.kind === "locked") throw new Outcome("vote.locked");
    if (res.kind === "already_voted") throw new Outcome("vote.already_voted");
    await ctx.deps.repos.accounts.touchActive(account.id, ptDay(now), now);
    return ok({ launch_id: launch.id, sealed: true, opens_at: iso(dayEndsAt(launch.day)) });
  },

  takeBackVote: async (ctx) => {
    const account = await requireAccount(ctx);
    const launch = await loadLaunch(ctx);
    const now = ctx.deps.now();
    const pre = decideTakeBack({ launch: { state: launch.state as any, day: launch.day, maker_id: launch.maker_id }, voter: account, activeBan: false, existingVote: true, now });
    if (pre.kind === "locked") throw new Outcome("vote.locked");
    const res = await stored(ctx.deps.dayVotes.takeBack(launch.day, account.id, launch.id));
    if (res.kind === "locked") throw new Outcome("vote.locked");
    if (res.kind === "not_found") throw new Outcome("vote.not_found");
    return noContent();
  },

  listMyVotes: async (ctx) => {
    const account = await requireAccount(ctx);
    const day = ctx.params.day;
    if (!isPtDay(day)) throw new Outcome("validation.failed", { fields: { day: "Use a date like 2026-12-10." } });
    // Only days that have launches have a Day votes object; any other day is an empty list (no object is made).
    const known = await ctx.deps.repos.launches.getDay(day);
    return ok({ day, launch_ids: known ? await stored(ctx.deps.dayVotes.myVotes(day, account.id)) : [] });
  },
};
