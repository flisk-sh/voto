import { useEffect, useState } from "react";

/** "5 h 12 min" until an instant; "less than a minute" at the very end. */
export function timeLeft(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "less than a minute";
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

/** How long the votes stay sealed. The page is cached for everybody, so the server prints the moment itself and the browser counts down to it. */
export function DayClock({ endsAt, locked }: { endsAt: string; locked: boolean }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);
  const left = now === null ? null : Date.parse(endsAt) - now;
  const when = left === null ? <>Results open at <b>24:00 PT</b></> : left <= 0 ? <b>The day has ended. Counting the votes.</b> : <>Results open in <b>{timeLeft(left)}</b></>;
  return <p className="voto-clock">{when}{locked && (left === null || left > 0) ? ". Voting is closed for today." : null}</p>;
}
