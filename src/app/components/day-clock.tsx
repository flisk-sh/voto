import { Text, VStack } from "@astryxdesign/core";
import { useEffect, useState } from "react";
import { formatPt } from "../lib/time";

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
  return (
    <div className="voto-clock">
      <VStack gap={1}>
        <Text color="secondary" size="sm">{left === null ? "The day ends at" : left <= 0 ? "The day has ended" : "The day ends in"}</Text>
        <div className="voto-clock-time">{left === null ? "24:00 PT" : left <= 0 ? "Counting" : timeLeft(left)}</div>
        <Text color="secondary" size="sm" className="voto-wide">{locked ? "Votes are locked." : "Votes stay sealed until then."} Next day: {formatPt(endsAt)}</Text>
      </VStack>
    </div>
  );
}
