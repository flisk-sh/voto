// A whole Voto in memory for endpoint, job and screen tests: D1-shaped SQLite, per-day Durable Objects,
// fake adapters and a movable clock. Nothing here talks to Cloudflare.

import { Database } from "bun:sqlite";
import { type CacheLike, Snapshots } from "../../src/adapters/cache/snapshots";
import { createRepos } from "../../src/adapters/d1/repos";
import { DayVotesClient } from "../../src/adapters/dayvotes/client";
import { DayVotes } from "../../src/adapters/dayvotes/DayVotes";
import type { FetchResult } from "../../src/adapters/fetcher/guarded-fetch";
import { auth, sessionEnv } from "../../src/adapters/login/session";
import { counted, Meter, meteredCache, meteredD1, meteredNamespace } from "../../src/adapters/meter";
import { matchRoute } from "../../src/api/routes";
import type { Config, Deps } from "../../src/app/deps";
import { dayEndsAt, liveAt } from "../../src/domain/launch/calendar";
import { sampleRules } from "../fixtures/trust-rules.sample";
import { testD1 } from "./d1";
import { fakeFetcher, fakeIdentity, fakeMail } from "./fakes";
import { LOGIN_PUBLIC_KEY } from "./login-key";
import { native } from "./native";

export const CONFIG: Config = {
  moderators: ["github:9001"], sessionSecret: "test-session-secret", loginKey: LOGIN_PUBLIC_KEY, publicOrigin: "https://voto.test", turnstileSecret: "t", turnstileSiteKey: "1x00000000000000000000AA", emailKey: "k",
  emailFrom: "voto@example.test", ownerEmail: "owner@example.test", rankerBase: "https://ranker.example.test", loginBase: "https://login.example.test",
};

export function memoryCache(): CacheLike & { size(): number } {
  const m = new Map<string, string>();
  return {
    async match(req) { const v = m.get(req.url); return v === undefined ? undefined : new Response(v); },
    async put(req, res) { m.set(req.url, await res.text()); },
    async delete(req) { return m.delete(req.url); },
    size: () => m.size,
  };
}

export function createWorld(start = liveAt("2026-12-10") + 3600_000) {
  const clock = { now: start };
  const d1 = testD1();
  const meter = new Meter(Number.POSITIVE_INFINITY); // unlimited by default; the budget tests set meter.limit
  const repos = createRepos(meteredD1(d1, meter));
  const objs = new Map<string, DayVotes>();
  const dayDbs = new Map<string, Database>();
  const alarms = new Map<string, number[]>(); // every alarm a day object was asked to set
  const dayMeter = new Meter(Number.POSITIVE_INFINITY); // what the Durable Objects spend on D1 in their own invocations (alarms, re-scores)
  const dayEnv = { DB: meteredD1(d1, dayMeter), TRUST_RULES: JSON.stringify(sampleRules) };
  const ns = native({
    idFromName: (n: string) => n,
    get: (id: any) => {
      if (!objs.has(id)) {
        const db = new Database(":memory:");
        const sql = { exec: (q: string, ...b: unknown[]) => { const rows = db.query(q).all(...(b as any[])) as any[]; return { toArray: () => rows }; } };
        dayDbs.set(id, db);
        objs.set(id, new DayVotes({ storage: { sql, getAlarm: async () => alarms.get(id)?.at(-1) ?? null, setAlarm: async (a) => void (alarms.get(id) ?? alarms.set(id, []).get(id)!).push(a) } }, dayEnv, () => clock.now));
      }
      return native({ fetch: (req: Request) => objs.get(id)!.fetch(req) });
    },
  });
  const w = {
    clock, d1, repos, dayEnv, meter, dayMeter, objs, dayDbs, alarms,
    pages: {} as Record<string, string | FetchResult>,
    turnstileOk: true,
    blocked: [] as string[],
    mail: fakeMail(),
    cache: memoryCache(),
    ai: null as null | { run: () => Promise<{ response: string }> },
    fetcherFor: null as null | ReturnType<typeof fakeFetcher>,
    seq: 0,
  };
  const deps: Deps = {
    now: () => clock.now,
    newId: () => crypto.randomUUID().replace(/^(.{14})./, "$17"), // a v7-shaped uuid is enough for tests
    config: CONFIG,
    repos,
    dayVotes: new DayVotesClient(meteredNamespace(ns, meter)), // a Durable Object call is a subrequest of the caller
    snapshots: new Snapshots(meteredCache(w.cache, meter)),
    meter,
    usage: counted(meter, async () => ({ requests: 0, d1_reads: 0 })), // a source is present by default; tests of "no source" clear it
    fetcher: () => (w.fetcherFor = fakeFetcher(w.pages, meter)),
    blocked: async (addresses) => addresses.some((a) => a && w.blocked.includes(new URL(a).hostname)),
    get ai() { return w.ai as any; },
    verifyTurnstile: counted(meter, async () => ({ ok: w.turnstileOk })),
    sendMail: counted(meter, (m: Parameters<Deps["sendMail"]>[0]) => w.mail.send(m)),
    env: { ...dayEnv },
  };
  /** Call an API route the way the Worker does. */
  async function call(method: string, path: string, opts: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) {
    const url = new URL(`https://voto.test${path}`);
    const hit = matchRoute(method, url.pathname);
    if (!hit) return new Response(JSON.stringify({ code: "resource.not_found", message: "x" }), { status: 404 });
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (method !== "GET" && !("origin" in headers)) headers.origin = "https://voto.test"; // browsers always send Origin on these methods
    if (opts.cookie) headers.cookie = opts.cookie;
    if (opts.body !== undefined) headers["content-type"] = "application/json";
    const request = new Request(url, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    return hit.route.handler({ request, url, params: hit.params, deps });
  }
  /** Creates (or finds) an account and returns its session cookie. */
  async function signIn(over: Parameters<typeof fakeIdentity>[0] = {}, activeDays = 0) {
    const id = fakeIdentity({ provider_user_id: String(1000 + ++w.seq), ...over });
    const acct = await repos.accounts.upsertFromLogin({ ...id, provider_created_at: id.provider_created_at }, clock.now);
    if (activeDays) w.d1.raw.run("update account set active_days = ? where id = ?", [activeDays, acct.id]);
    const set = await auth.cookie(sessionEnv(CONFIG), { login: "test-user", id: Number(acct.provider_user_id) }, clock.now);
    return { account: (await repos.accounts.get(acct.id))!, cookie: set.split(";")[0] };
  }
  return Object.assign(w, { deps, call, signIn });
}
export type World = ReturnType<typeof createWorld>;

/** A Maker with a live launch today (2026-12-10) and everything it needs. */
export async function liveLaunch(w: World, o: { day?: string; state?: string; makerOverrides?: object } = {}) {
  const maker = await w.signIn({ provider_user_id: String(2000 + ++w.seq), ...(o.makerOverrides ?? {}) });
  const listingId = w.deps.newId();
  const listing = {
    id: listingId, product_key: `${listingId}.example.test`, maker_id: maker.account.id, origin: "maker" as const, name: "Maker Product", tagline: "A launch",
    website_url: `https://${listingId}.example.test`, app_store_url: null, logo_url: null, category: "tools", kind: "software", platforms: ["web"], pricing_model: "free",
    plans: [], free_trial_days: null, offer_text: null, offer_ends_on: null, pricing_url: null, refunds: null, source_repo: null,
  };
  await w.repos.listings.create(listing, w.clock.now);
  const launchId = w.deps.newId();
  await w.repos.launches.create({ id: launchId, listing_id: listingId, maker_id: maker.account.id, day: o.day ?? "2026-12-10", state: o.state ?? "live" }, w.clock.now);
  if ((o.state ?? "live") === "live") w.d1.raw.run("update launch_day set state = 'live' where day = ? and state = 'scheduled'", [o.day ?? "2026-12-10"]); // a live launch lives on a live day
  return { maker, listingId, launchId, day: o.day ?? "2026-12-10" };
}

/** A moderator signed in (the allow-list in CONFIG names github:9001). */
export const signInModerator = (w: World) => w.signIn({ provider_user_id: "9001" });

/** Votes by `n` voters for a launch, then the day ends and the alarm reveals it. Returns the voters. */
export async function castAndReveal(w: World, launchId: string, day: string, n = 2) {
  const voters = [];
  for (let i = 0; i < n; i++) {
    const v = await w.signIn({}, 30);
    const res = await w.call("PUT", `/api/v1/launches/${launchId}/vote`, { cookie: v.cookie, body: { turnstile_token: "ok" } });
    if (res.status !== 200) throw new Error(`cast failed ${res.status}`);
    voters.push(v);
  }
  w.clock.now = dayEndsAt(day) + 5;
  await w.objs.get(day)!.alarm();
  return voters;
}
