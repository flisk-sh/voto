import { dayEndsAt, voteLockAt } from "../../domain/launch/calendar";
import { VOTE_DETAIL_DAYS } from "../../domain/moderation/detail";
import type { VoteInput } from "../../domain/trust/score";
import { DAY_VOTES_SCHEMA } from "./schema";

/** The slice of the Durable Object SQL API the store uses (ctx.storage.sql.exec). */
export interface SqlLike {
  exec(query: string, ...bindings: unknown[]): { toArray(): any[] };
}
export interface CastInput {
  voter: { id: string; provider: "github" | "google"; provider_age_days: number; voto_active_days: number };
  launch_id: string;
  is_self: boolean;
  turnstile_ok: boolean;
  signals: Record<string, unknown>;
}
export type CastResult = { kind: "recorded" | "already_voted" | "locked" };
export type TakeBackResult = { kind: "removed" | "locked" | "not_found" };
export interface ScoreRow { launch_id: string; voter_id: string; trust: number; reason: string; cluster_id: string | null }
export type Guarded<T> = { kind: "ok"; rows: T[] } | { kind: "sealed" } | { kind: "expired" };

const DELETE_MS = VOTE_DETAIL_DAYS * 86_400_000;

/**
 * One launch day's votes. By design there is no operation that returns a count, rank or tally:
 * before the day is scored the only reads are "did this voter vote" and sealed/expired answers (ADR-0003, QG-1).
 */
export class DayVotesStore {
  constructor(
    private sql: SqlLike,
    private day: string,
    private now: () => number,
  ) {
    for (const stmt of DAY_VOTES_SCHEMA.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) this.sql.exec(stmt);
    this.sql.exec("insert or ignore into day_state (id, day, delete_after) values (1, ?, ?)", day, dayEndsAt(day) + DELETE_MS);
  }

  #state(): "open" | "locked" | "scored" {
    return this.sql.exec("select state from day_state where id = 1").toArray()[0].state;
  }
  #isLocked(): boolean {
    return this.#state() !== "open" || this.now() >= voteLockAt(this.day);
  }

  cast(i: CastInput): CastResult {
    if (this.#isLocked()) return { kind: "locked" };
    const rows = this.sql.exec(
      `insert or ignore into vote (voter_id, launch_id, cast_at, is_self, turnstile_ok, provider, provider_age_days, voto_active_days, signals)
       values (?,?,?,?,?,?,?,?,?) returning voter_id`,
      i.voter.id, i.launch_id, this.now(), i.is_self ? 1 : 0, i.turnstile_ok ? 1 : 0, i.voter.provider, i.voter.provider_age_days, i.voter.voto_active_days, JSON.stringify(i.signals),
    ).toArray();
    return { kind: rows.length ? "recorded" : "already_voted" };
  }

  takeBack(voterId: string, launchId: string): TakeBackResult {
    if (this.#isLocked()) return { kind: "locked" };
    const rows = this.sql.exec("delete from vote where voter_id = ? and launch_id = ? returning voter_id", voterId, launchId).toArray();
    return { kind: rows.length ? "removed" : "not_found" };
  }

  /** The launch ids this one voter voted for: never anyone else's, never a count. */
  myVotes(voterId: string): string[] {
    return this.sql.exec("select launch_id from vote where voter_id = ? order by launch_id", voterId).toArray().map((r) => r.launch_id);
  }

  #afterScored<T>(read: () => T[]): Guarded<T> {
    if (this.now() > this.#deleteAfter()) return { kind: "expired" };
    if (this.#state() !== "scored") return { kind: "sealed" };
    return { kind: "ok", rows: read() };
  }
  #deleteAfter(): number {
    return this.sql.exec("select delete_after from day_state where id = 1").toArray()[0].delete_after;
  }

  /** Per-vote detail for Moderators and scoring: only once the day is scored (AC-21). */
  votesForLaunch(launchId: string): Guarded<Record<string, unknown>> {
    return this.#afterScored(() => this.sql.exec("select * from vote where launch_id = ? order by cast_at, voter_id", launchId).toArray());
  }
  voteScores(launchId: string): Guarded<ScoreRow> {
    return this.#afterScored(() => this.sql.exec("select * from vote_score where launch_id = ? order by voter_id", launchId).toArray());
  }

  /** Written by the reveal alarm and by a correction; replaces earlier scores and marks the day scored. */
  writeScores(rows: ScoreRow[]): void {
    this.sql.exec("delete from vote_score");
    for (const r of rows)
      this.sql.exec("insert into vote_score (launch_id, voter_id, trust, reason, cluster_id) values (?,?,?,?,?)", r.launch_id, r.voter_id, r.trust, r.reason, r.cluster_id);
    this.sql.exec("update day_state set state = 'scored', scored_at = ? where id = 1", this.now());
  }

  // ---- After the day ends (24:00 PT): reading votes is allowed, because the seal has lifted. ----
  // None of these exist before the day end; each answers `sealed` until then (ADR-0003, QG-1).

  #ended(): boolean {
    return this.now() >= dayEndsAt(this.day);
  }

  /** Locks the day at its end so scoring sees a fixed set of votes. False before the day end. */
  closeForScoring(): boolean {
    if (!this.#ended()) return false;
    this.sql.exec("update day_state set state = 'locked' where id = 1 and state = 'open'");
    return true;
  }

  /** The next launches (by id) that still have unscored votes, up to about `maxVotes` votes in all. */
  launchesToScore(maxVotes: number): Guarded<{ launch_id: string; votes: number }> {
    if (!this.#ended()) return { kind: "sealed" };
    const rows = this.sql
      .exec(`select launch_id, count(*) votes from vote where launch_id not in (select launch_id from vote_score) group by launch_id order by launch_id`)
      .toArray();
    const out: { launch_id: string; votes: number }[] = [];
    let sum = 0;
    for (const r of rows) {
      if (out.length && sum + r.votes > maxVotes) break;
      out.push({ launch_id: r.launch_id, votes: r.votes });
      sum += r.votes;
    }
    return { kind: "ok", rows: out };
  }

  voteInputs(launchIds: string[]): Guarded<VoteInput> {
    if (!this.#ended()) return { kind: "sealed" };
    const rows: VoteInput[] = [];
    for (const id of launchIds)
      for (const r of this.sql.exec("select * from vote where launch_id = ? order by cast_at, voter_id", id).toArray())
        rows.push({ voter_id: r.voter_id, launch_id: r.launch_id, cast_at: r.cast_at, is_self: !!r.is_self, turnstile_ok: !!r.turnstile_ok, provider: r.provider, provider_age_days: r.provider_age_days, voto_active_days: r.voto_active_days, signals: JSON.parse(r.signals) });
    return { kind: "ok", rows };
  }

  /** Every launch id that received a vote (needed to re-score a whole day). */
  launchIdsWithVotes(): Guarded<{ launch_id: string }> {
    if (!this.#ended()) return { kind: "sealed" };
    return { kind: "ok", rows: this.sql.exec("select distinct launch_id from vote order by launch_id").toArray() };
  }

  /** Keeps a chunk of scores without marking the day scored. */
  saveChunk(rows: ScoreRow[]): void {
    if (!this.#ended()) return;
    for (const r of rows)
      this.sql.exec("insert or replace into vote_score (launch_id, voter_id, trust, reason, cluster_id) values (?,?,?,?,?)", r.launch_id, r.voter_id, r.trust, r.reason, r.cluster_id);
  }

  /** All kept scores, for building results; closed days only. */
  scoredRows(): Guarded<ScoreRow> {
    if (!this.#ended()) return { kind: "sealed" };
    return { kind: "ok", rows: this.sql.exec("select * from vote_score order by launch_id, voter_id").toArray() };
  }

  /** The vote-integrity invariant at reveal: voters holding more than one vote for a launch (always 0). */
  integrityViolations(): number {
    return this.sql.exec("select count(*) n from (select 1 from vote group by voter_id, launch_id having count(*) > 1)").toArray()[0].n;
  }

  finishScoring(): void {
    if (!this.#ended()) return;
    this.sql.exec("update day_state set state = 'scored', scored_at = ? where id = 1", this.now());
  }

  /** A Moderator proved these votes automated or organized (AC-22): remembered so every later re-score keeps them at zero. */
  markZeroed(launchId: string, voterIds: string[], reason: "automated" | "coordinated"): void {
    if (this.#state() !== "scored") return;
    for (const id of voterIds)
      this.sql.exec(
        "update vote set signals = json_set(signals, '$.moderator_zeroed', json('true'), '$.moderator_reason', ?) where launch_id = ? and voter_id = ?",
        reason, launchId, id,
      );
  }

  isScored(): boolean {
    return this.#state() === "scored";
  }

  runLockAlarm(): void {
    if (this.now() >= voteLockAt(this.day)) this.sql.exec("update day_state set state = 'locked' where id = 1 and state = 'open'");
  }

  runDeleteAlarm(): void {
    if (this.now() >= this.#deleteAfter()) {
      this.sql.exec("delete from vote");
      this.sql.exec("delete from vote_score");
    }
  }

  /**
   * The next time this object must wake: lock, then the day end (scoring), then deletion. Null once the votes are wiped: an alarm set
   * to a time that has passed fires at once, and here it would do so without end.
   */
  nextAlarmAt(): number | null {
    const s = this.#state();
    if (s === "open") return voteLockAt(this.day);
    if (s === "locked") return dayEndsAt(this.day);
    const wipe = this.#deleteAfter();
    if (this.now() >= wipe && !this.sql.exec("select 1 from vote limit 1").toArray().length) return null;
    return wipe;
  }
}
