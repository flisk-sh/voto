export interface RankInput { launch_id: string; score: number; submitted_at: number }
export interface Ranked { launch_id: string; rank: number }

/** Ties share a rank (1, 2, 2, 4) and list the earlier submission first (spec section 8 default). */
export function rankLaunches(rows: RankInput[]): Ranked[] {
  const sorted = [...rows].sort((a, b) => b.score - a.score || a.submitted_at - b.submitted_at || a.launch_id.localeCompare(b.launch_id));
  let rank = 0;
  let prev: number | null = null;
  return sorted.map((r, i) => {
    if (prev === null || r.score !== prev) rank = i + 1;
    prev = r.score;
    return { launch_id: r.launch_id, rank };
  });
}
