import { DayVotes } from "./adapters/dayvotes/DayVotes";
import { clearSessionCookie } from "./adapters/login/token";
import { matchRoute } from "./api/routes";
import { buildDeps, type Deps } from "./app/deps";
import { renderPage } from "./app/render";
import { errorResponse } from "./domain/errors";
import { runTick } from "./jobs/dispatcher";

export { DayVotes };

/**
 * Deps (and so the subrequest Meter, the repos and the cache bound to it) are built fresh for every fetch and every scheduled run:
 * each is its own invocation with its own 50 subrequests on the free plan. An isolate serves many requests, and a meter kept
 * between them would run dry after about 46 calls in total and refuse every later outside fetch (review lap 2, R1).
 */
export function makeDeps(env: unknown): Deps {
  return buildDeps((env ?? {}) as any);
}

/** One tick: the same work whether Cloudflare's cron or the outside scheduler (POST /internal/tick) starts it. */
async function tick(env: unknown): Promise<{ failed: number; deferred: number; usage?: string }> {
  const report = await runTick(makeDeps(env));
  for (const f of report.failed) console.error(`voto job failed: ${f.job}: ${f.error}`); // loud: visible in the Workers logs and the dashboard
  for (const d of report.deferred) console.warn(`voto job deferred to the next tick (subrequest quota): ${d}`);
  return { failed: report.failed.length, deferred: report.deferred.length, usage: report.usage };
}

/** Constant-time check of the bearer token: both sides are hashed first so the length cannot leak and the compare never short-circuits. */
async function tickAllowed(request: Request, env: unknown): Promise<boolean> {
  const token = (env as { TICK_TOKEN?: string } | null)?.TICK_TOKEN;
  if (!token || token.length < 16) return false; // not configured (or too short to be a secret): the endpoint does not exist
  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(given)), crypto.subtle.digest("SHA-256", enc.encode(token))]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

/**
 * The sign-out the shared Flisk bar replays: a same-origin form POST (flisk.si assets/bar.js). It clears the HttpOnly session cookie
 * and goes back to the board. A POST from another site is refused, so no other page can sign a person out.
 */
function signOutForm(request: Request, env: unknown): Response {
  const origin = request.headers.get("origin");
  const own = makeDeps(env).config.publicOrigin;
  if (origin !== null && origin !== own && origin !== new URL(request.url).origin) return errorResponse("resource.not_found");
  return new Response(null, { status: 303, headers: { location: "/", "set-cookie": clearSessionCookie(), "cache-control": "no-store" } });
}

export default {
  async fetch(request: Request, env: unknown, _ctx?: unknown): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/internal/tick") {
      // The free plan allows 5 cron triggers per account and they are used up, so a scheduled GitHub Actions workflow starts the tick instead.
      // Anything but a POST with the right token looks like a page that does not exist.
      if (request.method !== "POST" || !(await tickAllowed(request, env))) return errorResponse("resource.not_found");
      return Response.json(await tick(env), { headers: { "cache-control": "no-store" } });
    }
    if (url.pathname === "/sign-out" && request.method === "POST") return signOutForm(request, env);
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/badge/")) {
      const hit = matchRoute(request.method, url.pathname);
      if (!hit) return errorResponse("resource.not_found");
      return hit.route.handler({ request, url, params: hit.params, deps: makeDeps(env) });
    }
    if (url.pathname.startsWith("/assets/") && (env as any)?.ASSETS) return (env as any).ASSETS.fetch(request);
    return renderPage(request, makeDeps(env));
  },
  async scheduled(_event: unknown, env: unknown, _ctx?: unknown): Promise<void> {
    await tick(env);
  },
};
