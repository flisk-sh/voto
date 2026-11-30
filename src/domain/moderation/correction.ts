export const CORRECTION_WINDOW_MS = 3 * 86_400_000;

/** AC-22: a revealed day can be re-scored for 3 days, then it is final. */
export function canCorrect(revealedAt: number | null, now: number): boolean {
  return revealedAt !== null && now <= revealedAt + CORRECTION_WINDOW_MS;
}
