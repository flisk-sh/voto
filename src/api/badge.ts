import { type BadgeText, badgeSvg, dayText } from "../app/lib/badge-svg";
import { Outcome } from "../domain/errors";
import { requireAccount } from "./auth";
import { iso, isUuid, ok } from "./http";
import { ownSitePage } from "./proof";
import { currentLaunch } from "./serialize";
import type { Ctx, Handler } from "./types";

const svgResponse = (svg: string) => new Response(svg, { headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=300" } });

async function ownedListing(ctx: Ctx, accountId: string) {
  const listing = isUuid(ctx.params.listing_id) ? await ctx.deps.repos.listings.get(ctx.params.listing_id) : null;
  if (!listing) throw new Outcome("resource.not_found");
  if (listing.maker_id !== accountId) throw new Outcome("listing.not_owner");
  return listing;
}

/** True when the page links the badge image of this listing. */
export const pageHasBadge = (html: string, listingId: string) => html.includes(`/badge/${listingId}.svg`);

export const handlers: Record<string, Handler> = {
  // AC-27: sealed days show no count and no rank; the revealed badge shows rank, date and any award.
  getBadge: async (ctx) => {
    const id = ctx.params.listing_id;
    const listing = isUuid(id) ? await ctx.deps.repos.listings.get(id) : null;
    if (!listing) throw new Outcome("resource.not_found");
    const all = await ctx.deps.repos.launches.getByListing(id);
    let launch = currentLaunch(all);
    // A relaunch waiting for its Maker to pick a day sits on a day that already happened: it is not a launch yet, so the badge
    // keeps speaking for the launch that did happen (N15).
    if (launch?.state === "scheduled" && launch.is_relaunch && (await ctx.deps.repos.launches.getDay(launch.day))?.state !== "scheduled")
      launch = currentLaunch(all.filter((l) => l.id !== launch!.id)) ?? launch;
    const day = launch ? await ctx.deps.repos.launches.getDay(launch.day) : null;
    const revealed = !!launch && launch.state !== "pulled" && (day?.state === "revealed" || day?.state === "final");
    const state = revealed ? "revealed" : "sealed";
    const cached = await ctx.deps.snapshots.get("badge", id, state);
    if (cached) return svgResponse(cached);
    // Only what is true now: a flagged, rejected, pulled or missing launch claims nothing; a scheduled one names its day.
    let text: BadgeText = { small: "Listed on" };
    if (revealed && launch) {
      const day = dayText(launch.day);
      const result = await ctx.deps.repos.launches.getResult(launch.id);
      const award = (await ctx.deps.repos.launches.listAwards(launch.id))[0];
      if (award) text = { small: `Voto award, ${day}`, big: `#${award.place} of the ${award.period_kind}`, award: true };
      else if (result?.rank != null) text = { small: `On Voto, ${day}`, big: `Rank #${result.rank}` };
      else text = { small: "Launched on Voto", big: day };
    } else if (launch?.state === "scheduled") text = { small: "Launching on Voto", big: dayText(launch.day) };
    else if (launch?.state === "live") text = { small: "Launching today on" };
    const svg = badgeSvg(text);
    await ctx.deps.snapshots.put("badge", id, state, svg, undefined, 300); // short: the Cache API is per data center and a state change is not seen everywhere at once
    return svgResponse(svg);
  },

  verifyBadge: async (ctx) => {
    const account = await requireAccount(ctx);
    const listing = await ownedListing(ctx, account.id);
    const text = await ownSitePage(ctx.deps, listing);
    if (text === null || !pageHasBadge(text, listing.id)) throw new Outcome("badge.not_found");
    const now = ctx.deps.now();
    await ctx.deps.repos.listings.setBadgeVerified(listing.id, now, now);
    await ctx.deps.snapshots.dropListing(listing.id);
    return ok({ listing_id: listing.id, badge_verified_at: iso(now) });
  },
};
