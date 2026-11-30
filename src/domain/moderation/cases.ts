export type CaseKind = "flagged_submission" | "report" | "appeal" | "relaunch_request" | "ban_review";
export type Decision = "approved" | "rejected" | "upheld" | "dismissed" | "banned";

const ALLOWED: Record<CaseKind, Decision[]> = {
  flagged_submission: ["approved", "rejected"],
  relaunch_request: ["approved", "rejected"],
  report: ["approved", "rejected", "dismissed"],
  appeal: ["upheld", "dismissed"],
  ban_review: ["dismissed"], // a ban itself goes through createBan
};

export type CaseDecision =
  | { kind: "decided"; decision: Decision }
  | { kind: "refused"; code: "case.already_decided" | "validation.failed" };

/** open -> decided exactly once; a decision needs a reason (a reject always does). */
export function decideCase(c: { kind: CaseKind; state: "open" | "decided" }, decision: Decision, reason: string): CaseDecision {
  if (c.state === "decided") return { kind: "refused", code: "case.already_decided" };
  if (!ALLOWED[c.kind].includes(decision) || reason.trim() === "") return { kind: "refused", code: "validation.failed" };
  return { kind: "decided", decision };
}

export const REPORT_REASONS = ["spam", "wrong", "organized_votes"] as const;
export function validReportReason(r: string): r is (typeof REPORT_REASONS)[number] {
  return (REPORT_REASONS as readonly string[]).includes(r);
}
