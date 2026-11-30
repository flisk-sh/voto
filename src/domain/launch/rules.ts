import { addDays, daysBetween, ptDay } from "./calendar";

export type LaunchState = "flagged" | "scheduled" | "rejected" | "live" | "revealed" | "pulled";

export const MIN_DAYS_AHEAD = 2;
export const MAX_DAYS_AHEAD = 60;

/** AC-07, AC-08: a launch day is 2 to 60 days ahead of today (PT), inclusive. */
export function validLaunchDay(today: string, day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return false;
  const n = daysBetween(today, day);
  return n >= MIN_DAYS_AHEAD && n <= MAX_DAYS_AHEAD;
}

/**
 * AC-23: the day can move until 2 days before it, and only while the launch is waiting.
 * A launch that is waiting on a day that has already started without it (approved late, or an approved relaunch that has no day yet;
 * `dayState` is not "scheduled") has no day to keep: the Maker can always pick one (spec section 8, AC-07).
 */
export function canMoveDay(now: number, launch: { day: string; state: LaunchState }, dayState?: string | null): boolean {
  if (launch.state !== "scheduled" && launch.state !== "flagged") return false;
  if (launch.state === "scheduled" && dayState && dayState !== "scheduled") return true;
  return ptDay(now) <= addDays(launch.day, -MIN_DAYS_AHEAD);
}

/** AC-23: once live, only listing facts may change. */
export function isLocked(launch: { state: LaunchState }): boolean {
  return launch.state === "live";
}

export type ApprovalOutcome = "schedule" | "pick_new_day";

/**
 * A Moderator approves a flagged launch. If its day has already gone live (the 00:00 PT tick set it live) the
 * launch cannot start; the Maker picks the next day (spec section 8, user decision ASK 8). The day's state decides,
 * not the clock: between 00:00 and 00:01 PT the day is already live (review lap 2, R15).
 */
export function approvalOutcome(dayState: string | null | undefined): ApprovalOutcome {
  return dayState && dayState !== "scheduled" ? "pick_new_day" : "schedule";
}
