import { rankLaunches } from "../../domain/trust/rank";
import type { Repos } from "../d1/repos";

/** Recompute ranks after a pull or a restore: a pulled launch has rank NULL; the rest are re-ranked. */
export async function rewriteRanks(repos: Repos, day: string, now: number): Promise<void> {
  const results = await repos.launches.listResults(day);
  const launches = new Map((await repos.launches.listByDay(day, ["live", "revealed", "pulled"])).map((l) => [l.id, l]));
  const ranked = new Map(
    rankLaunches(
      results.filter((r) => launches.get(r.launch_id)?.state !== "pulled").map((r) => ({ launch_id: r.launch_id, score: r.score, submitted_at: launches.get(r.launch_id)?.created_at ?? 0 })),
    ).map((r) => [r.launch_id, r.rank]),
  );
  await repos.launches.writeResults(day, results.map((r) => ({ ...r, rank: ranked.get(r.launch_id) ?? null })), now);
}
