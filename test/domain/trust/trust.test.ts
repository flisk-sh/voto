import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { rankLaunches } from "../../../src/domain/trust/rank";
import { parseTrustRules, TrustRulesUnavailable } from "../../../src/domain/trust/rules";
import { scoreVotes, type VoteInput } from "../../../src/domain/trust/score";
import { launchScore, notCounted } from "../../../src/domain/trust/totals";
import { sampleRules as rules } from "../../fixtures/trust-rules.sample";

const vote = (o: Partial<VoteInput> = {}): VoteInput => ({
  voter_id: "v" + Math.random().toString(36).slice(2), launch_id: "L1", cast_at: 1_000_000, is_self: false,
  turnstile_ok: true, provider: "github", provider_age_days: 400, voto_active_days: 30, signals: {}, ...o,
});

describe("trust rules are injected, never guessed (ADR-0011)", () => {
  test("missing or invalid secret throws a named error", () => {
    expect(() => parseTrustRules(undefined)).toThrow(TrustRulesUnavailable);
    expect(() => parseTrustRules("")).toThrow(TrustRulesUnavailable);
    expect(() => parseTrustRules("{not json")).toThrow(TrustRulesUnavailable);
    expect(() => parseTrustRules('{"version":"x"}')).toThrow(TrustRulesUnavailable);
  });
  test("a valid secret parses", () => expect(parseTrustRules(JSON.stringify(rules)).version).toBe("sample-1"));
});

describe("per-vote trust (AC-13, AC-14, AC-03b)", () => {
  const one = (o: Partial<VoteInput>) => scoreVotes([vote(o)], rules)[0];
  test("an established active account counts fully", () => {
    const r = one({});
    expect(r.trust).toBe(1);
    expect(r.reason).toBe("counted");
  });
  test("a new account with no activity counts a little, above zero and below the established one (AC-13)", () => {
    const r = one({ provider_age_days: 0, voto_active_days: 0 });
    expect(r.trust).toBeGreaterThan(0);
    expect(r.trust).toBeLessThan(one({}).trust);
    expect(r.reason).toBe("low_trust");
  });
  test("automation counts nothing (AC-14)", () => {
    expect(one({ signals: { automation: true } })).toMatchObject({ trust: 0, reason: "automated" });
  });
  test("a failed or missing browser check only lowers trust, it is not proof of automation (ADR-0006, review blocker 3)", () => {
    const ok = one({});
    const failed = one({ turnstile_ok: false });
    expect(failed.reason).not.toBe("automated");
    expect(failed.trust).toBeGreaterThan(0);
    expect(failed.trust).toBeCloseTo(ok.trust * 0.5, 10);
    expect(one({ turnstile_ok: false, provider_age_days: 0, voto_active_days: 0 }).trust).toBeGreaterThan(0); // a new account too
  });
  test("unverified_factor in the rules tunes the lowering", () => {
    const r = { ...rules, trust: { ...rules.trust, unverified_factor: 0.25 } };
    expect(scoreVotes([vote({ turnstile_ok: false })], r)[0].trust).toBeCloseTo(0.25, 10);
  });
  test("a Maker's own vote counts zero and is reason self (AC-03b)", () => {
    expect(one({ is_self: true })).toMatchObject({ trust: 0, reason: "self" });
  });
  test("a self vote that is also automated stays self", () => {
    expect(one({ is_self: true, turnstile_ok: false }).reason).toBe("self");
  });
  test("a vote matching automated and coordinated is reported as automated first (AC-15)", () => {
    const vs = [1, 2, 3].map((i) => vote({ voter_id: "c" + i, cast_at: 1000 + i, signals: i === 1 ? { network: "n1", automation: true } : { network: "n1" } }));
    const r = scoreVotes(vs, rules);
    expect(r.find((x) => x.voter_id === "c1")!.reason).toBe("automated");
    expect(r.find((x) => x.voter_id === "c2")!.reason).toBe("coordinated");
  });
  test("coordination needs enough votes inside the window with the same network key", () => {
    const mk = (n: number, gap: number) =>
      Array.from({ length: n }, (_, i) => vote({ voter_id: `k${n}-${gap}-${i}`, cast_at: i * gap, signals: { network: "same" } }));
    expect(scoreVotes(mk(3, 1000), rules).every((r) => r.reason === "coordinated" && r.trust === 0 && r.cluster_id)).toBe(true);
    expect(scoreVotes(mk(2, 1000), rules).every((r) => r.reason === "counted")).toBe(true);
    expect(scoreVotes(mk(3, 120_000), rules).every((r) => r.reason === "counted")).toBe(true);
  });
  test("a vote has no cluster id unless coordinated", () => expect(one({}).cluster_id).toBeNull());
});

describe("totals (AC-12, AC-14, AC-15)", () => {
  test("score sums trust and is not rounded, so a new account's vote adds something to ranking; no votes is 0", () => {
    expect(launchScore([])).toBe(0);
    const vs = scoreVotes([vote(), vote(), vote({ provider_age_days: 0, voto_active_days: 0 })], rules);
    expect(launchScore(vs)).toBeCloseTo(2.2, 6);
    expect(launchScore(scoreVotes([vote({ provider_age_days: 0, voto_active_days: 0 })], rules))).toBeCloseTo(0.2, 6);
    expect(launchScore(vs)).toBeCloseTo(vs.reduce((a, v) => a + v.trust, 0), 6);
  });
  test("a rival's fake votes never lower a score (AC-14)", () => {
    const good = scoreVotes([vote(), vote()], rules);
    const withBad = scoreVotes([vote(), vote(), vote({ signals: { automation: true } }), vote({ signals: { automation: true } })], rules);
    expect(launchScore(withBad)).toBe(launchScore(good));
  });
  test("not-counted groups, rounded to whole votes, self votes in none (AC-03b, AC-15)", () => {
    const vs = scoreVotes(
      [vote({ signals: { automation: true } }), vote({ signals: { automation: true } }), vote({ is_self: true }),
       vote({ provider_age_days: 0, voto_active_days: 0 }), vote({ provider_age_days: 0, voto_active_days: 0 })], rules);
    const nc = notCounted(vs);
    expect(nc).toEqual({ automated: 2, coordinated_groups: 0, low_trust_accounts: 2 });
  });
  test("an empty day gives zeros", () => expect(notCounted([])).toEqual({ automated: 0, coordinated_groups: 0, low_trust_accounts: 0 }));
});

describe("ranking (spec section 8 default)", () => {
  test("orders by score, ties share a rank and list the earlier submission first", () => {
    const r = rankLaunches([
      { launch_id: "a", score: 10, submitted_at: 3 }, { launch_id: "b", score: 12, submitted_at: 9 },
      { launch_id: "c", score: 10, submitted_at: 1 }, { launch_id: "d", score: 5, submitted_at: 2 },
    ]);
    expect(r).toEqual([
      { launch_id: "b", rank: 1 }, { launch_id: "c", rank: 2 }, { launch_id: "a", rank: 2 }, { launch_id: "d", rank: 4 },
    ]);
  });
  test("no launches, no ranks", () => expect(rankLaunches([])).toEqual([]));
});

describe("properties", () => {
  const arbVote = fc.record({
    age: fc.integer({ min: 0, max: 2000 }), act: fc.integer({ min: 0, max: 100 }), ok: fc.boolean(), self: fc.boolean(),
  });
  const mk = (a: { age: number; act: number; ok: boolean; self: boolean }, i: number) =>
    vote({ voter_id: "p" + i, provider_age_days: a.age, voto_active_days: a.act, turnstile_ok: a.ok, is_self: a.self });
  test("more account age or activity never lowers trust", () => {
    fc.assert(fc.property(arbVote, fc.integer({ min: 0, max: 500 }), fc.integer({ min: 0, max: 50 }), (a, da, db) => {
      const lo = scoreVotes([mk(a, 0)], rules)[0].trust;
      const hi = scoreVotes([mk({ ...a, age: a.age + da, act: a.act + db }, 0)], rules)[0].trust;
      expect(hi).toBeGreaterThanOrEqual(lo);
    }));
  });
  test("adding a zero-trust vote never changes a score", () => {
    fc.assert(fc.property(fc.array(arbVote, { maxLength: 20 }), (as) => {
      const base = scoreVotes(as.map(mk), rules);
      const extra = scoreVotes([...as.map(mk), vote({ voter_id: "zz", signals: { automation: true } })], rules);
      expect(launchScore(extra)).toBe(launchScore(base));
    }));
  });
  test("each group total is within half a vote of its exact missing trust, so the sum is within 1 vote per group", () => {
    fc.assert(fc.property(fc.array(arbVote, { maxLength: 30 }), (as) => {
      const sc = scoreVotes(as.map(mk), rules);
      const nc = notCounted(sc);
      const exact = (r: string) => sc.filter((s) => s.reason === r).reduce((a, s) => a + (1 - s.trust), 0);
      expect(Math.abs(nc.automated - exact("automated"))).toBeLessThanOrEqual(0.5);
      expect(Math.abs(nc.coordinated_groups - exact("coordinated"))).toBeLessThanOrEqual(0.5);
      expect(Math.abs(nc.low_trust_accounts - exact("low_trust"))).toBeLessThanOrEqual(0.5);
    }));
  });
  test("trust is always between 0 and 1", () => {
    fc.assert(fc.property(fc.array(arbVote, { maxLength: 30 }), (as) => {
      for (const s of scoreVotes(as.map(mk), rules)) { expect(s.trust).toBeGreaterThanOrEqual(0); expect(s.trust).toBeLessThanOrEqual(1); }
    }));
  });
});

describe("rules secret (AC-13, review minor 40)", () => {
  test("a floor of 0 is refused: a new account must still count a little", () => {
    const bad = { ...rules, trust: { ...rules.trust, floor: 0 } };
    expect(() => parseTrustRules(JSON.stringify(bad))).toThrow(TrustRulesUnavailable);
    expect(() => parseTrustRules(JSON.stringify({ ...rules, trust: { ...rules.trust, unverified_factor: 0 } }))).toThrow(TrustRulesUnavailable);
  });
});
