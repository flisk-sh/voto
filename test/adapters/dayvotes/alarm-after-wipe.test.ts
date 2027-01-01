// A day's votes are wiped 30 days after it ends. The object then set its alarm to that moment again, which was past, so it woke at once and
// did so without end: 111,429 requests on 1 January 2027, and every Durable Object of the account stopped until midnight UTC.
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { createRepos } from "../../../src/adapters/d1/repos";
import { DayVotes } from "../../../src/adapters/dayvotes/DayVotes";
import type { SqlLike } from "../../../src/adapters/dayvotes/day-votes";
import { dayEndsAt, liveAt } from "../../../src/domain/launch/calendar";
import { aLaunch, aListing, anAccount, NOW } from "../../fixtures";
import { sampleRules } from "../../fixtures/trust-rules.sample";
import { testD1 } from "../../support/d1";

const DAY = "2026-12-10";
const WIPE = dayEndsAt(DAY) + 30 * 86_400_000;
const sqlOf = (db: Database): SqlLike => ({ exec: (q, ...b) => { const rows = db.query(q).all(...(b as any[])) as any[]; return { toArray: () => rows }; } });

async function scoredDay() {
  const d1 = testD1();
  const repos = createRepos(d1);
  await repos.accounts.upsertFromLogin(anAccount({ id: "acct-maker" }), NOW);
  await repos.listings.create(aListing({ id: "l1" }), NOW);
  await repos.launches.create(aLaunch({ id: "x1", listing: "l1", day: DAY, state: "live" }), 10);
  const db = new Database(":memory:");
  const s = { now: liveAt(DAY) + 1000, alarm: null as number | null };
  const obj = new DayVotes({ storage: { sql: sqlOf(db), getAlarm: async () => s.alarm, setAlarm: async (at) => { s.alarm = at; } } }, { DB: d1, TRUST_RULES: JSON.stringify(sampleRules) }, () => s.now);
  const ask = (body: object) => obj.fetch(new Request("https://x/", { method: "POST", body: JSON.stringify({ day: DAY, ...body }) }));
  await ask({ op: "cast", input: { voter: { id: "a", provider: "github", provider_age_days: 400, voto_active_days: 30 }, launch_id: "x1", is_self: false, turnstile_ok: true, signals: {} } });
  /** As the platform does: an alarm that is due is cleared and run. Returns how often that happened. */
  const runDue = async () => {
    let runs = 0;
    while (s.alarm !== null && s.alarm <= s.now && runs < 20) { s.alarm = null; await obj.alarm(); runs++; }
    return runs;
  };
  s.now = dayEndsAt(DAY) + 5;
  await runDue();
  return { s, db, ask, runDue };
}
const votes = (db: Database) => (db.query("select count(*) n from vote").get() as { n: number }).n;

describe("after the votes of a day are wiped", () => {
  test.each([0, 1, 86_400_000])("the alarm %i ms after the wipe time wipes once and then stops", async (late) => {
    const { s, db, runDue } = await scoredDay();
    expect(s.alarm).toBe(WIPE);
    s.now = WIPE + late;
    expect(await runDue()).toBe(1);
    expect(votes(db)).toBe(0);
    expect(s.alarm).toBeNull();
  });
  test("asking for the alarm again later sets none", async () => {
    const { s, ask, runDue } = await scoredDay();
    s.now = WIPE + 1;
    await runDue();
    await ask({ op: "arm" });
    expect(s.alarm).toBeNull();
  });
});
