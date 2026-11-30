import type { Database } from "bun:sqlite";
import type { D1Like, D1Stmt } from "../../src/adapters/d1/db";
import { migratedDb } from "./db";

class Stmt implements D1Stmt {
  constructor(private db: Database, private sql: string, private args: unknown[] = []) {}
  bind(...values: unknown[]) {
    return new Stmt(this.db, this.sql, values.map((v) => (v === undefined ? null : v)));
  }
  async first<T>() {
    return (this.db.query(this.sql).get(...(this.args as any[])) as T) ?? null;
  }
  async all<T>() {
    return { results: this.db.query(this.sql).all(...(this.args as any[])) as T[] };
  }
  get isRead() {
    return /^\s*(select|with)\b/i.test(this.sql);
  }
  async run() {
    return this.runSync();
  }
  runSync() {
    const r = this.db.query(this.sql).run(...(this.args as any[]));
    return { meta: { changes: r.changes } };
  }
  allSync() {
    return { results: this.db.query(this.sql).all(...(this.args as any[])) as unknown[] };
  }
}

/** D1-shaped wrapper over an in-memory SQLite with every live migration applied. */
export function testD1(db: Database = migratedDb()): D1Like & { raw: Database } {
  return {
    raw: db,
    prepare: (sql: string) => new Stmt(db, sql),
    async batch(stmts: D1Stmt[]) {
      // No await between BEGIN and COMMIT: two batches running at once (a page loader reads in parallel) cannot interleave.
      const out: unknown[] = [];
      db.exec("BEGIN");
      try {
        for (const s of stmts) out.push((s as Stmt).isRead ? (s as Stmt).allSync() : (s as Stmt).runSync());
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return out;
    },
  };
}
