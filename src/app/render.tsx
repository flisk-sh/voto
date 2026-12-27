import { generateThemeCSS, Theme } from "@astryxdesign/core/theme";
import { renderToString } from "react-dom/server";
import { createStaticHandler, createStaticRouter, StaticRouterProvider } from "react-router";
import { BRAND_CSS } from "../../theme/brand-css";
import { votoTheme } from "../../theme/theme-voto";
import { LIVE_TTL_SECONDS } from "../adapters/cache/snapshots";
import { ptDay, voteLockAt } from "../domain/launch/calendar";
import { DeviceHint, isPhone } from "./components/device";
import { NotFoundPage } from "./components/route-error";
import type { Deps } from "./deps";
import { headFor, headTags } from "./head";
import { pageRoutes, redirectRoutes } from "./routes";

const handler = createStaticHandler([...pageRoutes, ...redirectRoutes, { id: "NOT_FOUND", path: "*", Component: NotFoundPage, ErrorBoundary: NotFoundPage }]);
const themeCss = (() => {
  const o = generateThemeCSS(votoTheme);
  return o.prose + o.component;
})();

/**
 * Headlines (h1 to h3 and the display titles) are weight 450 with letter-spacing -0.016em. It is plain CSS, not theme tokens: Stone
 * resets its weight tokens in the phone block, and Astryx sets letter-spacing: normal on its text, so the rule repeats Astryx's
 * id-selector trick (:not(#\#)) to win.
 */
const HEADLINE_CSS = ["h1", "h2", "h3", '[data-level="1"]', '[data-level="2"]', '[data-level="3"]', '[data-type^="display"]']
  .map((s) => `[data-astryx-theme="voto"] ${s}:not(#\\#):not(#\\#):not(#\\#):not(#\\#)`)
  .join(",") + "{font-weight:450;letter-spacing:-0.016em}";

/** What a page may load: its own scripts, the Cloudflare browser check, images from anywhere. No inline script runs. */
export const CONTENT_SECURITY_POLICY = [
  // flisk.si serves the shared Flisk bar; it loads Flisk Analytics (flisk.sh, beacons to analytics.flisk.si) and its own font. Flisk Sans: the stylesheet comes from flisk.si, its woff2 files from raw.githubusercontent.com.
  "default-src 'self'", "script-src 'self' https://challenges.cloudflare.com https://flisk.si https://flisk.sh", "frame-src https://challenges.cloudflare.com",
  "connect-src 'self' https://challenges.cloudflare.com https://analytics.flisk.si", "img-src 'self' data: https:",
  "style-src 'self' 'unsafe-inline' https://flisk.si", "font-src https://raw.githubusercontent.com", "base-uri 'none'",
  "form-action 'self'", "frame-ancestors 'self' https://analytics.flisk.si",
].join("; ");

const htmlResponse = (html: string, status = 200) =>
  new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": CONTENT_SECURITY_POLICY, "cache-control": "private, no-cache", "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" } });

/** JSON that is safe inside a <script type="application/json"> block. */
export const safeJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * The board is the same page for everybody (ADR-0004, review ASK 2): a signed-in person gets this very snapshot too, and the browser
 * adds their own votes and name. It is rendered once and kept under the day's version; a day that has not started, or an error page,
 * is never kept (review major 7). The vote lock changes the page at 22:00 PT, so the locked page has its own key.
 */
async function boardSnapshotKey(request: Request, deps?: Deps) {
  if (!deps || request.method !== "GET" || new URL(request.url).pathname !== "/") return null;
  try {
    const now = deps.now();
    const day = ptDay(now);
    const row = await deps.repos.launches.getDay(day);
    if (!row || (row.state !== "live" && row.state !== "revealed" && row.state !== "final")) return null;
    return { id: now >= voteLockAt(day) ? `${day}-locked` : day, state: row.state === "live" ? ("sealed" as const) : ("revealed" as const), version: `${row.updated_at}-${isPhone(request.headers.get("user-agent")) ? "m" : "d"}` };
  } catch {
    return null; // the snapshot is only a speed-up: a page is never refused because it could not be read
  }
}

/** Server-render one page (ADR-0002) and send the data the browser needs to take it over. */
export async function renderPage(request: Request, deps?: Deps): Promise<Response> {
  const snap = await boardSnapshotKey(request, deps);
  const cached = snap && deps ? await deps.snapshots.get("page", snap.id, snap.state, snap.version).catch(() => null) : null;
  if (cached) return htmlResponse(cached);
  const context = await handler.query(request, { requestContext: { deps, cookie: snap ? null : request.headers.get("cookie") } as never });
  if (context instanceof Response) return context;
  const router = createStaticRouter(handler.dataRoutes, context);
  const phone = isPhone(request.headers.get("user-agent"));
  const body = renderToString(
    <DeviceHint.Provider value={phone}>
      <Theme theme={votoTheme} mode="light">
        <StaticRouterProvider router={router} context={context} hydrate={false} />
      </Theme>
    </DeviceHint.Provider>,
  );
  const failed = !!context.errors;
  const data = failed ? "" : `<script type="application/json" id="voto-data">${safeJson({ loaderData: context.loaderData, phone })}</script>`;
  const siteKey = deps?.config.turnstileSiteKey ?? "";
  const status = context.matches.some((m) => m.route.id === "NOT_FOUND") ? 404 : context.statusCode;
  const leaf = context.matches.at(-1)?.route.id;
  const url = new URL(request.url);
  const canonical = `${url.origin}${url.pathname}`; // no query: a sign-in token or a link must never be copied into a tag
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${headTags(headFor(leaf, failed ? undefined : context.loaderData[leaf ?? ""], status !== 404), canonical)}${siteKey ? `<meta name="voto-turnstile-key" content="${esc(siteKey)}">` : ""}<script defer data-domain="voto.flisk.si" src="https://flisk.sh/a.js"></script><link rel="stylesheet" href="https://flisk.si/assets/fonts/flisk-sans.css?v=1"><link rel="stylesheet" href="/assets/reset.css"><link rel="stylesheet" href="/assets/astryx.css"><style>${themeCss}${HEADLINE_CSS}${BRAND_CSS}</style></head><body><script src="https://flisk.si/assets/bar.js" data-product="Voto" data-icon="voto" data-accent="#C93A12" data-text="Product launches with sealed votes, weighted by trust." defer></script><div id="root">${body}</div>${data}<script type="module" src="/assets/client.js"></script></body></html>`;
  const boardOk = status === 200 && !failed && !!(context.loaderData["SCR-01"] as { board?: unknown } | undefined)?.board;
  if (snap && deps && boardOk) await deps.snapshots.put("page", snap.id, snap.state, html, snap.version, LIVE_TTL_SECONDS).catch(() => {});
  return htmlResponse(html, status);
}
