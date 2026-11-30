import { addDays, monthKey, weekKey } from "./calendar";

export type PeriodKind = "week" | "month";
export interface Period { kind: PeriodKind; key: string; first: string; last: string }

/** The ISO week (Monday to Sunday) a PT day falls in. */
export function weekOf(day: string): Period {
  const dow = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  const first = addDays(day, -dow);
  return { kind: "week", key: weekKey(day), first, last: addDays(first, 6) };
}

/** The calendar month a PT day falls in. */
export function monthOf(day: string): Period {
  const first = `${monthKey(day)}-01`;
  const [y, m] = first.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { kind: "month", key: monthKey(day), first, last };
}
