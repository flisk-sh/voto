// Pacific Time calendar (sad.md section 8, Time). A "day" is a PT date string, YYYY-MM-DD.
const TZ = "America/Los_Angeles";
const DAY_MS = 86_400_000;

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const partsFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});

/** The Pacific Time calendar day an instant falls in. */
export function ptDay(ts: number): string {
  return dayFmt.format(ts);
}

function utcMsOfDay(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(day: string, n: number): string {
  return new Date(utcMsOfDay(day) + n * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((utcMsOfDay(to) - utcMsOfDay(from)) / DAY_MS);
}

function offsetAt(ts: number): number {
  const p = Object.fromEntries(partsFmt.formatToParts(ts).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(ts / 1000) * 1000;
}

/** The instant at which PT wall clocks show `day hh:mm` (hh may be 24 for the next midnight). */
function wallToEpoch(day: string, hh: number, mm: number): number {
  const guess = utcMsOfDay(day) + (hh * 60 + mm) * 60_000;
  let t = guess - offsetAt(guess);
  t = guess - offsetAt(t);
  return t;
}

export const liveAt = (day: string) => wallToEpoch(day, 0, 1);
export const voteLockAt = (day: string) => wallToEpoch(day, 22, 0);
export const dayEndsAt = (day: string) => wallToEpoch(day, 24, 0);

export const monthKey = (day: string) => day.slice(0, 7);

/** ISO week key, YYYY-Www, of a PT date. */
export function weekKey(day: string): string {
  const d = new Date(utcMsOfDay(day));
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow + 3); // the Thursday of this week
  const year = d.getUTCFullYear();
  const jan4 = Date.UTC(year, 0, 4);
  const week = 1 + Math.round(((d.getTime() - jan4) / DAY_MS - 3 + ((new Date(jan4).getUTCDay() + 6) % 7)) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}
