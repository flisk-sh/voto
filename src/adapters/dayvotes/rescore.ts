import { Outcome } from "../../domain/errors";
import { canCorrect } from "../../domain/moderation/correction";
import type { DayVotesStore } from "./day-votes";
import { buildResults, type RevealPorts, scoreDay } from "./reveal";

/** AC-22: re-score a revealed day with proven votes at zero, inside the 3-day window. */
export async function rescoreDay(
  store: DayVotesStore,
  day: string,
  ports: RevealPorts,
  input: { zeroed: { launch_id: string; voter_ids: string[]; reason?: "automated" | "coordinated" }[]; note: string; reason?: "automated" | "coordinated" },
): Promise<{ kind: "corrected" }> {
  const now = (ports.now ?? Date.now)();
  const d = await ports.getDay(day);
  if (!d || (d.state !== "revealed" && d.state !== "final")) throw new Outcome("day.sealed");
  if (d.state === "final" || !canCorrect(d.revealed_at, now)) throw new Outcome("day.final");

  for (const z of input.zeroed) store.markZeroed(z.launch_id, z.voter_ids, z.reason ?? input.reason ?? "automated"); // voters without a vote are ignored
  const rules = ports.rules();
  const launches = await ports.launches(day);
  const ids = store.launchIdsWithVotes();
  if (ids.kind !== "ok") throw new Outcome("day.sealed");
  const inputs = store.voteInputs(ids.rows.map((r) => r.launch_id));
  if (inputs.kind !== "ok") throw new Outcome("day.sealed");
  const scored = scoreDay(inputs.rows, rules, new Map(launches.map((l) => [l.id, l.maker_id])));
  store.writeScores(scored);
  await ports.correct(day, buildResults(scored, launches, rules.version), input.note, now);
  return { kind: "corrected" };
}
