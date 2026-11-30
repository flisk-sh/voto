// The board is one cached page; each browser shuffles it locally with a seed from the person and the day (ADR-0004).
// Same person, same day, same order. Nothing here talks to the server.

function fnv1a(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h >>> 0;
}
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A new array in the order this seed gives (Fisher-Yates). The input is not changed. */
export function shuffleFor<T>(seed: string, items: readonly T[]): T[] {
  const out = [...items];
  const rand = mulberry32(fnv1a(seed));
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The seed: a stable id for the person (their account, or a random id kept in the browser) plus the launch day. */
export const shuffleSeed = (personId: string, day: string) => `${personId}|${day}`;
