import { Database } from "bun:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const MIGRATIONS = "migrations";

export function upFiles(dir = MIGRATIONS): string[] {
  return readdirSync(dir).filter((f) => f.endsWith(".up.sql")).sort();
}
export function downFiles(dir = join(MIGRATIONS, "down")): string[] {
  return readdirSync(dir).filter((f) => f.endsWith(".down.sql")).sort().reverse();
}

/** A fresh in-memory SQLite database (D1 is SQLite) with every live migration applied. */
export function migratedDb(): Database {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const f of upFiles()) db.exec(readFileSync(join(MIGRATIONS, f), "utf8"));
  return db;
}
export function tableNames(db: Database): string[] {
  return (db.query("select name from sqlite_master where type='table' and name not like 'sqlite_%'").all() as { name: string }[]).map((r) => r.name);
}
