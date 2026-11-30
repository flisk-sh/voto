import type { VoteScore } from "./score";

export interface NotCounted {
  automated: number;
  coordinated_groups: number;
  low_trust_accounts: number;
}

/** Score of one launch: the sum of its votes' trust, NOT rounded, so ranking and ties use the real value (AC-12, AC-13). Rounded only for display. */
export function launchScore(votes: Pick<VoteScore, "trust">[]): number {
  return Math.round(votes.reduce((a, v) => a + v.trust, 0) * 1e6) / 1e6; // 1e-6 removes float noise only
}

/** Missing trust per broad reason, rounded to whole votes (AC-15). Self votes are in no group (AC-03b). */
export function notCounted(votes: Pick<VoteScore, "trust" | "reason">[]): NotCounted {
  const missing = (reason: string) => Math.round(votes.filter((v) => v.reason === reason).reduce((a, v) => a + (1 - v.trust), 0));
  return { automated: missing("automated"), coordinated_groups: missing("coordinated"), low_trust_accounts: missing("low_trust") };
}
