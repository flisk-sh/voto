import type { RearmResult, Refused, RescoreResult } from "./DayVotes";
import type { CastInput, CastResult, Guarded, ScoreRow, TakeBackResult } from "./day-votes";

export interface DOStubLike { fetch(req: Request): Promise<Response> }
export interface DONamespaceLike { get(id: unknown): DOStubLike; idFromName(name: string): unknown }

/** Calls the per-day object. The day is the object's name, so each day has its own database. */
export class DayVotesClient {
  constructor(private ns: DONamespaceLike) {}
  async #call<T>(day: string, body: object): Promise<T> {
    const stub = this.ns.get(this.ns.idFromName(day));
    const res = await stub.fetch(new Request("https://day-votes.internal/", { method: "POST", body: JSON.stringify({ day, ...body }) }));
    if (!res.ok) throw new Error(`the vote storage answered ${res.status}`);
    return (await res.json()) as T;
  }
  cast(day: string, input: CastInput) { return this.#call<CastResult | Refused>(day, { op: "cast", input }); }
  takeBack(day: string, voterId: string, launchId: string) { return this.#call<TakeBackResult | Refused>(day, { op: "takeBack", voter_id: voterId, launch_id: launchId }); }
  myVotes(day: string, voterId: string) { return this.#call<string[] | Refused>(day, { op: "myVotes", voter_id: voterId }); }
  votes(day: string, launchId: string) { return this.#call<Guarded<Record<string, unknown>>>(day, { op: "votes", launch_id: launchId }); }
  /** Re-score a revealed day with the proven voters at zero (AC-22). */
  rescore(day: string, zeroed: { launch_id: string; voter_ids: string[]; reason?: "automated" | "coordinated" }[], note: string) { return this.#call<RescoreResult>(day, { op: "rescore", zeroed, note }); }
  /** Arms the day's alarm (lock, then end, then wipe) at day start, whether or not anyone has voted yet. */
  arm(day: string) { return this.#call<unknown>(day, { op: "arm" }); }
  rearm(day: string) { return this.#call<RearmResult>(day, { op: "rearm" }); }
  scores(day: string, launchId: string) { return this.#call<Guarded<ScoreRow>>(day, { op: "scores", launch_id: launchId }); }
}
