// What counts against one invocation's subrequests, and where the numbers come from. Checked against Cloudflare's documentation on
// 2026-11-29: Workers limits (developers.cloudflare.com/workers/platform/limits/, "Subrequests": 50 per request on the Free plan) and D1
// limits (developers.cloudflare.com/d1/platform/limits/). Those pages say that every fetch() to another service and every Cache API call
// counts toward the 50, and that the 51st throws "Too many subrequests". They say nothing on Durable Object calls or on D1 `batch()`:
// the meter counts a Durable Object call as one and a `batch()` as one, as an UNVERIFIED assumption. The pages are the only evidence: nothing
// here was measured on a deployed Worker, and the free plan's CPU time per cron invocation is not measured either (runbook, "Limits to
// re-check"). The meter counts every call it can see so a job can stop before the quota and carry on at the next tick.
import type { CacheLike } from "./cache/snapshots";
import type { D1Like, D1Stmt } from "./d1/db";

/** 50 is the hard limit; 46 leaves a margin of 4 for calls made by code that never meets the meter (the platform's own). */
export const SUBREQUEST_LIMIT = 46;

export class Meter {
  n = 0;
  /** The platform's hard limit when tests emulate it: the call after it throws, as on Workers. Never set in production. */
  cap = Number.POSITIVE_INFINITY;
  constructor(public limit = SUBREQUEST_LIMIT) {}
  hit(k = 1) {
    this.n += k;
    if (this.n > this.cap) throw new Error("Too many subrequests");
  }
  left() { return Math.max(0, this.limit - this.n); }
  reset() { this.n = 0; }
}

/** One counted call: a Durable Object call, an email, a usage query, a Turnstile or login check are outside fetches of the invocation. */
export function counted<A extends unknown[], R>(meter: Meter, fn: (...a: A) => R): (...a: A) => R {
  return (...a) => { meter.hit(); return fn(...a); };
}

/** A Durable Object namespace whose every stub call counts as a subrequest of the invocation that makes it. */
export function meteredNamespace<T extends { get(id: never): { fetch(r: Request): Promise<Response> } }>(ns: T, meter: Meter): T {
  if (!ns) return ns; // a test environment without the binding
  return new Proxy(ns, {
    get: (target, prop, recv) => {
      if (prop !== "get") return Reflect.get(target, prop, recv);
      return (id: never) => {
        const stub = target.get(id);
        return { ...stub, fetch: (r: Request) => { meter.hit(); return stub.fetch(r); } };
      };
    },
  });
}

export function meteredD1(db: D1Like, meter: Meter): D1Like {
  const wrap = (s: D1Stmt): D1Stmt & { raw: D1Stmt } => ({
    raw: s,
    bind: (...v) => wrap(s.bind(...v)),
    first: (() => { meter.hit(); return s.first(); }) as D1Stmt["first"],
    all: (() => { meter.hit(); return s.all(); }) as D1Stmt["all"],
    run: () => { meter.hit(); return s.run(); },
  });
  return {
    prepare: (sql) => wrap(db.prepare(sql)),
    batch: (stmts) => { meter.hit(); return db.batch(stmts.map((s) => (s as any).raw ?? s)); }, // one batch is one query
  };
}

export function meteredCache(cache: CacheLike, meter: Meter): CacheLike {
  return {
    match: (r) => { meter.hit(); return cache.match(r); },
    put: (r, res) => { meter.hit(); return cache.put(r, res); },
    delete: (r) => { meter.hit(); return cache.delete(r); },
  };
}
