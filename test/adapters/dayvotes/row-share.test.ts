// Voto's own share of the storage rows the whole Cloudflare account may use in a day (ADR-0018).
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { DayVotesClient } from "../../../src/adapters/dayvotes/client";
import { DayVotes } from "../../../src/adapters/dayvotes/DayVotes";
import { CHANGES_PER_HOUR, READS_PER_DAY, WRITES_PER_DAY } from "../../../src/adapters/dayvotes/row-share";
import { DAY_VOTES_SCHEMA } from "../../../src/adapters/dayvotes/schema";
import { dayEndsAt, voteLockAt } from "../../../src/domain/launch/calendar";

const DAY = "2026-12-10";
/** One day object on a real SQLite, whose cursor tells the row counts the test chooses, as a Workers cursor does. */
function day() {
  const s = { now: voteLockAt(DAY) - 9 * 3_600_000, read: 1, written: 0, queries: [] as string[], alarm: null as number | null, alarmsSet: 0 };
  const db = new Database(":memory:");
  const sql = { exec: (q: string, ...b: unknown[]) => {
    s.queries.push(q);
    const rows = db.query(q).all(...(b as any[])) as any[];
    return { toArray: () => rows, rowsRead: s.read, rowsWritten: s.written };
  } };
  const open = () => new DayVotes({ storage: { sql, getAlarm: async () => s.alarm, setAlarm: async (at) => { s.alarm = at; s.alarmsSet++; } } }, {}, () => s.now);
  let obj = open();
  const client = new DayVotesClient({ idFromName: (n: string) => n, get: () => ({ fetch: (r: Request) => obj.fetch(r) }) });
  const vote = (voter: string, launch_id = "L1") => client.cast(DAY, { voter: { id: voter, provider: "github", provider_age_days: 9, voto_active_days: 1 }, launch_id, is_self: false, turnstile_ok: true, signals: {} });
  return { s, db, client, vote, restart: () => { obj = open(); } };
}

describe("the day's share of storage rows", () => {
  test("Voto's share leaves the other sites at least half of what the account may use", () => {
    expect(READS_PER_DAY).toBeLessThanOrEqual(2_500_000);
    expect(WRITES_PER_DAY).toBeLessThanOrEqual(50_000);
  });
  test.each(["read", "written"] as const)("rows %s: votes pause at the share, stay paused after a restart, and go on the next UTC day", async (what) => {
    const { s, client, vote, restart } = day();
    expect(await vote("v1")).toEqual({ kind: "recorded" });
    s[what] = what === "read" ? READS_PER_DAY : WRITES_PER_DAY;
    await vote("v2"); // this one reaches the share
    s[what] = 0;
    const paused = { kind: "refused", why: "paused" } as const;
    expect(await vote("v3")).toEqual(paused);
    restart();
    expect(await vote("v3")).toEqual(paused);
    expect(await client.takeBack(DAY, "v1", "L1")).toEqual(paused);
    expect(await client.myVotes(DAY, "v1")).toEqual(paused);
    s.now = Date.parse("2026-12-11T00:00:01Z"); // still the same launch day in Pacific Time
    expect(await vote("v3")).toEqual({ kind: "recorded" });
    expect(await client.myVotes(DAY, "v1")).toEqual(["L1"]);
  });
  test("a refused call asks the storage nothing", async () => {
    const { s, vote } = day();
    s.written = WRITES_PER_DAY;
    await vote("v1");
    const before = s.queries.length;
    await vote("v2");
    expect(s.queries.length).toBe(before);
  });
  test("a day is still scored when the share is used up", async () => {
    const { s, client, vote } = day();
    s.written = WRITES_PER_DAY;
    await vote("v1");
    s.now = dayEndsAt(DAY) + 1000;
    s.written = WRITES_PER_DAY; // the new UTC day's share too
    expect(await client.rearm(DAY)).toEqual({ error: null });
  });
  test("one voter who keeps changing votes is stopped, others are not, and an hour later it works again", async () => {
    const { s, client, vote } = day();
    for (let i = 0; i < CHANGES_PER_HOUR / 2; i++) { await vote("bot"); await client.takeBack(DAY, "bot", "L1"); }
    expect(await vote("bot")).toEqual({ kind: "refused", why: "too_many" });
    expect(await client.takeBack(DAY, "bot", "L1")).toEqual({ kind: "refused", why: "too_many" });
    expect(await vote("person")).toEqual({ kind: "recorded" });
    s.now += 3_600_000;
    expect(await vote("bot")).toEqual({ kind: "recorded" });
  });
  test("a vote does not set an alarm that is already set", async () => {
    const { s, vote } = day();
    await vote("v1");
    await vote("v2");
    expect(s.alarm).toBe(voteLockAt(DAY));
    expect(s.alarmsSet).toBe(1);
  });
  test("a storage that answers an error is an error, not an empty answer", async () => {
    const client = new DayVotesClient({ idFromName: (n) => n, get: () => ({ fetch: async () => new Response("{}", { status: 500 }) }) });
    await expect(client.myVotes(DAY, "v1")).rejects.toThrow("the vote storage answered 500");
  });
  test("no question a visitor can cause walks through a whole table", async () => {
    const { s, db, client, vote } = day();
    await vote("v1");
    s.queries.length = 0;
    await vote("v2"); await client.takeBack(DAY, "v2", "L1"); await client.myVotes(DAY, "v1");
    expect(s.queries.length).toBeGreaterThan(5);
    for (const q of s.queries) {
      const plan = db.query(`explain query plan ${q}`).all(...(Array(q.split("?").length - 1).fill("x") as any[])) as { detail: string }[];
      for (const step of plan) expect({ q, step: step.detail }).not.toMatchObject({ step: expect.stringMatching(/^SCAN/) });
    }
    expect(DAY_VOTES_SCHEMA).toContain("PRIMARY KEY (voter_id, launch_id)");
  });
});
