import { Outcome } from "../../domain/errors";
import { loadTrustRules } from "../../domain/trust/loader";
import type { D1Like } from "../d1/db";
import { createRepos } from "../d1/repos";
import { d1RevealPorts } from "../d1/reveal-ports";
import { type CastInput, type CastResult, DayVotesStore, type Guarded, type ScoreRow, type TakeBackResult } from "./day-votes";
import { rescoreDay } from "./rescore";
import { runReveal } from "./reveal";
import { RowShare } from "./row-share";

/** The state a Durable Object is constructed with (the part this class uses). */
export interface DOState {
  storage: { sql: { exec(q: string, ...b: unknown[]): { toArray(): any[] } }; getAlarm?(): Promise<number | null>; setAlarm(at: number): Promise<void> };
  id?: { name?: string };
}

type Op =
  | { op: "cast"; day: string; input: CastInput }
  | { op: "takeBack"; day: string; voter_id: string; launch_id: string }
  | { op: "myVotes"; day: string; voter_id: string }
  | { op: "votes"; day: string; launch_id: string }
  | { op: "scores"; day: string; launch_id: string }
  | { op: "arm"; day: string }
  | { op: "rearm"; day: string }
  | { op: "rescore"; day: string; zeroed: { launch_id: string; voter_ids: string[]; reason?: "automated" | "coordinated" }[]; note: string };

/** Voto stops before it uses up what the whole account shares: `paused` until the next UTC day, `too_many` for one voter this hour. */
export type Refused = { kind: "refused"; why: "paused" | "too_many" };

/** What a correction answers: done, or the reason it was refused (a revealed day only, inside the window). */
export type RescoreResult = { kind: "corrected" } | { kind: "refused"; code: "day.sealed" | "day.final" };

/** What a late reveal answers: null when it was scored or goes on in the alarm, else the reason it failed. */
export interface RearmResult { error: string | null }

/** What the object needs from the Worker env to reveal its day: D1 and the trust-rules secret. */
export interface RevealEnv { DB?: D1Like; TRUST_RULES?: string }

export class DayVotes {
  #store: DayVotesStore | null = null;
  #day: string | null = null;
  #share: RowShare;
  constructor(
    readonly state: DOState,
    readonly env?: unknown,
    private now: () => number = () => Date.now(),
  ) {
    this.#share = new RowShare(state.storage.sql, now);
  }

  #open(day: string): DayVotesStore {
    if (!this.#store || this.#day !== day) {
      this.#store = new DayVotesStore(this.#share, day, this.now);
      this.#share.load();
      this.#day = day;
    }
    return this.#store;
  }
  async #rearm(store: DayVotesStore) {
    const at = store.nextAlarmAt();
    if (at === null) return; // nothing is left to wake for
    if ((await this.state.storage.getAlarm?.()) === at) return; // setting it again would write a row for every vote
    await this.state.storage.setAlarm(at);
  }

  /** Votes and looks at one's own votes stop at the day's share. Scoring and Moderators go on: they are few, and a day must open. */
  #refuse(body: Op): Refused | null {
    if (body.op !== "cast" && body.op !== "takeBack" && body.op !== "myVotes") return null;
    if (this.#share.spent()) return { kind: "refused", why: "paused" };
    if (body.op === "myVotes") return null;
    return this.#share.allowChange(body.op === "cast" ? body.input.voter.id : body.voter_id) ? null : { kind: "refused", why: "too_many" };
  }

  async fetch(request: Request): Promise<Response> {
    const body = (await request.json()) as Op;
    const store = this.#open(body.day);
    const refused = this.#refuse(body);
    if (refused) return Response.json(refused);
    let out: CastResult | TakeBackResult | string[] | Guarded<unknown> | RescoreResult | RearmResult;
    switch (body.op) {
      case "cast":
        out = store.cast(body.input);
        await this.#rearm(store);
        break;
      case "takeBack":
        out = store.takeBack(body.voter_id, body.launch_id);
        break;
      case "myVotes":
        out = store.myVotes(body.voter_id);
        break;
      case "votes":
        out = store.votesForLaunch(body.launch_id);
        break;
      case "scores":
        out = store.voteScores(body.launch_id);
        break;
      case "arm":
        await this.#rearm(store); // the first alarm is the vote lock; each alarm re-arms the next (lock, end, wipe)
        out = [];
        break;
      case "rearm":
        // The dispatcher found the day unscored after its end: score it now, and say why when that fails (an alarm can only fail unseen).
        try {
          await this.#revealAndRearm(store, body.day);
          out = { error: null } satisfies RearmResult;
        } catch (e) {
          out = { error: e instanceof Error ? e.message || e.name : String(e) } satisfies RearmResult;
        }
        break;
      case "rescore": {
        const env = (this.env ?? {}) as RevealEnv;
        if (!env.DB) return new Response("no catalog", { status: 500 });
        try {
          await rescoreDay(store, body.day, d1RevealPorts(createRepos(env.DB), () => loadTrustRules(env), this.now), { zeroed: body.zeroed, note: body.note });
          out = { kind: "corrected" } satisfies RescoreResult;
        } catch (e) {
          if (!(e instanceof Outcome) || (e.code !== "day.sealed" && e.code !== "day.final")) throw e;
          out = { kind: "refused", code: e.code } satisfies RescoreResult;
        }
        break;
      }
      default:
        return new Response("unknown operation", { status: 400 });
    }
    this.#share.save();
    return Response.json(out);
  }

  /** Lock at 22:00 PT, score after 24:00 PT, wipe 30 days later. Every step is idempotent. */
  async alarm(): Promise<void> {
    const day = this.#day ?? this.state.storage.sql.exec("select day from day_state where id = 1").toArray()[0]?.day;
    if (!day) return;
    await this.#revealAndRearm(this.#open(day), day);
  }

  async #revealAndRearm(store: DayVotesStore, day: string): Promise<void> {
    store.runLockAlarm();
    const env = (this.env ?? {}) as RevealEnv;
    if (env.DB) {
      // A missing rules secret throws here: the platform retries the alarm and the day stays sealed.
      const out = await runReveal(store, day, d1RevealPorts(createRepos(env.DB), () => loadTrustRules(env), this.now), { chunkVotes: 2000, maxChunksPerRun: 3 });
      if (out.kind === "partial") return void (await this.state.storage.setAlarm(this.now() + 1000));
    }
    store.runDeleteAlarm();
    await this.#rearm(store);
  }
}
export type { ScoreRow };
