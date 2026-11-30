import { voteLockAt } from "../launch/calendar";
import type { LaunchState } from "../launch/rules";

interface Base {
  launch: { state: LaunchState; day: string; maker_id: string };
  voter: { id: string };
  activeBan: boolean;
  existingVote: boolean;
  now: number;
}

export type CastDecision =
  | { kind: "recorded"; is_self: boolean }
  | { kind: "already_voted" | "locked" | "not_live" | "banned" };

/** US-02 decision branches. Order: banned, not live, locked at 22:00 PT, already voted, recorded. */
export function decideCast(i: Base): CastDecision {
  if (i.activeBan) return { kind: "banned" };
  if (i.launch.state !== "live") return { kind: "not_live" };
  if (i.now >= voteLockAt(i.launch.day)) return { kind: "locked" };
  if (i.existingVote) return { kind: "already_voted" };
  return { kind: "recorded", is_self: i.voter.id === i.launch.maker_id }; // AC-03b: same response as any vote
}

export type TakeBackDecision = { kind: "removed" | "locked" | "not_found" | "banned" };

export function decideTakeBack(i: Base): TakeBackDecision {
  if (i.activeBan) return { kind: "banned" };
  if (i.launch.state !== "live" || i.now >= voteLockAt(i.launch.day)) return { kind: "locked" };
  return { kind: i.existingVote ? "removed" : "not_found" };
}
