import { Outcome } from "../domain/errors";
import { handlers as badge } from "./badge";
import { handlers as claims } from "./claims";
import { handle } from "./http";
import { handlers as imports } from "./imports";
import { handlers as listings } from "./listings";
import { handlers as listingsRead } from "./listings-read";
import { handlers as moderation } from "./moderation";
import { handlers as reports } from "./reports";
import { handlers as results } from "./results";
import { handlers as session } from "./session";
import type { Handler, Route } from "./types";
import { handlers as votes } from "./votes";

/**
 * Anything that changes state must come from a Voto page: the Origin header equals this site's own origin. A cookie alone is not
 * proof, because a sibling flisk.si page counts as same-site (review major 25). Browsers always send Origin on these methods.
 */
function guardOrigin(fn: Handler): Handler {
  return (ctx) => {
    if (ctx.request.method === "GET" || ctx.request.method === "HEAD") return fn(ctx);
    const origin = ctx.request.headers.get("origin");
    if (!origin || origin !== ctx.url.origin) throw new Outcome("request.cross_site");
    return fn(ctx);
  };
}

const groups: Record<string, Record<string, Handler>> = {
  badge, claims, imports, listings, listingsRead, moderation, reports, results, session, votes,
};

const spec: { method: string; path: string; operationId: string; group: string }[] = [
  { method: "DELETE", path: "/api/v1/session", operationId: "deleteSession", group: "session" },
  { method: "GET", path: "/api/v1/me", operationId: "getMe", group: "session" },
  { method: "GET", path: "/api/v1/me/notices", operationId: "listMyNotices", group: "session" },
  { method: "POST", path: "/api/v1/me/notices/{notice_id}/read", operationId: "markNoticeRead", group: "session" },
  { method: "GET", path: "/api/v1/me/launches", operationId: "listMyLaunches", group: "listings" },
  { method: "POST", path: "/api/v1/me/appeals", operationId: "createAppeal", group: "reports" },
  { method: "GET", path: "/api/v1/days/{day}/board", operationId: "getBoard", group: "results" },
  { method: "GET", path: "/api/v1/days/{day}/results", operationId: "getDayResults", group: "results" },
  { method: "GET", path: "/api/v1/days/{day}/my-votes", operationId: "listMyVotes", group: "votes" },
  { method: "PUT", path: "/api/v1/launches/{launch_id}/vote", operationId: "castVote", group: "votes" },
  { method: "DELETE", path: "/api/v1/launches/{launch_id}/vote", operationId: "takeBackVote", group: "votes" },
  { method: "POST", path: "/api/v1/imports", operationId: "importFromLink", group: "imports" },
  { method: "POST", path: "/api/v1/listings", operationId: "submitListing", group: "listings" },
  { method: "GET", path: "/api/v1/listings/{listing_id}", operationId: "getListing", group: "listingsRead" },
  { method: "PATCH", path: "/api/v1/listings/{listing_id}", operationId: "updateListing", group: "listings" },
  { method: "PATCH", path: "/api/v1/launches/{launch_id}", operationId: "moveLaunchDay", group: "listings" },
  { method: "POST", path: "/api/v1/launches/{launch_id}/review-requests", operationId: "requestReview", group: "listings" },
  { method: "POST", path: "/api/v1/listings/{listing_id}/relaunch-requests", operationId: "requestRelaunch", group: "listings" },
  { method: "GET", path: "/api/v1/listings/{listing_id}/mentions", operationId: "listMentions", group: "listingsRead" },
  { method: "GET", path: "/api/v1/launches/{launch_id}/results", operationId: "getLaunchResults", group: "results" },
  { method: "GET", path: "/badge/{listing_id}.svg", operationId: "getBadge", group: "badge" },
  { method: "POST", path: "/api/v1/listings/{listing_id}/badge-verification", operationId: "verifyBadge", group: "badge" },
  { method: "POST", path: "/api/v1/listings/{listing_id}/claims", operationId: "startClaim", group: "claims" },
  { method: "POST", path: "/api/v1/claims/{claim_id}/check", operationId: "checkClaim", group: "claims" },
  { method: "POST", path: "/api/v1/reports", operationId: "createReport", group: "reports" },
  { method: "GET", path: "/api/v1/mod/cases", operationId: "listCases", group: "moderation" },
  { method: "GET", path: "/api/v1/mod/cases/{case_id}", operationId: "getCase", group: "moderation" },
  { method: "POST", path: "/api/v1/mod/cases/{case_id}/decision", operationId: "decideCase", group: "moderation" },
  { method: "GET", path: "/api/v1/mod/launches/{launch_id}/votes", operationId: "listLaunchVotes", group: "moderation" },
  { method: "POST", path: "/api/v1/mod/bans", operationId: "createBan", group: "moderation" },
  { method: "POST", path: "/api/v1/mod/days/{day}/corrections", operationId: "correctDay", group: "moderation" },
];

export const routeTable: Route[] = spec.map((s) => ({
  method: s.method,
  path: s.path,
  operationId: s.operationId,
  handler: handle(guardOrigin(groups[s.group][s.operationId])),
}));

const compiled = routeTable.map((route) => {
  const names: string[] = [];
  const source = route.path
    .split("/")
    .map((seg) => {
      const m = seg.match(/^\{(\w+)\}(\.\w+)?$/);
      if (!m) return seg.replace(/[.]/g, "\\.");
      names.push(m[1]);
      return `([^/]+?)${m[2] ? m[2].replace(".", "\\.") : ""}`;
    })
    .join("/");
  return { route, names, re: new RegExp(`^${source}$`) };
});

export function matchRoute(method: string, pathname: string) {
  for (const c of compiled) {
    if (c.route.method !== method) continue;
    const m = c.re.exec(pathname);
    if (!m) continue;
    const params: Record<string, string> = {};
    try {
      c.names.forEach((n, i) => {
        params[n] = decodeURIComponent(m[i + 1]);
      });
    } catch {
      return null; // a broken %-sequence names nothing: a missing page, not a crash
    }
    return { route: c.route, params };
  }
  return null;
}
