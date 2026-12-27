import { BRAND } from "../../theme/brand-css";
import { Outcome } from "../domain/errors";
import { requireAccount } from "./auth";
import { iso, isUuid, ok } from "./http";
import { ownSitePage } from "./proof";
import { currentLaunch } from "./serialize";
import type { Ctx, Handler } from "./types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** "voto" as outlines of Flisk Sans Bold, 50 px wide on a baseline at 0: an image on another site cannot load our font. */
const WORDMARK = "M5.3 0 0.5 -13H4.2L7.2 -4.1L10 -13H13.5L8.8 0ZM20.6 0.3H20.5Q18.6 0.3 17.1 -0.5Q15.7 -1.3 15 -2.9Q14.2 -4.4 14.2 -6.4V-6.6Q14.2 -8.6 15 -10.1Q15.7 -11.7 17.1 -12.5Q18.6 -13.3 20.5 -13.3H20.6Q22.5 -13.3 23.9 -12.5Q25.3 -11.7 26.1 -10.1Q26.8 -8.6 26.8 -6.6V-6.4Q26.8 -4.4 26.1 -2.9Q25.3 -1.3 23.9 -0.5Q22.5 0.3 20.6 0.3ZM20.6 -2.6Q21.9 -2.6 22.7 -3.6Q23.4 -4.6 23.4 -6.4V-6.6Q23.4 -8.4 22.7 -9.4Q21.9 -10.4 20.6 -10.4H20.5Q19.1 -10.4 18.4 -9.4Q17.7 -8.4 17.7 -6.6V-6.4Q17.7 -4.6 18.4 -3.6Q19.1 -2.6 20.5 -2.6ZM30.3 -15.6H33.7V-13H36.9V-10.2H33.7V-4.1Q33.7 -3.5 33.9 -3.3Q34.2 -3 34.7 -3H36.9V0H33.8Q32.1 0 31.2 -0.9Q30.3 -1.8 30.3 -3.6V-10.2H27.6V-13H30.3ZM44.5 0.3H44.3Q42.4 0.3 41 -0.5Q39.6 -1.3 38.9 -2.9Q38.1 -4.4 38.1 -6.4V-6.6Q38.1 -8.6 38.9 -10.1Q39.6 -11.7 41 -12.5Q42.4 -13.3 44.3 -13.3H44.5Q46.4 -13.3 47.8 -12.5Q49.2 -11.7 49.9 -10.1Q50.7 -8.6 50.7 -6.6V-6.4Q50.7 -4.4 49.9 -2.9Q49.2 -1.3 47.8 -0.5Q46.4 0.3 44.5 0.3ZM44.5 -2.6Q45.8 -2.6 46.5 -3.6Q47.3 -4.6 47.3 -6.4V-6.6Q47.3 -8.4 46.5 -9.4Q45.8 -10.4 44.5 -10.4H44.3Q43 -10.4 42.3 -9.4Q41.5 -8.4 41.5 -6.6V-6.4Q41.5 -4.6 42.3 -3.6Q43 -2.6 44.3 -2.6Z";
/** Sun rays from behind the ballot box, as on the front page. */
const RAYS = "M29 40-60-20-20-60zM29 40 10-60 40-60zM29 40 75-60 130-60zM29 40 200-60 280-40zM29 40 300-5 300 25zM29 40 300 52 300 90zM29 40-60 15-60 45z";
/** "Dec 10, 2026" for the calendar day "2026-12-10". */
const dayText = (day: string) => `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}, ${day.slice(0, 4)}`;

/** `big` left out means the wordmark: the line reads "<small> voto". An award turns the badge dark. */
export interface BadgeText { small: string; big?: string; award?: boolean }

/** 220 x 48 SVG: a ballot going into Voto's box, and two lines of our own words. Nothing from a listing ever reaches the markup. */
export function badgeSvg({ small, big, award }: BadgeText): string {
  const ground = award ? BRAND.ink : BRAND.sun, ink = award ? BRAND.sun : BRAND.ink;
  const font = `font-family="system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif" fill="${ink}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="48" viewBox="0 0 220 48" role="img" aria-label="${esc(small)}${big ? `: ${esc(big)}` : " Voto"}">` +
    `<clipPath id="c"><rect width="220" height="48" rx="10"/></clipPath><g clip-path="url(#c)"><path fill="${ground}" d="M0 0h220v48H0z"/>` +
    `<path fill="${award ? BRAND.paper : BRAND.ray}"${award ? ' opacity=".07"' : ""} d="${RAYS}"/>` +
    `<path fill="${BRAND.boxDark}" d="M10 26l4-5h30l4 5z"/>` +
    `<g transform="rotate(-6 29 16)"><rect x="18" y="5" width="22" height="26" rx="3.5" fill="${BRAND.paper}"/>` +
    `<path d="M23.5 14.5l4 4 7.5-8.5" fill="none" stroke="${BRAND.box}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></g>` +
    `<path fill="${BRAND.box}" d="M10 25h38a2 2 0 0 1 2 2v21H8V27a2 2 0 0 1 2-2z"/><path fill="${BRAND.paper}" d="M20 32h18v3H20z"/></g>` +
    `<text x="60" y="18" ${font} font-size="11.5" font-weight="600">${esc(small)}</text>` +
    (big ? `<text x="60" y="38" ${font} font-size="19" font-weight="700" letter-spacing="-.4">${esc(big)}</text>` : `<path transform="translate(60 40)" fill="${ink}" d="${WORDMARK}"/>`) +
    (award ? `<rect x=".75" y=".75" width="218.5" height="46.5" rx="9.25" fill="none" stroke="${BRAND.sun}" stroke-width="1.5"/>` : "") + // keeps its edge on a dark site
    "</svg>";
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
