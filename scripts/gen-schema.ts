// Regenerates schema.sql from the live migrations (applied to in-memory SQLite).
import { Database } from "bun:sqlite";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const db = new Database(":memory:");
for (const f of readdirSync("migrations").filter((f) => f.endsWith(".up.sql")).sort()) db.exec(readFileSync(`migrations/${f}`, "utf8"));
const rows = db.query("select sql from sqlite_master where sql is not null and name not like 'sqlite_%' order by rowid").all() as { sql: string }[];
writeFileSync("schema.sql", `-- Generated from migrations/*.up.sql (bun run schema). Do not edit.\n${rows.map((r) => `${r.sql};`).join("\n\n")}\n`);
