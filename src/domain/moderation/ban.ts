import { Outcome } from "../errors";

/** Used by vote, submit and claim: a banned account does nothing. */
export function assertNotBanned(account: { state: "active" | "banned" }, activeBan: { id: string } | null): void {
  if (account.state === "banned" || activeBan) throw new Outcome("account.banned");
}

export type BanDecision =
  | { kind: "refused"; code: "ban.evidence_required" | "day.sealed" }
  | {
      kind: "banned";
      effects: { account_state: "banned"; launch_state: "pulled"; launch_id: string; other_listings: "untouched"; evidence: string };
    };

/** AC-18: no ban without recorded evidence, and never from a sealed day (AC-21). */
export function decideBan(i: { evidence: string; dayState: "scheduled" | "live" | "revealed" | "final"; accountId: string; launchId: string }): BanDecision {
  if (i.evidence.trim() === "") return { kind: "refused", code: "ban.evidence_required" };
  if (i.dayState !== "revealed" && i.dayState !== "final") return { kind: "refused", code: "day.sealed" };
  return { kind: "banned", effects: { account_state: "banned", launch_state: "pulled", launch_id: i.launchId, other_listings: "untouched", evidence: i.evidence } };
}

/** An upheld appeal restores everything; a dismissed one leaves the ban. */
export function decideAppeal(decision: "upheld" | "dismissed") {
  return decision === "upheld"
    ? { ban_state: "lifted" as const, account_state: "active" as const, launch_state: "revealed" as const }
    : { ban_state: "active" as const, account_state: "banned" as const, launch_state: "pulled" as const };
}
