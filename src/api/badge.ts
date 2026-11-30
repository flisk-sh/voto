import { Outcome } from "../domain/errors";
import { requireAccount } from "./auth";
import { iso, isUuid, ok } from "./http";
import { ownSitePage } from "./proof";
import { currentLaunch } from "./serialize";
import type { Ctx, Handler } from "./types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** 220 x 48 SVG. Text only, so nothing from a listing ever reaches the markup. */
export function badgeSvg(lines: [string, string]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="48" viewBox="0 0 220 48" role="img" aria-label="${esc(lines[0])} ${esc(lines[1])}">` +
    `<rect width="220" height="48" rx="8" fill="#0F1B2D"/><rect x="10" y="12" width="24" height="24" rx="5" fill="#C93A12"/>` +
    `<text x="22" y="29" font-family="system-ui,sans-serif" font-size="14" font-weight="700" fill="#fff" text-anchor="middle">V</text>` +
    `<text x="44" y="21" font-family="system-ui,sans-serif" font-size="11" fill="#cfd6df">${esc(lines[0])}</text>` +
    `<text x="44" y="37" font-family="system-ui,sans-serif" font-size="13" font-weight="700" fill="#fff">${esc(lines[1])}</text></svg>`;
}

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
    let lines: [string, string] = ["Listed on Voto", "voto.flisk.si"];
    if (revealed && launch) {
      const result = await ctx.deps.repos.launches.getResult(launch.id);
      const award = (await ctx.deps.repos.launches.listAwards(launch.id))[0];
      if (award) lines = [`${launch.day}`, `Voto award: place ${award.place}`];
      else if (result?.rank != null) lines = [`${launch.day}`, `Rank #${result.rank} on Voto`];
      else lines = [`${launch.day}`, "Launched on Voto"];
    } else if (launch?.state === "scheduled") lines = ["Launching on", launch.day];
    else if (launch?.state === "live") lines = ["Launching today", "on Voto"];
    const svg = badgeSvg(lines);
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
