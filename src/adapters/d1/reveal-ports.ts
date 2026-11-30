import type { TrustRules } from "../../domain/trust/rules";
import type { RevealPorts } from "../dayvotes/reveal";
import type { Repos } from "./repos";

/** The D1 side of the reveal and of a correction. */
export function d1RevealPorts(repos: Repos, rules: () => TrustRules, now: () => number = Date.now): RevealPorts {
  return {
    rules,
    now,
    launches: async (day) => (await repos.launches.listByDay(day, ["live", "revealed", "pulled"])).map((l) => ({ id: l.id, maker_id: l.maker_id, created_at: l.created_at, state: l.state })),
    getDay: async (day) => {
      const d = await repos.launches.getDay(day);
      return d ? { state: d.state, revealed_at: d.revealed_at } : null;
    },
    reveal: (day, rows, at) => repos.launches.revealDay(day, rows, at),
    correct: (day, rows, note, at) => repos.launches.applyCorrection(day, rows, note, at),
  };
}
