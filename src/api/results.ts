import { LIVE_TTL_SECONDS } from "../adapters/cache/snapshots";
import { Outcome } from "../domain/errors";
import { addDays, liveAt, ptDay, voteLockAt } from "../domain/launch/calendar";
import { isModerator, sessionAccount } from "./auth";
import { iso, isPtDay, isUuid } from "./http";
import { awardBody, dayResultsBody, launchCard } from "./serialize";
import type { Handler } from "./types";

/** A fixed order for one day, the same for everyone: a hash of day and launch id. Browsers with scripts shuffle it again (ADR-0004). */
export function dailyOrderKey(day: string, launchId: string): number {
  let h = 2166136261;
  for (const ch of `${day}:${launchId}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

const pageOf = (q: URLSearchParams) => ({ after: q.get("after"), limit: Number(q.get("limit") ?? 20) || 20 });

export const handlers: Record<string, Handler> = {
  // AC-01, AC-02: listing facts only; one body for every caller, so it is cached under the day and its seal state.
  getBoard: async (ctx) => {
    const param = ctx.params.day;
    const day = param === "today" ? ptDay(ctx.deps.now()) : param;
    if (!isPtDay(day)) throw new Outcome("resource.not_found");
    const row = await ctx.deps.repos.launches.getDay(day);
    if (!row && day !== ptDay(ctx.deps.now())) throw new Outcome("resource.not_found");
    const state = row && (row.state === "revealed" || row.state === "final") ? "revealed" : "sealed";
    // Only a day that has started is cached, and under its version (updated_at): a board read before the first tick of the day,
    // or one that went stale, can never be served from another data center after the day changed (review major 7).
    const cacheable = !!row && (row.state === "live" || row.state === "revealed" || row.state === "final");
    const cached = cacheable ? await ctx.deps.snapshots.get("board", day, state, row!.updated_at) : null;
    if (cached) return new Response(cached, { headers: { "content-type": "application/json" } });
    const rows = (await ctx.deps.repos.launches.cardsByDay(day, ["live", "revealed"])).sort((a, b) => dailyOrderKey(day, a.launch.id) - dailyOrderKey(day, b.launch.id));
    const cards = rows.map((r) => launchCard(r.launch, r.listing));
    const json = JSON.stringify({ day, sealed: state === "sealed", vote_lock_at: iso(voteLockAt(day)), next_day_starts_at: iso(liveAt(addDays(day, 1))), launches: cards });
    if (cacheable) await ctx.deps.snapshots.put("board", day, state, json, row!.updated_at, LIVE_TTL_SECONDS);
    return new Response(json, { headers: { "content-type": "application/json" } });
  },

  getDayResults: async (ctx) => {
    if (!isPtDay(ctx.params.day)) throw new Outcome("resource.not_found");
    const { after, limit } = pageOf(ctx.url.searchParams);
    return Response.json(await dayResultsBody(ctx.deps, ctx.params.day, { after, limit }));
  },

  // AC-15, AC-16: the public rank and score for everyone; the not-counted split only for the Maker or a Moderator.
  getLaunchResults: async (ctx) => {
    const launch = isUuid(ctx.params.launch_id) ? await ctx.deps.repos.launches.get(ctx.params.launch_id) : null;
    if (!launch) throw new Outcome("resource.not_found");
    const day = await ctx.deps.repos.launches.getDay(launch.day);
    if (!day || (day.state !== "revealed" && day.state !== "final")) throw new Outcome("day.sealed");
    const result = await ctx.deps.repos.launches.getResult(launch.id);
    if (!result) throw new Outcome("resource.not_found");
    const caller = await sessionAccount(ctx);
    const privileged = !!caller && (caller.id === launch.maker_id || isModerator(ctx, caller));
    return Response.json({
      launch_id: launch.id, day: launch.day, rank: result.rank, score: Math.round(result.score), corrected_at: iso(day.corrected_at),
      awards: (await ctx.deps.repos.launches.listAwards(launch.id)).map(awardBody),
      ...(privileged ? { maker_view: { votes_received: result.votes_received, not_counted: { automated: result.nc_automated, coordinated_groups: result.nc_coordinated, low_trust_accounts: result.nc_low_trust } } } : {}),
    });
  },
};
