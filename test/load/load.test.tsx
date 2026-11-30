import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { DayVotesStore, type SqlLike } from "../../src/adapters/dayvotes/day-votes";
import { type ResultWrite, type RevealPorts, runReveal } from "../../src/adapters/dayvotes/reveal";
import { renderPage } from "../../src/app/render";
import { dayEndsAt, liveAt } from "../../src/domain/launch/calendar";
import { sampleRules } from "../fixtures/trust-rules.sample";
import { createWorld, liveLaunch } from "../support/world";

// Targets from spec section 6 and sad.md section 11. The numbers are printed so they can go in the PR description.
const BURST_PER_SECOND = 50;
const BURST_SECONDS = 300;
const REVEAL_VOTES = 20_000;
const REVEAL_BUDGET_MS = 15 * 60_000;
const RENDER_CPU_BUDGET_MS = 10; // the free plan's CPU time per request; a fixed number, no setting to loosen it
const DAY = "2026-12-10";

const sqlOf = (db: Database): SqlLike => ({ exec: (q, ...b) => { const rows = db.query(q).all(...(b as any[])) as any[]; return { toArray: () => rows }; } });
function store(now = liveAt(DAY) + 3600_000) {
  const db = new Database(":memory:");
  const clock = { now };
  return { s: new DayVotesStore(sqlOf(db), DAY, () => clock.now), clock, db };
}
const voter = (i: number) => ({ id: `v${i}`, provider: "github" as const, provider_age_days: 30 + (i % 900), voto_active_days: i % 120 });
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)]!;

describe("throughput: 50 votes per second for 5 minutes (spec section 6, Throughput)", () => {
  test(`${BURST_PER_SECOND * BURST_SECONDS} votes into the Day votes store, one second of burst at a time`, () => {
    const { s, clock } = store();
    const launches = Array.from({ length: 40 }, (_, i) => `L${i}`);
    const perSecondMs: number[] = [];
    let n = 0;
    for (let sec = 0; sec < BURST_SECONDS; sec++) {
      const t0 = performance.now();
      for (let k = 0; k < BURST_PER_SECOND; k++, n++) {
        const out = s.cast({ voter: voter(n), launch_id: launches[n % launches.length]!, is_self: false, turnstile_ok: true, signals: {} });
        if (out.kind !== "recorded") throw new Error(`vote ${n} was ${out.kind}`);
      }
      perSecondMs.push(performance.now() - t0);
      clock.now += 1000;
    }
    const worst = Math.max(...perSecondMs);
    console.log(`[load] ${n} votes: p95 ${p95(perSecondMs).toFixed(1)} ms and worst ${worst.toFixed(1)} ms of work per simulated second`);
    expect(n).toBe(BURST_PER_SECOND * BURST_SECONDS);
    expect(worst).toBeLessThan(1000); // one second of burst is handled in well under one second of work
    expect(s.myVotes("v0")).toEqual(["L0"]);
  });
});

describe("reveal: 20,000 votes finish inside 15 minutes (spec section 6, Reveal)", () => {
  test("scoring in chunks across alarm runs writes every launch once", async () => {
    const { s, clock } = store();
    const launches = Array.from({ length: 60 }, (_, i) => ({ id: `L${i}`, maker_id: `m${i}`, created_at: i, state: "live" }));
    for (let i = 0; i < REVEAL_VOTES; i++) s.cast({ voter: voter(i), launch_id: launches[i % launches.length]!.id, is_self: false, turnstile_ok: i % 17 !== 0, signals: {} });
    clock.now = dayEndsAt(DAY) + 5;
    const written: ResultWrite[][] = [];
    const ports: RevealPorts = {
      rules: () => sampleRules, launches: async () => launches, getDay: async () => null,
      reveal: async (_d, rows) => { written.push(rows); }, correct: async (_d, rows) => { written.push(rows); },
    };
    const t0 = performance.now();
    let runs = 0;
    let outcome = await runReveal(s, DAY, ports);
    runs++;
    while (outcome.kind === "partial" && runs < 50) {
      outcome = await runReveal(s, DAY, ports);
      runs++;
    }
    const took = performance.now() - t0;
    console.log(`[load] reveal of ${REVEAL_VOTES} votes: ${took.toFixed(0)} ms in ${runs} run(s)`);
    expect(outcome.kind).toBe("done");
    expect(took).toBeLessThan(REVEAL_BUDGET_MS);
    expect(written.length).toBe(1);
    expect(written[0]!.length).toBe(launches.length);
    expect(written[0]!.reduce((n, r) => n + r.votes_received, 0)).toBe(REVEAL_VOTES);
  });
});

describe("render CPU: a board and a listing page against the 10 ms budget (sad.md section 11, RISK 10 ms CPU)", () => {
  const setup = async (n = 30) => {
    const w = createWorld();
    let first = "";
    for (let i = 0; i < n; i++) first = (await liveLaunch(w)).listingId;
    return { w, first };
  };
  /**
   * What the Worker does for a request: `renderPage` and the response body (not the test helper that also strips the markup to text,
   * which cost about as much as the render itself). CPU of the main thread only (`process.threadCpuUsage`): the engine's background GC and JIT threads are not the isolate's CPU time and
   * made the numbers jump with machine load. In-process SQLite is still counted, so it over-counts what Workers bills (D1 is I/O there). Warmed up 20 times, then 5 rounds of 30 samples with a full GC before each round (so one round
   * does not pay for the garbage of the one before); the p95 of all 150 samples must stay under the budget (review lap 3).
   */
  const cpuP95 = async (once: () => Promise<unknown>, rounds = 5, per = 30) => {
    for (let i = 0; i < 20; i++) await once();
    const xs: number[] = [];
    for (let r = 0; r < rounds; r++) {
      Bun.gc(true);
      for (let i = 0; i < per; i++) {
        const t0 = process.threadCpuUsage();
        await once();
        const d = process.threadCpuUsage(t0);
        xs.push((d.user + d.system) / 1000);
      }
    }
    return p95(xs);
  };
  const render = (w: ReturnType<typeof createWorld>, path: string, cookie?: string) => async () => (await renderPage(new Request(`https://voto.test${path}`, { headers: cookie ? { cookie } : {} }), w.deps)).text();

  test("the board for a visitor AND for a signed-in person is the stored page and costs well under the budget (ASK 2)", async () => {
    const { w } = await setup();
    const cookie = (await w.signIn()).cookie;
    await render(w, "/")();
    const visitor = await cpuP95(render(w, "/"));
    const signedIn = await cpuP95(render(w, "/", cookie));
    console.log(`[load] render CPU p95 (Bun, warm): stored board, visitor ${visitor.toFixed(2)} ms, signed in ${signedIn.toFixed(2)} ms (budget ${RENDER_CPU_BUDGET_MS} ms)`);
    expect(visitor).toBeLessThan(RENDER_CPU_BUDGET_MS);
    expect(signedIn).toBeLessThan(RENDER_CPU_BUDGET_MS);
  });
  test("the listing page is inside the budget", async () => {
    const { w, first } = await setup();
    const listing = await cpuP95(render(w, `/listings/${first}`));
    console.log(`[load] render CPU p95 (Bun, warm): listing ${listing.toFixed(2)} ms (budget ${RENDER_CPU_BUDGET_MS} ms)`);
    expect(listing).toBeLessThan(RENDER_CPU_BUDGET_MS);
  });
  // The request that finds no stored board renders it. The threshold is the real 10 ms budget, not a loosened one. The server renders a
  // light page and the launch list as data; the browser draws the rows (review lap 2, R5, user decision ASK 6). Before that, 30 rows
  // rendered by the server measured about 13 ms at p50 and 24 ms at p95 in Bun.
  for (const n of [30, 40]) // spec section 8: a day is revisited when it passes 40 launches
    test(`the request that has to render the board (a stored page was not found) is inside the real budget, ${n} launches`, async () => {
      const { w } = await setup(n);
      const day = "2026-12-10";
      const miss = await cpuP95(async () => {
        w.clock.now += 1; // a new version of the day: no stored page matches
        await w.repos.launches.touchDay(day, w.clock.now);
        return render(w, "/")();
      });
      console.log(`[load] render CPU p95 (Bun, warm): board render on a cache miss, ${n} launches ${miss.toFixed(2)} ms (budget ${RENDER_CPU_BUDGET_MS} ms)`);
      expect(miss).toBeLessThan(RENDER_CPU_BUDGET_MS);
    });
});
