import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { DayVotesStore, type SqlLike } from "../../../src/adapters/dayvotes/day-votes";
import { DAY_VOTES_SCHEMA } from "../../../src/adapters/dayvotes/schema";
import { dayEndsAt, liveAt, voteLockAt } from "../../../src/domain/launch/calendar";

const DAY = "2026-12-10";
function sqlOf(db: Database): SqlLike {
  return { exec: (q, ...b) => { const rows = db.query(q).all(...(b as any[])) as any[]; return { toArray: () => rows }; } };
}
function mk(now = liveAt(DAY) + 3600_000) {
  const db = new Database(":memory:");
  const clock = { now };
  const store = new DayVotesStore(sqlOf(db), DAY, () => clock.now);
  return { store, db, clock };
}
const voter = (id: string) => ({ id, provider: "github" as const, provider_age_days: 400, voto_active_days: 30 });
const cast = (s: DayVotesStore, v: string, launch = "L1", o: object = {}) =>
  s.cast({ voter: voter(v), launch_id: launch, is_self: false, turnstile_ok: true, signals: {}, ...o });

describe("schema", () => {
  test("is the staged dayvotes migration, byte for byte", () => {
    expect(DAY_VOTES_SCHEMA).toBe(readFileSync("docs/features/voto/migrations/dayvotes/01_create_day_votes.up.sql", "utf8"));
  });
});

describe("cast and take back (AC-03, AC-04, AC-05)", () => {
  test("records once, then already_voted, and a take back removes it fully", () => {
    const { store, db } = mk();
    expect(cast(store, "v1")).toEqual({ kind: "recorded" });
    expect(cast(store, "v1")).toEqual({ kind: "already_voted" });
    expect(store.takeBack("v1", "L1")).toEqual({ kind: "removed" });
    expect(store.takeBack("v1", "L1")).toEqual({ kind: "not_found" });
    expect(db.query("select count(*) c from vote").get()).toEqual({ c: 0 });
    expect(cast(store, "v1")).toEqual({ kind: "recorded" });
  });
  test("a voter can vote for several launches; my votes lists ids only", () => {
    const { store } = mk();
    cast(store, "v1", "L1"); cast(store, "v1", "L2"); cast(store, "v2", "L3");
    expect(store.myVotes("v1").sort()).toEqual(["L1", "L2"]);
    expect(store.myVotes("nobody")).toEqual([]);
  });
  test("at 22:00:00 PT exactly it is locked, even if the alarm has not run", () => {
    const { store, clock } = mk(voteLockAt(DAY) - 1);
    expect(cast(store, "v1")).toEqual({ kind: "recorded" });
    clock.now = voteLockAt(DAY);
    expect(cast(store, "v2")).toEqual({ kind: "locked" });
    expect(store.takeBack("v1", "L1")).toEqual({ kind: "locked" });
  });
  test("the lock alarm sets locked and is idempotent", () => {
    const { store, clock, db } = mk();
    clock.now = voteLockAt(DAY) + 5;
    store.runLockAlarm(); store.runLockAlarm();
    expect(db.query("select state from day_state").get()).toEqual({ state: "locked" });
    expect(cast(store, "v1")).toEqual({ kind: "locked" });
  });
  test("a maker's own vote is stored with is_self and answers like any vote (AC-03b)", () => {
    const { store, db } = mk();
    expect(cast(store, "m1", "L1", { is_self: true })).toEqual({ kind: "recorded" });
    expect(db.query("select is_self from vote").get()).toEqual({ is_self: 1 });
  });
  test("signals are stored but never returned by cast", () => {
    const { store, db } = mk();
    const r = cast(store, "v1", "L1", { signals: { network: "n1" } });
    expect(JSON.stringify(r)).not.toContain("n1");
    expect(JSON.parse((db.query("select signals from vote").get() as any).signals)).toEqual({ network: "n1" });
  });
});

describe("seal (QG-1, AC-21)", () => {
  test("the public interface has no tally operation", () => {
    const names = Object.getOwnPropertyNames(DayVotesStore.prototype).filter((n) => n !== "constructor").sort();
    expect(names).toEqual(["cast", "closeForScoring", "finishScoring", "integrityViolations", "isScored", "launchIdsWithVotes", "launchesToScore", "markZeroed", "myVotes", "nextAlarmAt", "runDeleteAlarm", "runLockAlarm", "saveChunk", "scoredRows", "takeBack", "voteInputs", "voteScores", "votesForLaunch", "writeScores"]);
    for (const n of names) expect(n).not.toMatch(/count|tally|total|rank|leader/i);
  });
  test("every read added for scoring answers sealed before the day ends", () => {
    const { store, clock } = mk();
    cast(store, "v1");
    clock.now = voteLockAt(DAY) + 1; store.runLockAlarm();
    expect(store.closeForScoring()).toBe(false);
    expect(store.launchesToScore(100)).toEqual({ kind: "sealed" });
    expect(store.voteInputs(["L1"])).toEqual({ kind: "sealed" });
    expect(store.launchIdsWithVotes()).toEqual({ kind: "sealed" });
    expect(store.scoredRows()).toEqual({ kind: "sealed" });
    store.saveChunk([{ launch_id: "L1", voter_id: "v1", trust: 1, reason: "counted", cluster_id: null }]);
    store.finishScoring();
    expect(store.isScored()).toBe(false);
    expect(store.scoredRows()).toEqual({ kind: "sealed" });
  });
  test("votesForLaunch and voteScores say sealed until the day is scored", () => {
    const { store, clock } = mk();
    cast(store, "v1"); cast(store, "v2");
    expect(store.votesForLaunch("L1")).toEqual({ kind: "sealed" });
    expect(store.voteScores("L1")).toEqual({ kind: "sealed" });
    clock.now = voteLockAt(DAY) + 1; store.runLockAlarm();
    expect(store.votesForLaunch("L1")).toEqual({ kind: "sealed" });
    expect(store.voteScores("L1")).toEqual({ kind: "sealed" });
  });
  test("nothing a pre-close call returns contains the number of votes", () => {
    const { store } = mk();
    for (let i = 0; i < 7; i++) cast(store, "v" + i);
    const outputs = [store.myVotes("v1"), store.votesForLaunch("L1"), store.voteScores("L1"), cast(store, "v1"), store.takeBack("zz", "L1")];
    expect(JSON.stringify(outputs)).not.toContain("7");
  });
  test("after scoring, votes and scores are readable; after 30 days they are expired", () => {
    const { store, clock } = mk();
    cast(store, "v1");
    clock.now = dayEndsAt(DAY) + 1;
    store.writeScores([{ launch_id: "L1", voter_id: "v1", trust: 1, reason: "counted", cluster_id: null }]);
    const v = store.votesForLaunch("L1");
    expect(v.kind).toBe("ok");
    expect((v as any).rows[0].voter_id).toBe("v1");
    expect(store.voteScores("L1")).toMatchObject({ kind: "ok" });
    clock.now = dayEndsAt(DAY) + 30 * 86_400_000 + 1;
    expect(store.votesForLaunch("L1")).toEqual({ kind: "expired" });
    expect(store.voteScores("L1")).toEqual({ kind: "expired" });
  });
  test("rewriting scores replaces the old ones (correction)", () => {
    const { store, clock } = mk();
    cast(store, "v1"); clock.now = dayEndsAt(DAY) + 1;
    store.writeScores([{ launch_id: "L1", voter_id: "v1", trust: 1, reason: "counted", cluster_id: null }]);
    store.writeScores([{ launch_id: "L1", voter_id: "v1", trust: 0, reason: "automated", cluster_id: null }]);
    expect((store.voteScores("L1") as any).rows).toHaveLength(1);
    expect((store.voteScores("L1") as any).rows[0].reason).toBe("automated");
  });
});

describe("alarms", () => {
  test("delete alarm wipes votes 30 days after the day and is idempotent", () => {
    const { store, clock, db } = mk();
    cast(store, "v1"); clock.now = dayEndsAt(DAY) + 1;
    store.writeScores([{ launch_id: "L1", voter_id: "v1", trust: 1, reason: "counted", cluster_id: null }]);
    clock.now = dayEndsAt(DAY) + 29 * 86_400_000; store.runDeleteAlarm();
    expect(db.query("select count(*) c from vote").get()).toEqual({ c: 1 });
    clock.now = dayEndsAt(DAY) + 30 * 86_400_000 + 1; store.runDeleteAlarm(); store.runDeleteAlarm();
    expect(db.query("select count(*) c from vote").get()).toEqual({ c: 0 });
    expect(db.query("select count(*) c from vote_score").get()).toEqual({ c: 0 });
  });
  test("next alarm: lock, then the day end, then deletion", () => {
    const { store, clock } = mk();
    expect(store.nextAlarmAt()).toBe(voteLockAt(DAY));
    clock.now = voteLockAt(DAY) + 1; store.runLockAlarm();
    expect(store.nextAlarmAt()).toBe(dayEndsAt(DAY));
    store.writeScores([]);
    expect(store.nextAlarmAt()).toBe(dayEndsAt(DAY) + 30 * 86_400_000);
  });
});

describe("burst: 50 votes per second for 5 minutes", () => {
  test("15,000 casts all land, in order, one vote each", () => {
    const { store, db, clock } = mk(liveAt(DAY));
    const t0 = performance.now();
    for (let i = 0; i < 15_000; i++) {
      clock.now = liveAt(DAY) + Math.floor(i * 20);
      expect(cast(store, "burst" + i, "L" + (i % 5)).kind).toBe("recorded");
    }
    expect(db.query("select count(*) c from vote").get()).toEqual({ c: 15_000 });
    expect(performance.now() - t0).toBeLessThan(20_000);
  });
});

import { DayVotesClient } from "../../../src/adapters/dayvotes/client";
import { DayVotes } from "../../../src/adapters/dayvotes/DayVotes";

describe("Durable Object wrapper and client", () => {
  function world(now = liveAt(DAY) + 1000) {
    const objs = new Map<string, DayVotes>();
    const alarms: number[] = [];
    const clock = { now };
    const ns = {
      idFromName: (n: string) => n,
      get: (id: any) => {
        if (!objs.has(id)) {
          const db = new Database(":memory:");
          objs.set(id, new DayVotes({ storage: { sql: sqlOf(db), setAlarm: async (a) => void alarms.push(a) } }, {}, () => clock.now));
        }
        return { fetch: (req: Request) => objs.get(id)!.fetch(req) };
      },
    };
    return { client: new DayVotesClient(ns), objs, alarms, clock };
  }
  const input = (v: string) => ({ voter: voter(v), launch_id: "L1", is_self: false, turnstile_ok: true, signals: {} });
  test("cast, duplicate, take back, my votes through the client", async () => {
    const { client } = world();
    expect(await client.cast(DAY, input("v1"))).toEqual({ kind: "recorded" });
    expect(await client.cast(DAY, input("v1"))).toEqual({ kind: "already_voted" });
    expect(await client.myVotes(DAY, "v1")).toEqual(["L1"]);
    expect(await client.takeBack(DAY, "v1", "L1")).toEqual({ kind: "removed" });
    expect(await client.votes(DAY, "L1")).toEqual({ kind: "sealed" });
  });
  test("each day is its own object", async () => {
    const { client, objs } = world();
    await client.cast(DAY, input("v1"));
    await client.cast("2026-12-11", input("v1"));
    expect(objs.size).toBe(2);
  });
  test("a cast arms the lock alarm; the alarm locks the day and re-arms for the day end", async () => {
    const { client, objs, alarms, clock } = world();
    await client.cast(DAY, input("v1"));
    expect(alarms.at(-1)).toBe(voteLockAt(DAY));
    clock.now = voteLockAt(DAY) + 10;
    await objs.get(DAY)!.alarm();
    expect(alarms.at(-1)).toBe(dayEndsAt(DAY));
    expect(await client.cast(DAY, input("v2"))).toEqual({ kind: "locked" });
  });
});
