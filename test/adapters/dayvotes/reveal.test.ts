import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { createRepos } from "../../../src/adapters/d1/repos";
import { d1RevealPorts } from "../../../src/adapters/d1/reveal-ports";
import { DayVotesStore, type SqlLike } from "../../../src/adapters/dayvotes/day-votes";
import { rewriteRanks } from "../../../src/adapters/dayvotes/ranks";
import { rescoreDay } from "../../../src/adapters/dayvotes/rescore";
import { type ResultWrite, type RevealPorts, runReveal } from "../../../src/adapters/dayvotes/reveal";
import { Outcome } from "../../../src/domain/errors";
import { dayEndsAt, liveAt } from "../../../src/domain/launch/calendar";
import { loadTrustRules } from "../../../src/domain/trust/loader";
import { TrustRulesUnavailable } from "../../../src/domain/trust/rules";
import { aLaunch, aListing, anAccount, NOW } from "../../fixtures";
import { sampleRules } from "../../fixtures/trust-rules.sample";
import { testD1 } from "../../support/d1";

const DAY = "2026-12-10";
const sqlOf = (db: Database): SqlLike => ({ exec: (q, ...b) => { const rows = db.query(q).all(...(b as any[])) as any[]; return { toArray: () => rows }; } });
function day(now = liveAt(DAY) + 1000) {
  const db = new Database(":memory:");
  const clock = { now };
  return { store: new DayVotesStore(sqlOf(db), DAY, () => clock.now), clock, db };
}
const v = (id: string, o: object = {}) => ({ id, provider: "github" as const, provider_age_days: 400, voto_active_days: 30, ...o });
const castVote = (s: DayVotesStore, id: string, launch: string, o: { voter?: object; turnstile_ok?: boolean; is_self?: boolean; signals?: Record<string, unknown> } = {}) =>
  s.cast({ voter: v(id, o.voter), launch_id: launch, is_self: !!o.is_self, turnstile_ok: o.turnstile_ok ?? true, signals: o.signals ?? {} });

function ports(launches: { id: string; maker_id: string; created_at: number; state: string }[], opts: { failFirstWrite?: boolean; rules?: () => any } = {}) {
  const written: { day: string; rows: ResultWrite[] }[] = [];
  let failed = false;
  const p: RevealPorts & { written: typeof written } = {
    written,
    rules: opts.rules ?? (() => sampleRules),
    launches: async () => launches,
    getDay: async () => null,
    reveal: async (d, rows) => { if (opts.failFirstWrite && !failed) { failed = true; throw new Error("d1 down"); } written.push({ day: d, rows }); },
    correct: async (d, rows) => { written.push({ day: d, rows }); },
  };
  return p;
}
const L = (id: string, maker = "m-" + id, created_at = 1, state = "live") => ({ id, maker_id: maker, created_at, state });

describe("loadTrustRules (ADR-0011)", () => {
  test("reads the secret from the environment, never a guess", () => {
    expect(loadTrustRules({ TRUST_RULES: JSON.stringify(sampleRules) }).version).toBe("sample-1");
    expect(() => loadTrustRules({})).toThrow(TrustRulesUnavailable);
  });
});

describe("reveal (AC-12 to AC-15)", () => {
  test("established, new and automated voters give the right scores and Maker totals by group", async () => {
    const { store, clock } = day();
    for (let i = 0; i < 4; i++) castVote(store, "est" + i, "A");
    for (let i = 0; i < 5; i++) castVote(store, "new" + i, "A", { voter: { provider_age_days: 0, voto_active_days: 0 } });
    for (let i = 0; i < 3; i++) castVote(store, "bot" + i, "A", { signals: { automation: true } });
    castVote(store, "m-A", "A", { is_self: true });
    castVote(store, "est9", "B");
    clock.now = dayEndsAt(DAY) + 60_000;
    const p = ports([L("A", "m-A", 1), L("B", "m-B", 2), L("C", "m-C", 3)]);
    expect(await runReveal(store, DAY, p)).toEqual({ kind: "done" });
    const rows = p.written[0].rows;
    const A = rows.find((r) => r.launch_id === "A")!;
    // 4 established (4.0) + 5 new at trust 0.2 (1.0) = 5; bots and the maker's own vote add nothing
    expect(A.score).toBe(5);
    expect(A.votes_received).toBe(13);
    expect(A.nc_automated).toBe(3);
    expect(A.nc_low_trust).toBe(4); // 5 x 0.8 = 4 missing
    expect(A.nc_coordinated).toBe(0);
    expect(rows.find((r) => r.launch_id === "B")).toMatchObject({ score: 1, rank: 2, votes_received: 1 });
    expect(A.rank).toBe(1);
    expect(rows.find((r) => r.launch_id === "C")).toMatchObject({ score: 0, votes_received: 0, nc_automated: 0, rank: 3 });
    expect(A.rules_version).toBe("sample-1");
    expect(store.isScored()).toBe(true);
  });
  test("a long-standing voter adds more than a new one, and a new one still adds something (AC-13)", async () => {
    const { store, clock } = day();
    castVote(store, "old", "A"); castVote(store, "fresh", "B", { voter: { provider_age_days: 0, voto_active_days: 0 } });
    clock.now = dayEndsAt(DAY) + 1;
    const p = ports([L("A"), L("B")]);
    await runReveal(store, DAY, p);
    const rows = Object.fromEntries(p.written[0].rows.map((r) => [r.launch_id, r]));
    expect(rows.A.score).toBe(1);
    expect(rows.B.score).toBeCloseTo(0.2, 6); // not rounded before ranking: the vote counts a little, not nothing
    const scores = (store.voteScores("B") as any).rows;
    expect(scores[0].trust).toBeGreaterThan(0);
  });
  test("a launch pulled before scoring is excluded from ranks (rank null)", async () => {
    const { store, clock } = day();
    castVote(store, "e1", "A"); castVote(store, "e2", "P");
    clock.now = dayEndsAt(DAY) + 1;
    const p = ports([L("A"), L("P", "m-P", 2, "pulled")]);
    await runReveal(store, DAY, p);
    const rows = Object.fromEntries(p.written[0].rows.map((r) => [r.launch_id, r]));
    expect(rows.A.rank).toBe(1);
    expect(rows.P.rank).toBeNull();
  });
  test("ties share a rank, the earlier submission first", async () => {
    const { store, clock } = day();
    castVote(store, "e1", "A"); castVote(store, "e2", "B");
    clock.now = dayEndsAt(DAY) + 1;
    const p = ports([L("A", "m", 5), L("B", "m2", 1)]);
    await runReveal(store, DAY, p);
    expect(p.written[0].rows.map((r) => [r.launch_id, r.rank]).sort()).toEqual([["A", 1], ["B", 1]]);
  });
  test("before the day ends nothing is read or written", async () => {
    const { store } = day();
    castVote(store, "e1", "A");
    const p = ports([L("A")]);
    expect(await runReveal(store, DAY, p)).toEqual({ kind: "before_end" });
    expect(p.written).toHaveLength(0);
    expect(store.isScored()).toBe(false);
  });
  test("a 20,000-vote day scores in several alarm runs and matches a single run", async () => {
    const build = () => {
      const { store, clock, db } = day();
      for (let i = 0; i < 20_000; i++) castVote(store, "v" + i, "L" + (i % 40), { turnstile_ok: i % 17 !== 0, voter: { provider_age_days: i % 500, voto_active_days: i % 20 } });
      clock.now = dayEndsAt(DAY) + 1;
      return { store, db };
    };
    const launches = Array.from({ length: 40 }, (_, i) => L("L" + i, "m" + i, i));
    const a = build(), b = build();
    const pa = ports(launches), pb = ports(launches);
    const kinds: string[] = [];
    for (let i = 0; i < 100; i++) { const r = await runReveal(a.store, DAY, pa, { chunkVotes: 3000, maxChunksPerRun: 1 }); kinds.push(r.kind); if (r.kind === "done") break; }
    expect(kinds.filter((k) => k === "partial").length).toBeGreaterThanOrEqual(5);
    expect(kinds.at(-1)).toBe("done");
    await runReveal(b.store, DAY, pb, { chunkVotes: 100_000 });
    expect(pa.written[0].rows).toEqual(pb.written[0].rows);
  });
  test("a failed D1 write leaves the day unscored; the rerun produces the same rows (alarm runs twice)", async () => {
    const { store, clock } = day();
    castVote(store, "e1", "A"); castVote(store, "e2", "A");
    clock.now = dayEndsAt(DAY) + 1;
    const p = ports([L("A")], { failFirstWrite: true });
    await expect(runReveal(store, DAY, p)).rejects.toThrow("d1 down");
    expect(store.isScored()).toBe(false);
    expect(await runReveal(store, DAY, p)).toEqual({ kind: "done" });
    expect(p.written).toHaveLength(1);
    expect(p.written[0].rows[0]).toMatchObject({ launch_id: "A", score: 2, votes_received: 2 });
    expect(await runReveal(store, DAY, p)).toEqual({ kind: "already" });
    expect(p.written).toHaveLength(1);
  });
  test("a missing rules secret fails the alarm and the day stays sealed", async () => {
    const { store, clock } = day();
    castVote(store, "e1", "A"); clock.now = dayEndsAt(DAY) + 1;
    const p = ports([L("A")], { rules: () => { throw new TrustRulesUnavailable("not set"); } });
    await expect(runReveal(store, DAY, p)).rejects.toBeInstanceOf(TrustRulesUnavailable);
    expect(p.written).toHaveLength(0);
    expect(store.isScored()).toBe(false);
    expect(store.votesForLaunch("A")).toEqual({ kind: "sealed" });
  });
});

describe("correction (AC-22)", () => {
  async function revealed() {
    const { store, clock } = day();
    for (let i = 0; i < 3; i++) castVote(store, "e" + i, "A");
    castVote(store, "e0", "B"); castVote(store, "e1", "B"); castVote(store, "e2", "B");
    clock.now = dayEndsAt(DAY) + 1;
    const p = ports([L("A", "m", 1), L("B", "n", 2)]);
    p.now = () => clock.now;
    await runReveal(store, DAY, p);
    return { store, clock, p, revealedAt: clock.now };
  }
  test("zeroes the listed voters, re-ranks and records the note", async () => {
    const { store, clock, p, revealedAt } = await revealed();
    p.getDay = async () => ({ state: "revealed", revealed_at: revealedAt });
    clock.now = revealedAt + 86_400_000;
    const out = await rescoreDay(store, DAY, p, { zeroed: [{ launch_id: "A", voter_ids: ["e0", "e1", "nobody"] }], note: "organized votes" });
    expect(out).toEqual({ kind: "corrected" });
    const rows = Object.fromEntries(p.written.at(-1)!.rows.map((r) => [r.launch_id, r]));
    expect(rows.A.score).toBe(1);
    expect(rows.A.nc_automated).toBe(2);
    expect(rows.B.score).toBe(3);
    expect(rows.B.rank).toBe(1);
    expect(rows.A.rank).toBe(2);
    expect((store.voteScores("A") as any).rows.filter((r: any) => r.trust === 0).map((r: any) => r.voter_id).sort()).toEqual(["e0", "e1"]);
  });
  test("after the 3-day window it is final", async () => {
    const { store, clock, p, revealedAt } = await revealed();
    p.getDay = async () => ({ state: "revealed", revealed_at: revealedAt });
    clock.now = revealedAt + 3 * 86_400_000 + 1;
    const e = await rescoreDay(store, DAY, p, { zeroed: [{ launch_id: "A", voter_ids: ["e0"] }], note: "x" }).catch((x) => x);
    expect(e).toBeInstanceOf(Outcome);
    expect(e.code).toBe("day.final");
  });
  test("a day that is not revealed yet is sealed", async () => {
    const { store } = day();
    const p = ports([L("A")]);
    const e = await rescoreDay(store, DAY, p, { zeroed: [{ launch_id: "A", voter_ids: ["e0"] }], note: "x" }).catch((x) => x);
    expect(e.code).toBe("day.sealed");
  });
});

describe("D1 reveal ports and rank rewrite", () => {
  test("results, day state and launch states are written in one batch; ranks rewritten after a pull and restore (AC-18)", async () => {
    const repos = createRepos(testD1());
    await repos.accounts.upsertFromLogin(anAccount({ id: "acct-maker" }), NOW);
    for (const id of ["l1", "l2"]) await repos.listings.create(aListing({ id }), NOW);
    await repos.launches.create(aLaunch({ id: "x1", listing: "l1", day: DAY, state: "live" }), 10);
    await repos.launches.create(aLaunch({ id: "x2", listing: "l2", day: DAY, state: "live" }), 20);
    const { store, clock } = day();
    castVote(store, "a", "x1"); castVote(store, "b", "x2"); castVote(store, "c", "x2");
    clock.now = dayEndsAt(DAY) + 1;
    const p = d1RevealPorts(repos, () => sampleRules);
    await runReveal(store, DAY, p);
    expect((await repos.launches.getDay(DAY))!.state).toBe("revealed");
    expect((await repos.launches.get("x1"))!.state).toBe("revealed");
    expect((await repos.launches.listResults(DAY)).map((r) => [r.launch_id, r.rank])).toEqual([["x2", 1], ["x1", 2]]);
    await repos.launches.setState("x2", "pulled", clock.now);
    await rewriteRanks(repos, DAY, clock.now);
    expect((await repos.launches.listResults(DAY)).map((r) => [r.launch_id, r.rank])).toEqual([["x1", 1], ["x2", null]]);
    await repos.launches.setState("x2", "revealed", clock.now);
    await rewriteRanks(repos, DAY, clock.now);
    expect((await repos.launches.listResults(DAY)).map((r) => [r.launch_id, r.rank])).toEqual([["x2", 1], ["x1", 2]]);
  });
});

import { DayVotes } from "../../../src/adapters/dayvotes/DayVotes";

describe("alarm wiring", () => {
  test("the object's alarm reveals its own day into D1 with the rules from the secret", async () => {
    const d1 = testD1();
    const repos = createRepos(d1);
    await repos.accounts.upsertFromLogin(anAccount({ id: "acct-maker" }), NOW);
    await repos.listings.create(aListing({ id: "l1" }), NOW);
    await repos.launches.create(aLaunch({ id: "x1", listing: "l1", day: DAY, state: "live" }), 10);
    const db = new Database(":memory:");
    const clock = { now: liveAt(DAY) + 1000 };
    const alarms: number[] = [];
    const obj = new DayVotes({ storage: { sql: sqlOf(db), setAlarm: async (a) => void alarms.push(a) } }, { DB: d1, TRUST_RULES: JSON.stringify(sampleRules) }, () => clock.now);
    for (const id of ["a", "b"]) await obj.fetch(new Request("https://x/", { method: "POST", body: JSON.stringify({ op: "cast", day: DAY, input: { voter: v(id), launch_id: "x1", is_self: false, turnstile_ok: true, signals: {} } }) }));
    clock.now = dayEndsAt(DAY) + 5;
    await obj.alarm();
    expect((await repos.launches.getResult("x1"))!.score).toBe(2);
    expect((await repos.launches.getDay(DAY))!.state).toBe("revealed");
    expect(alarms.at(-1)).toBe(dayEndsAt(DAY) + 30 * 86_400_000);
  });
  test("a missing secret makes the alarm fail so the platform retries", async () => {
    const db = new Database(":memory:");
    const clock = { now: dayEndsAt(DAY) + 5 };
    const obj = new DayVotes({ storage: { sql: sqlOf(db), setAlarm: async () => {} } }, { DB: testD1() }, () => clock.now);
    await obj.fetch(new Request("https://x/", { method: "POST", body: JSON.stringify({ op: "myVotes", day: DAY, voter_id: "a" }) }));
    await expect(obj.alarm()).rejects.toBeInstanceOf(TrustRulesUnavailable);
  });
});
