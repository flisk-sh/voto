// The reveal: the Day votes object scores its own day in an alarm after 24:00 PT (ADR-0003, ADR-0005).

import { rankLaunches } from "../../domain/trust/rank";
import type { TrustRules } from "../../domain/trust/rules";
import { scoreVotes, type VoteInput, type VoteScore } from "../../domain/trust/score";
import { launchScore, notCounted } from "../../domain/trust/totals";
import type { DayVotesStore, ScoreRow } from "./day-votes";

export interface ResultWrite {
  launch_id: string; rank: number | null; score: number; votes_received: number;
  nc_automated: number; nc_coordinated: number; nc_low_trust: number; rules_version: string;
}
export interface DayLaunch { id: string; maker_id: string; created_at: number; state: string }
export interface RevealPorts {
  rules(): TrustRules; // throws TrustRulesUnavailable when the secret is missing
  launches(day: string): Promise<DayLaunch[]>;
  getDay(day: string): Promise<{ state: string; revealed_at: number | null } | null>;
  /** Writes the results, marks the day and its launches revealed, in one batch. */
  reveal(day: string, rows: ResultWrite[], now: number): Promise<void>;
  correct(day: string, rows: ResultWrite[], note: string, now: number): Promise<void>;
  now?: () => number;
}
export type RevealOutcome = { kind: "done" | "partial" | "before_end" | "already" };

/** Self check at reveal plus moderator overrides: a vote by the launch's Maker is self; a proven vote stays zero. */
export function scoreDay(inputs: VoteInput[], rules: TrustRules, makerOf: Map<string, string>): VoteScore[] {
  const prepared = inputs.map((v) => ({ ...v, is_self: v.is_self || makerOf.get(v.launch_id) === v.voter_id }));
  const base = scoreVotes(prepared, rules);
  return base.map((s, i) => {
    const sig = prepared[i].signals;
    if (s.reason !== "self" && sig.moderator_zeroed === true)
      return { ...s, trust: 0, reason: sig.moderator_reason === "coordinated" ? ("coordinated" as const) : ("automated" as const), cluster_id: null };
    return s;
  });
}

/** Results for every launch of the day: score, Maker totals, rank. A pulled launch gets rank NULL. */
export function buildResults(scored: ScoreRow[], launches: DayLaunch[], rulesVersion: string): ResultWrite[] {
  const byLaunch = new Map<string, ScoreRow[]>();
  for (const r of scored) (byLaunch.get(r.launch_id) ?? byLaunch.set(r.launch_id, []).get(r.launch_id)!).push(r);
  const rows = launches.map((l) => {
    const votes = (byLaunch.get(l.id) ?? []) as Pick<VoteScore, "trust" | "reason">[];
    const nc = notCounted(votes);
    return { launch_id: l.id, rank: null as number | null, score: launchScore(votes), votes_received: votes.length, nc_automated: nc.automated, nc_coordinated: nc.coordinated_groups, nc_low_trust: nc.low_trust_accounts, rules_version: rulesVersion };
  });
  const ranked = new Map(
    rankLaunches(launches.filter((l) => l.state !== "pulled").map((l) => ({ launch_id: l.id, score: rows.find((r) => r.launch_id === l.id)!.score, submitted_at: l.created_at }))).map((r) => [r.launch_id, r.rank]),
  );
  for (const r of rows) r.rank = ranked.get(r.launch_id) ?? null;
  return rows.sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.launch_id.localeCompare(b.launch_id));
}

export interface RevealOptions { chunkVotes?: number; maxChunksPerRun?: number }

export async function runReveal(store: DayVotesStore, day: string, ports: RevealPorts, opts: RevealOptions = {}): Promise<RevealOutcome> {
  const chunkVotes = opts.chunkVotes ?? 2000;
  const maxChunks = opts.maxChunksPerRun ?? 5;
  if (store.isScored()) return { kind: "already" };
  if (!store.closeForScoring()) return { kind: "before_end" };
  const rules = ports.rules(); // missing secret: the alarm fails and is retried, the day stays sealed
  const launches = await ports.launches(day);
  const makerOf = new Map(launches.map((l) => [l.id, l.maker_id]));

  for (let chunk = 0; ; chunk++) {
    const todo = store.launchesToScore(chunkVotes);
    if (todo.kind !== "ok" || todo.rows.length === 0) break;
    if (chunk >= maxChunks) return { kind: "partial" };
    const inputs = store.voteInputs(todo.rows.map((r) => r.launch_id));
    if (inputs.kind !== "ok") break;
    store.saveChunk(scoreDay(inputs.rows, rules, makerOf));
  }

  if (store.integrityViolations() > 0) throw new Error("vote integrity violated: a voter holds more than one vote for a launch");
  const scored = store.scoredRows();
  if (scored.kind !== "ok") return { kind: "before_end" };
  await ports.reveal(day, buildResults(scored.rows, launches, rules.version), (ports.now ?? Date.now)());
  store.finishScoring(); // last: a failed write above leaves the day unscored and the rerun identical
  return { kind: "done" };
}
