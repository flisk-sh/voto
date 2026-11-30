import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { downFiles, migratedDb, tableNames, upFiles } from "../support/db";

const STAGED = "docs/features/voto/migrations";
const NOW = 1_700_000_000_000;

const acct = (db: any, id: string) =>
  db.run(`insert into account (id, provider, provider_user_id, provider_created_at, display_name, created_at, updated_at) values (?, 'github', ?, ?, 'Test User', ?, ?)`, [id, "u-" + id, NOW, NOW, NOW]);
const listing = (db: any, id: string, maker = "a1", key = id + ".example.test") =>
  db.run(`insert into listing (id, product_key, maker_id, origin, name, tagline, website_url, category, kind, pricing_model, created_at, updated_at) values (?, ?, ?, 'maker', 'N', 'T', 'https://x.example.test', 'tools', 'software', 'free', ?, ?)`, [id, key, maker, NOW, NOW]);
const day = (db: any, d = "2026-12-20") => db.run(`insert or ignore into launch_day (day, created_at, updated_at) values (?, ?, ?)`, [d, NOW, NOW]);
const launch = (db: any, id: string, lst: string, state = "scheduled", rel = 0) =>
  db.run(`insert into launch (id, listing_id, maker_id, day, state, is_relaunch, created_at, updated_at) values (?, ?, 'a1', '2026-12-20', ?, ?, ?, ?)`, [id, lst, state, rel, NOW, NOW]);

describe("promoted migrations", () => {
  test("every staged pair is present in migrations/ byte for byte", () => {
    const staged = readdirSync(STAGED).filter((f) => /^\d\d_.*\.sql$/.test(f));
    expect(staged.length).toBe(34);
    for (const f of staged) {
      const live = f.endsWith(".up.sql") ? `migrations/${f}` : `migrations/down/${f}`;
      expect(readFileSync(live), live).toEqual(readFileSync(`${STAGED}/${f}`));
    }
  });
  test("applies 01 to 17 on an empty database", () => {
    expect(upFiles().length).toBe(17);
    const t = tableNames(migratedDb());
    for (const n of ["account", "notice", "listing", "listing_plan", "price_check", "mention", "claim", "launch_day", "launch", "launch_result", "award", "mod_case", "ban", "job_run"]) expect(t).toContain(n);
  });
  test("down files in reverse order leave an empty schema", () => {
    const db = migratedDb();
    expect(downFiles().length).toBe(17);
    for (const f of downFiles()) db.exec(readFileSync(`migrations/down/${f}`, "utf8"));
    expect(tableNames(db)).toEqual([]);
  });
  test("schema.sql matches the applied migrations", () => {
    const schema = readFileSync("schema.sql", "utf8");
    for (const n of ["CREATE TABLE account", "CREATE TABLE launch ", "uq_launch_listing_once"]) expect(schema).toContain(n);
  });
});

describe("AC-09 one launch per product", () => {
  test("a second non-relaunch launch for one listing fails, in every live-ish state", () => {
    for (const state of ["scheduled", "live", "flagged", "revealed"]) {
      const db = migratedDb(); acct(db, "a1"); listing(db, "l1"); day(db);
      launch(db, "x1", "l1", state);
      expect(() => launch(db, "x2", "l1", "scheduled"), state).toThrow();
    }
  });
  test("a rejected or pulled launch does not block a new one (AC-11b)", () => {
    for (const state of ["rejected", "pulled"]) {
      const db = migratedDb(); acct(db, "a1"); listing(db, "l1"); day(db);
      launch(db, "x1", "l1", state);
      expect(() => launch(db, "x2", "l1", "scheduled")).not.toThrow();
    }
  });
  test("a relaunch approved by a Moderator is allowed", () => {
    const db = migratedDb(); acct(db, "a1"); listing(db, "l1"); day(db);
    launch(db, "x1", "l1", "revealed");
    expect(() => launch(db, "x2", "l1", "scheduled", 1)).not.toThrow();
  });
  test("product_key is unique across listings", () => {
    const db = migratedDb(); acct(db, "a1"); listing(db, "l1", "a1", "same.example.test");
    expect(() => listing(db, "l2", "a1", "same.example.test")).toThrow();
  });
});

describe("AC-18 ban evidence and idempotency keys", () => {
  const setup = () => {
    const db = migratedDb(); acct(db, "a1"); listing(db, "l1"); day(db); launch(db, "x1", "l1", "live");
    db.run(`insert into mod_case (id, kind, created_at, updated_at) values ('c1', 'ban_review', ?, ?)`, [NOW, NOW]);
    return db;
  };
  const ban = (db: any, ev: string) => db.run(`insert into ban (id, account_id, case_id, launch_id, evidence, created_at, updated_at) values (?, 'a1', 'c1', 'x1', ?, ?, ?)`, ["b" + Math.random(), ev, NOW, NOW]);
  test("blank evidence is rejected, real evidence is stored", () => {
    const db = setup();
    expect(() => ban(db, "")).toThrow();
    expect(() => ban(db, "   ")).toThrow();
    expect(() => ban(db, "twelve accounts, one network")).not.toThrow();
  });
  test("job_run rejects a duplicate (job, run_key)", () => {
    const db = setup();
    const ins = () => db.run(`insert into job_run (id, job, run_key, state, created_at, updated_at) values (?, 'awards', '2026-12-20', 'done', ?, ?)`, ["j" + Math.random(), NOW, NOW]);
    ins();
    expect(ins).toThrow();
  });
  test("an award for the same period and place cannot be issued twice", () => {
    const db = setup();
    const ins = () => db.run(`insert into award (id, period_kind, period_key, place, launch_id, issued_at) values (?, 'day', '2026-12-20', 1, 'x1', ?)`, ["w" + Math.random(), NOW]);
    ins();
    expect(ins).toThrow();
  });
  test("an unknown launch state is refused by the CHECK", () => {
    const db = migratedDb(); acct(db, "a1"); listing(db, "l1"); day(db);
    expect(() => launch(db, "x1", "l1", "nonsense")).toThrow();
  });
});

describe("migrations 15 and 16 (review findings 30 and 33)", () => {
  test("job_run accepts seal_probe and keeps existing rows", () => {
    const db = new Database(":memory:");
    for (const f of upFiles().filter((f) => f < "15")) db.exec(readFileSync(`migrations/${f}`, "utf8"));
    db.run("insert into job_run (id, job, run_key, state, created_at, updated_at) values ('j1','awards','k','done',1,1)");
    db.exec(readFileSync("migrations/15_alter_job_run_seal_probe.up.sql", "utf8"));
    db.run("insert into job_run (id, job, run_key, state, created_at, updated_at) values ('j2','seal_probe','2026-12-10','done',1,1)");
    expect((db.query("select count(*) c from job_run").get() as any).c).toBe(2);
    expect(() => db.run("insert into job_run (id, job, run_key, state, created_at, updated_at) values ('j3','nope','k','done',1,1)")).toThrow();
  });
  test("an app store key is unique when set and optional otherwise", () => {
    const db = migratedDb();
    acct(db, "a1");
    const ins = (id: string, key: string | null) => db.run("insert into listing (id, product_key, maker_id, origin, name, tagline, app_store_url, app_store_key, category, kind, pricing_model, created_at, updated_at) values (?, ?, 'a1', 'maker', 'N', 'T', 'https://apps.apple.com/app/x/id1', ?, 'tools', 'app', 'free', 1, 1)", [id, id + ".example.test", key]);
    ins("l1", null); ins("l2", null);
    ins("l3", "apps.apple.com/app/x/id1");
    expect(() => ins("l4", "apps.apple.com/app/x/id1")).toThrow(/UNIQUE/);
  });
  test("down files undo 16 and 15 on a migrated schema", () => {
    const db = migratedDb();
    db.exec(readFileSync("migrations/down/16_alter_listing_app_store_key.down.sql", "utf8"));
    db.exec(readFileSync("migrations/down/15_alter_job_run_seal_probe.down.sql", "utf8"));
    expect(() => db.run("insert into job_run (id, job, run_key, state, created_at, updated_at) values ('j','seal_probe','k','done',1,1)")).toThrow();
  });
});

describe("migration 17 (review finding 47)", () => {
  test("import_hit keeps one row per import, and its down file removes the table", () => {
    const db = migratedDb();
    db.run("insert into import_hit (id, account_id, hit_at) values ('h1', 'a1', 1)");
    expect(() => db.run("insert into import_hit (id, account_id, hit_at) values ('h1', 'a1', 2)")).toThrow();
    db.exec(readFileSync("migrations/down/17_create_import_hit.down.sql", "utf8"));
    expect(() => db.query("select * from import_hit").all()).toThrow();
  });
});
