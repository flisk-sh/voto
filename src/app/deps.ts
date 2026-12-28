import { type PartnerCards, readPartnerCards } from "../adapters/ads/client";
import type { AiLike } from "../adapters/ai/price-reader";
import { Snapshots } from "../adapters/cache/snapshots";
import type { D1Like } from "../adapters/d1/db";
import { uuidv7 } from "../adapters/d1/ids";
import { createRepos, type Repos } from "../adapters/d1/repos";
import { DayVotesClient } from "../adapters/dayvotes/client";
import { gate } from "../adapters/ethics/gate";
import { createGuardedFetcher, type GuardedFetcher } from "../adapters/fetcher/guarded-fetch";
import { type MailKind, sendMail } from "../adapters/mail/send";
import { counted, Meter, meteredCache, meteredD1, meteredNamespace } from "../adapters/meter";
import { verifyTurnstile } from "../adapters/turnstile/verify";
import { usageSource } from "../adapters/usage/cloudflare";

export interface Config {
  /** Moderator allow-list as "provider:provider_user_id" (sad.md section 8, Authorization). */
  moderators: string[];
  sessionSecret: string;
  loginKey: string;
  /** This site's origin: the `aud` a login token must carry (login.flisk.si writes the return address's origin there). Always has a value. */
  publicOrigin: string;
  turnstileSecret: string;
  /** Public key of the invisible browser check. Empty: the page runs no check and every vote counts with lowered trust. */
  turnstileSiteKey: string;
  emailKey: string;
  emailFrom: string;
  ownerEmail: string | null;
  /** Ranker's public stars endpoint, read by the day-start job (T15). */
  rankerBase: string;
  /** The shared Flisk login that sends back a signed token (ADR-0007). */
  loginBase: string;
}

/** Everything a request or a job needs from outside, injected so tests use fakes. */
export interface Deps {
  now(): number;
  newId(): string;
  config: Config;
  repos: Repos;
  dayVotes: Pick<DayVotesClient, "cast" | "takeBack" | "myVotes" | "votes" | "scores" | "rescore" | "rearm" | "arm">;
  snapshots: Snapshots;
  /** A fresh guarded fetcher per request or job tick: the outside-call budget is per run. */
  fetcher(): GuardedFetcher;
  ai: AiLike | null;
  /** Is one of these addresses blocked for all of Flisk (connectors ADR 0174)? */
  blocked(addresses: (string | null | undefined)[]): Promise<boolean>;
  verifyTurnstile(token: string): Promise<{ ok: boolean }>;
  sendMail(m: { to: string; kind: MailKind; subject: string; body: string }): Promise<{ sent: boolean }>;
  /** Re-scores a revealed day (T13). Wired to the Day votes object. */
  env: Record<string, unknown>;
  /** The cards of the free exchange ads.flisk.si (ADR-0015). Missing: the board shows no card. */
  partners?: () => Promise<PartnerCards>;
  /** Counts subrequests (D1, cache, outside fetches) in this invocation against the free plan's 50. Null in tests that do not measure. */
  meter?: Meter | null;
  /** Today's usage numbers for the owner alerts; none until a read-only Cloudflare analytics token exists (a secret, so not created here). */
  usage?: () => Promise<{ requests: number | null; d1_reads: number | null }>;
}

interface Env {
  DB: D1Like;
  DAY_VOTES: unknown;
  AI?: AiLike;
  SESSION_SECRET?: string;
  LOGIN_PUBLIC_KEY?: string;
  PUBLIC_ORIGIN?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  EMAIL_SERVICE_KEY?: string;
  EMAIL_FROM?: string;
  MODERATORS?: string;
  OWNER_EMAIL?: string;
  RANKER_BASE?: string;
  LOGIN_ORIGIN?: string;
  /** Where the partner cards of the board come from (ADR-0015). Empty: no card. */
  ADS_URL?: string;
  /** OPTIONAL secret: a read-only Cloudflare analytics token for the usage alerts. Without it the alerts are off and the owner is told (runbook). */
  CF_ANALYTICS_TOKEN?: string;
  CF_ACCOUNT_ID?: string;
}

export function buildDeps(env: Env, now: () => number = Date.now): Deps {
  const config: Config = {
    moderators: (env.MODERATORS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    sessionSecret: env.SESSION_SECRET ?? "",
    loginKey: env.LOGIN_PUBLIC_KEY ?? "",
    publicOrigin: env.PUBLIC_ORIGIN ?? "https://voto.flisk.si",
    turnstileSecret: env.TURNSTILE_SECRET ?? "",
    turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? "",
    emailKey: env.EMAIL_SERVICE_KEY ?? "",
    emailFrom: env.EMAIL_FROM ?? "voto@flisk.si",
    ownerEmail: env.OWNER_EMAIL ?? null,
    rankerBase: env.RANKER_BASE ?? "https://ranker.flisk.si",
    loginBase: env.LOGIN_ORIGIN ?? "https://login.flisk.si",
  };
  const cache = (globalThis as any).caches?.default;
  const meter = new Meter();
  const snapshots = new Snapshots(meteredCache(cache ?? { match: async () => undefined, put: async () => {}, delete: async () => false }, meter));
  const adsUrl = env.ADS_URL;
  return {
    now,
    newId: () => uuidv7(now()),
    config,
    repos: createRepos(meteredD1(env.DB, meter)),
    meter,
    dayVotes: new DayVotesClient(meteredNamespace(env.DAY_VOTES as any, meter)),
    snapshots,
    partners: adsUrl ? () => readPartnerCards(adsUrl, snapshots, counted(meter, (url: string, init: RequestInit) => fetch(url, init))) : undefined,
    fetcher: () => createGuardedFetcher({ meter }),
    blocked: gate(counted(meter, (url: string, init?: RequestInit) => fetch(url, init))),
    ai: env.AI ?? null,
    verifyTurnstile: counted(meter, (token: string) => verifyTurnstile(token, config.turnstileSecret)),
    sendMail: counted(meter, (m: Parameters<Deps["sendMail"]>[0]) => sendMail(m, { key: config.emailKey, from: config.emailFrom })),
    env: env as unknown as Record<string, unknown>,
    usage: (() => { const source = usageSource(env, now); return source ? counted(meter, source) : undefined; })(),
  };
}
