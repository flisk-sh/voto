// The slice of the D1 API the repositories use, so tests can run them on bun:sqlite (D1 is SQLite).
export interface D1Stmt {
  bind(...values: unknown[]): D1Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}
export interface D1Like {
  prepare(sql: string): D1Stmt;
  batch(stmts: D1Stmt[]): Promise<unknown[]>;
}

export async function one<T>(db: D1Like, sql: string, ...args: unknown[]): Promise<T | null> {
  return db.prepare(sql).bind(...args).first<T>();
}
export async function many<T>(db: D1Like, sql: string, ...args: unknown[]): Promise<T[]> {
  return (await db.prepare(sql).bind(...args).all<T>()).results;
}
export async function exec(db: D1Like, sql: string, ...args: unknown[]): Promise<number> {
  return (await db.prepare(sql).bind(...args).run()).meta.changes;
}
export const isUnique = (e: unknown, hint?: string) => {
  const m = String((e as Error)?.message ?? e);
  return /UNIQUE constraint failed/i.test(m) && (!hint || m.includes(hint));
};

/** Several reads in ONE round trip: a D1 batch counts as a single query against the per-invocation limit (free plan: 50). */
export async function readBatch(db: D1Like, stmts: D1Stmt[]): Promise<Record<string, unknown>[][]> {
  return ((await db.batch(stmts)) as { results: Record<string, unknown>[] }[]).map((r) => r.results);
}
