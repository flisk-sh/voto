import { dayEndsAt } from "../launch/calendar";

export const VOTE_DETAIL_DAYS = 30;

/** AC-21: per-vote detail opens only after the reveal. */
export function canSeeVoteDetail(dayState: "scheduled" | "live" | "revealed" | "final"): boolean {
  return dayState === "revealed" || dayState === "final";
}

/** Day votes data is deleted 30 days after the day (data-model). */
export function voteDetailExpired(day: string, now: number): boolean {
  return now > dayEndsAt(day) + VOTE_DETAIL_DAYS * 86_400_000;
}
