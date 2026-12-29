import { DayVotes } from "./adapters/dayvotes/DayVotes";
import { auth, GITHUB, identityOf, sessionEnv } from "./adapters/login/session";
import { matchRoute } from "./api/routes";
import { buildDeps, type Deps } from "./app/deps";
import { renderPage } from "./app/render";
import { safeNext } from "./app/routes/signIn";
import { errorResponse } from "./domain/errors";
import { runTick } from "./jobs/dispatcher";
import { TickerClock, type TickerState } from "./jobs/ticker";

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
async function tick(env: unknown): Promise<{ failed: number; deferred: number; usage?: string; sealed_late?: string[] }> {
  const report = await runTick(makeDeps(env));
  for (const f of report.failed) console.error(`voto job failed: ${f.job}: ${f.error}`); // loud: visible in the Workers logs and the dashboard
  for (const d of report.deferred) console.warn(`voto job deferred to the next tick (subrequest quota): ${d}`);
  return { failed: report.failed.length, deferred: report.deferred.length, usage: report.usage, sealed_late: report.sealedLate };
}

/** The clock's Durable Object (ADR-0017): each alarm is its own invocation with its own quota. */
export class Ticker extends TickerClock<Awaited<ReturnType<typeof tick>>> {
  constructor(state: TickerState, env: unknown) { super(state, () => tick(env)); }
}
interface TickerNamespace { idFromName(name: string): unknown; get(id: unknown): { fetch(r: Request): Promise<Response> } }
/**
 * One tick, through the clock when it is bound (that also starts it), else here. Cloudflare refuses every Durable Object once the
 * account's free daily allowance is used up (seen 2026-12-26): then the tick still runs here, so launch days start anyway.
 */
async function tickNow(env: unknown): Promise<unknown> {
  const clock = (env as { TICKER?: TickerNamespace } | null)?.TICKER;
  if (!clock) return tick(env);
  try {
    const res = await clock.get(clock.idFromName("clock")).fetch(new Request("https://ticker.internal/", { method: "POST" }));
    if (!res.ok) throw new Error(`the clock answered ${res.status}`);
    return await res.json();
  } catch (e) {
    const clock_error = e instanceof Error ? e.message : String(e);
    console.error(`voto clock failed, the tick runs without it: ${clock_error}`);
    return { ...(await tick(env)), clock_error };
  }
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
 * A page that was opened as one account does not sign out another that was switched to later: it goes to the board, which shows who is
 * signed in now (flisk-sh/connectors ADR 0133, rule 3).
 */
async function signOutForm(request: Request, env: unknown): Promise<Response> {
  const deps = makeDeps(env);
  const session = sessionEnv(deps.config);
  if (!auth.fromOurPages(request, session)) return errorResponse("resource.not_found");
  const shown = new URL(request.url).searchParams.get("as");
  const user = shown ? await auth.read(request, session, deps.now()) : null;
  const account = user ? await deps.repos.accounts.getByProvider(GITHUB, String(user.id)) : null;
  if (account && account.id !== shown) return new Response(null, { status: 303, headers: { location: "/", "cache-control": "no-store" } });
  return new Response(null, { status: 303, headers: { location: "/", "set-cookie": auth.signOut(session), "cache-control": "no-store" } });
}

/** /auth/start: the sign-in button. To login.flisk.si and back to /auth/done, remembering the page the person was on. */
function signInStart(request: Request, env: unknown): Response {
  const session = sessionEnv(makeDeps(env).config);
  return auth.start(request, session, { next: safeNext(new URL(request.url).searchParams.get("next")) });
}

/**
 * /auth/done: login.flisk.si sends the person back here with a short-lived signed token. Opening this address alone never signs
 * anybody in: the state this browser stored when the button was pressed has to match. The account is made or found, and a banned
 * account still gets a session so it can read its notice and appeal.
 */
async function signInDone(request: Request, env: unknown): Promise<Response> {
  const deps = makeDeps(env);
  const session = sessionEnv(deps.config);
  const { user, next } = await auth.done(request, session, deps.now());
  if (!user) return auth.failed(session, next === "/" ? "/sign-in?error=1" : `/sign-in?error=1&next=${encodeURIComponent(next)}`);
  const account = await deps.repos.accounts.upsertFromLogin(identityOf(user, deps.now()), deps.now());
  const banned = account.state === "banned" || !!(await deps.repos.moderation.activeBan(account.id));
  return auth.finish(session, user, banned ? "/me/notice" : safeNext(next), deps.now());
}

export default {
  async fetch(request: Request, env: unknown, _ctx?: unknown): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/internal/tick") {
      // The free plan allows 5 cron triggers per account and they are used up, so a scheduled GitHub Actions workflow starts the tick instead.
      // Anything but a POST with the right token looks like a page that does not exist.
      if (request.method !== "POST" || !(await tickAllowed(request, env))) return errorResponse("resource.not_found");
      return Response.json(await tickNow(env), { headers: { "cache-control": "no-store" } });
    }
    // /sign-out is the old address.
    if ((url.pathname === "/auth/signout" || url.pathname === "/sign-out") && request.method === "POST") return signOutForm(request, env);
    if (url.pathname === "/auth/start" && request.method === "GET") return signInStart(request, env);
    if (url.pathname === "/auth/done" && request.method === "GET") return signInDone(request, env);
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
