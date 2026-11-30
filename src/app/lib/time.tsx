import { useEffect, useState } from "react";

const PT = "America/Los_Angeles";
// Built once: making an Intl.DateTimeFormat costs far more than formatting with it, and a page prints several times (review lap 3, CPU).
const PT_FORMAT = new Intl.DateTimeFormat("en-US", { timeZone: PT, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h12" });
const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
/** "Dec 9, 6:00 PM PT" for an instant. The Pacific Time calendar is the one every rule uses (sad.md section 8). */
export function formatPt(ts: number | string): string {
  // Built from the parts by hand: the ready-made en-US string differs between ICU versions (a narrow no-break space before PM),
  // and the server and the browser must print the same text or React warns on hydration (review lap 2, R19).
  const parts = Object.fromEntries(
    PT_FORMAT.formatToParts(new Date(ts)).map((p) => [p.type, p.value]),
  );
  return `${parts.month} ${parts.day}, ${parts.hour}:${parts.minute} ${String(parts.dayPeriod).toUpperCase().replace(/\./g, "")} PT`;
}
export function formatPtDay(day: string): string {
  return DAY_FORMAT.format(new Date(`${day}T00:00:00Z`));
}

/** Pacific Time on the server; the reader's own time is added beside it once the page runs in their browser (sad.md section 8, Time). */
export function PtTime({ at }: { at: string }) {
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    setLocal(new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(at)));
  }, [at]);
  return (
    <time dateTime={at}>
      {formatPt(at)}
      {local ? ` (${local} for you)` : ""}
    </time>
  );
}
