import type { AccountRow } from "../adapters/d1/types";
import { auth, GITHUB, sessionEnv } from "../adapters/login/session";
import { dailyOrderKey } from "../api/results";
import { matchRoute } from "../api/routes";
import type { Deps } from "../app/deps";
import { renderPage } from "../app/render";
import { ptDay, voteLockAt } from "../domain/launch/calendar";
import { type Leak, scanBody } from "../domain/seal/scan";
import { ownerAlert } from "./alerts";
import { budgetLeft, type JobCtx, once, RESERVE, UNIT_COST } from "./job-run";

/**
 * The probe starts at 12:00 PT and works through the day's surfaces in slices across the ticks until the vote lock at 22:00 PT
 * (sad.md section 7, Monitoring). One page can cost many queries, so a slice stops when the invocation's quota is nearly spent
 * and the next tick carries on from the saved position (its job_run row, job `seal_probe`).
 */
export const PROBE_FROM_MS = 10 * 3600_000; // before the 22:00 vote lock
export const PROBE_SAMPLE = 8; // launches probed per day: a rotating sample, the seal is structural so a sample finds a regression
/**
 * A tick looks at no more than this many surfaces. The quota (subrequests) bounded a slice before, and a page render costs CPU on a
 * 10 ms budget: 5 to 7 pages a tick put 1 tick in 7 over it in Bun (review lap 3, N7). 46 surfaces are covered in 23 ticks of the 120
 * between 12:00 and 22:00 PT.
 */
export const PROBE_SURFACES_PER_TICK = 2;
export const probeStart = (day: string) => voteLockAt(day) - PROBE_FROM_MS;

type Viewer = "visitor" | "maker" | "moderator";
/** `phone`: asked with a phone's User-Agent, which the server stores under its own copy of the page (the layout differs). */
export interface Surface { path: string; as: Viewer; phone?: boolean }
const PHONE_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148";

/** Fetch one path of the sealed day through the same handlers the Worker uses, as that viewer. */
async function fetchSurface(deps: Deps, path: string, cookie: string | null, phone = false): Promise<{ status: number; body: string; type: string }> {
  const url = new URL(`https://voto.internal${path}`);
  const headers: Record<string, string> = { ...(cookie ? { cookie } : {}), ...(phone ? { "user-agent": PHONE_AGENT } : {}) };
  if (path.startsWith("/api/") || path.startsWith("/badge/")) {
    const hit = matchRoute("GET", url.pathname);
    if (!hit) return { status: 404, body: "", type: "" };
    const res = await hit.route.handler({ request: new Request(url, { headers }), url, params: hit.params, deps });
    return { status: res.status, body: await res.text(), type: res.headers.get("content-type") ?? "" };
  }
  const res = await renderPage(new Request(url, { headers }), deps);
  return { status: res.status, body: await res.text(), type: res.headers.get("content-type") ?? "" };
}

/**
 * Every public page, API response and badge of a sealed day, plus what a Maker and a Moderator are shown for it: scheduled and live
 * launches, the Maker's own results and badge pages, the Moderator queue and vote detail. A rotating sample of launches keeps the run short.
 */
async function sampleOf(deps: Deps, day: string, sample = PROBE_SAMPLE) {
  return (await deps.repos.launches.listByDay(day, ["live", "scheduled"])).sort((a, b) => dailyOrderKey(`probe:${day}`, a.id) - dailyOrderKey(`probe:${day}`, b.id)).slice(0, sample);
}

export async function sealedSurfaces(deps: Deps, day: string, sample = PROBE_SAMPLE): Promise<Surface[]> {
  const launches = await sampleOf(deps, day, sample);
  const v = (path: string): Surface => ({ path, as: "visitor" });
  const out: Surface[] = [
    v("/"), { path: "/", as: "visitor", phone: true }, v(`/days/${day}`), v(`/api/v1/days/${day}/board`), v("/api/v1/days/today/board"), v(`/api/v1/days/${day}/results`),
    ...launches.flatMap((l) => [v(`/listings/${l.listing_id}`), v(`/api/v1/listings/${l.listing_id}`), v(`/api/v1/listings/${l.listing_id}/mentions`), v(`/badge/${l.listing_id}.svg`), v(`/api/v1/launches/${l.id}/results`)]),
  ];
  const first = launches[0];
  if (first) {
    out.push(
      { path: `/me/launches/${first.id}/results`, as: "maker" }, { path: `/api/v1/launches/${first.id}/results`, as: "maker" },
      { path: `/me/launches/${first.id}/badge`, as: "maker" }, { path: "/me/launches", as: "maker" },
      { path: "/mod", as: "moderator" }, { path: `/api/v1/mod/launches/${first.id}/votes`, as: "moderator" },
    );
  }
  return out;
}

/** A session cookie minted in-process for the viewer, so the probe sees what that person sees. Null when there is no such person. */
async function cookieFor(deps: Deps, viewer: Viewer, day: string, now: number): Promise<string | null> {
  if (viewer === "visitor") return null;
  let account: AccountRow | null = null;
  // the Maker of the launch the Maker surfaces point at (the first of the same sorted sample), or the badge page answers 404
  if (viewer === "maker") {
    const makerId = (await sampleOf(deps, day))[0]?.maker_id;
    account = makerId ? await deps.repos.accounts.get(makerId) : null;
  } else {
    const [provider, pid] = (deps.config.moderators[0] ?? "").split(":");
    account = provider && pid ? await deps.repos.accounts.getByProvider(provider, pid) : null;
  }
  const id = Number(account?.provider_user_id);
  if (!account || account.provider !== GITHUB || !Number.isSafeInteger(id)) return null;
  return (await auth.cookie(sessionEnv(deps.config), { login: account.display_name, id }, now)).split(";")[0]!;
}

/** Fetch each given surface and return everything that looks like a count, a rank or a score. */
export async function probeSurfaces(deps: Deps, surfaces: Surface[], day: string, canContinue: () => boolean = () => true, limit = Number.POSITIVE_INFINITY): Promise<{ checked: number; leaks: Leak[]; errors: string[]; missed: string[] }> {
  const leaks: Leak[] = [];
  const errors: string[] = [];
  const missed: string[] = []; // a Maker or Moderator page that answered "not found" or "forbidden": the probe did not see what that person sees
  const cookies = new Map<Viewer, string | null>();
  let checked = 0;
  for (const s of surfaces) {
    if (checked >= limit || !canContinue()) break;
    try {
      if (!cookies.has(s.as)) cookies.set(s.as, await cookieFor(deps, s.as, day, deps.now()));
      const cookie = cookies.get(s.as) ?? null;
      if (s.as !== "visitor" && !cookie) { checked++; continue; } // nobody to look as
      const r = await fetchSurface(deps, s.path, cookie, s.phone);
      if (s.as !== "visitor" && (r.status === 404 || r.status === 403 || r.status === 401)) missed.push(`${s.as}:${s.path} answered ${r.status}`);
      leaks.push(...scanBody(r.body, r.type || (r.body.trimStart().startsWith("{") ? "application/json" : "text/html"), `${s.as}${s.phone ? " (phone)" : ""}:${s.path}`));
    } catch (e) {
      errors.push(`${s.path}: ${e instanceof Error ? e.message : String(e)}`); // a page that cannot render is not a leak; the rest are still scanned
    }
    checked++;
  }
  return { checked, leaks, errors, missed };
}

/** Everything of a sealed day, in one go. For the tests and for scripts that are not under the per-invocation quota. */
export async function probeSealedDay(deps: Deps, day: string, sample = PROBE_SAMPLE) {
  return probeSurfaces(deps, await sealedSurfaces(deps, day, sample), day);
}

interface Progress { next: number; leaks: Leak[] }

/** After the vote lock the scan is over: say so if it never finished, and keep trying a leak alert that has not gone out. */
async function afterLock(ctx: JobCtx, day: string) {
  const row = await ctx.deps.repos.jobs.get("seal_probe", day);
  if (!row || row.state === "done" || row.state === "dead") return; // never started: nothing was promised to the owner yet
  const progress: Progress | null = row?.cursor ? JSON.parse(row.cursor) : null;
  if (progress?.leaks.length) {
    const list = progress.leaks.map((l) => `${l.where}: ${l.what}`).join("\n");
    await ownerAlert(ctx, `seal:${day}`, `Voto: the sealed day ${day} leaks a tally`, `The daily seal probe found:\n${list}\n\nThe board should be taken down until this is fixed.`, "seal_probe");
  }
  await ownerAlert(ctx, `probe-unfinished:${day}`, `Voto: the seal probe for ${day} did not finish`, `The probe had checked ${progress?.next ?? 0} surfaces when the vote lock (22:00 PT) came, so part of the day was not scanned. Look at the Worker log for deferred jobs; run: bun scripts/seal-probe.ts https://voto.flisk.si`, "seal_probe");
}

/**
 * The daily probe: one `seal_probe` job run per day, carried over ticks by its saved position. A leak emails the owner once; the
 * email is retried on later ticks until it is sent, and the run stays open until it is, also after the vote lock. A probe that has
 * not finished by 22:00 PT emails the owner once (a starved probe used to stay at position 0 without a word).
 */
export async function sealProbe(ctx: JobCtx): Promise<void> {
  const day = ptDay(ctx.now);
  if (ctx.now < probeStart(day)) return;
  const d = await ctx.deps.repos.launches.getDay(day);
  if (!d || d.state === "revealed" || d.state === "final") return; // only a sealed day is probed
  if (ctx.now >= voteLockAt(day)) return afterLock(ctx, day);
  await once(ctx, "seal_probe", day, async () => {
    const row = await ctx.deps.repos.jobs.get("seal_probe", day);
    const progress: Progress = row?.cursor ? JSON.parse(row.cursor) : { next: 0, leaks: [] };
    const surfaces = await sealedSurfaces(ctx.deps, day);
    const slice = surfaces.slice(progress.next);
    const res = await probeSurfaces(ctx.deps, slice, day, () => budgetLeft(ctx) >= UNIT_COST + RESERVE, PROBE_SURFACES_PER_TICK);
    progress.next += res.checked;
    progress.leaks.push(...res.leaks);
    // a Maker or Moderator page that was not there is a hole in the probe, not a leak: it is recorded as an error in the Worker log
    for (const m of res.missed) console.error(`voto seal probe could not look at ${m}`);
    if (progress.leaks.length) {
      const list = progress.leaks.map((l) => `${l.where}: ${l.what}`).join("\n");
      const sent = await ownerAlert(ctx, `seal:${day}`, `Voto: the sealed day ${day} leaks a tally`, `The daily seal probe found:\n${list}\n\nThe board should be taken down until this is fixed.`, "seal_probe");
      if (!sent && !(await ctx.deps.repos.jobs.get("seal_probe", `alert:seal:${day}`))?.state?.startsWith("done")) {
        await ctx.deps.repos.jobs.batchDone("seal_probe", day, JSON.stringify(progress), ctx.now);
        return "more"; // the email did not go out: try again next tick
      }
    }
    if (progress.next < surfaces.length) {
      await ctx.deps.repos.jobs.batchDone("seal_probe", day, JSON.stringify(progress), ctx.now);
      return "more";
    }
  });
}
