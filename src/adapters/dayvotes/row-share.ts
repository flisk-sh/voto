import type { SqlLike } from "./day-votes";

/**
 * Voto's own share of what every Durable Object of the Cloudflare account may use together in a UTC day (5,000,000 rows read, 100,000
 * rows written). Over that limit none of them starts, whichever site it belongs to, so a day's votes stop well before it (ADR-0018).
 * Measured on Workers: a vote reads about 5 rows and writes 3, a look at one's own votes reads 2 plus one for each vote.
 */
export const READS_PER_DAY = 1_000_000;
export const WRITES_PER_DAY = 45_000;
/** How often one voter may vote or take back in an hour. A person never gets there; a script does. */
export const CHANGES_PER_HOUR = 200;

/** Saving the count costs a row too, so it is saved once this much came together. An object that restarts forgets at most this. */
const SAVE_READS = 10_000;
const SAVE_WRITES = 300;
const HOUR = 3_600_000;

/** What the SQL cursor of a Durable Object tells, on top of its rows. Bun's SQLite in the tests has no such numbers. */
interface CountedCursor { toArray(): any[]; rowsRead?: number; rowsWritten?: number }

export class RowShare implements SqlLike {
  #day = "";
  #read = 0;
  #written = 0;
  #saved = { read: 0, written: 0 };
  #hour = 0;
  #changes = new Map<string, number>();
  constructor(private inner: { exec(q: string, ...b: unknown[]): CountedCursor }, private now: () => number) {}

  exec(query: string, ...bindings: unknown[]) {
    const cursor = this.inner.exec(query, ...bindings);
    const rows = cursor.toArray(); // the counts are final once every row was taken
    this.#turn();
    this.#read += cursor.rowsRead ?? 0;
    this.#written += cursor.rowsWritten ?? 0;
    return { toArray: () => rows };
  }

  /** Goes on from what an earlier run of the object had saved. Called once the tables are there. */
  load(): void {
    const row = this.exec("select utc_day, rows_read, rows_written from row_use where id = 1").toArray()[0];
    if (row?.utc_day !== this.#day) return;
    this.#read += row.rows_read;
    this.#written += row.rows_written;
    this.#saved = { read: this.#read, written: this.#written };
  }

  save(): void {
    this.#turn();
    if (this.#read - this.#saved.read < SAVE_READS && this.#written - this.#saved.written < SAVE_WRITES) return;
    this.#saved = { read: this.#read, written: this.#written };
    this.exec("insert or replace into row_use (id, utc_day, rows_read, rows_written) values (1, ?, ?, ?)", this.#day, this.#read, this.#written);
  }

  /** Whether the day's share is used up. Reads nothing, so asking again and again costs nothing. */
  spent(): boolean {
    this.#turn();
    return this.#read >= READS_PER_DAY || this.#written >= WRITES_PER_DAY;
  }

  /** Counts one vote change; false when this voter made too many this hour. Kept in memory: a script that keeps asking keeps the object awake. */
  allowChange(voterId: string): boolean {
    const hour = Math.floor(this.now() / HOUR);
    if (hour !== this.#hour) { this.#hour = hour; this.#changes.clear(); }
    const n = (this.#changes.get(voterId) ?? 0) + 1;
    this.#changes.set(voterId, n);
    return n <= CHANGES_PER_HOUR;
  }

  #turn(): void {
    const day = new Date(this.now()).toISOString().slice(0, 10);
    if (day === this.#day) return;
    this.#day = day;
    this.#read = this.#written = 0;
    this.#saved = { read: 0, written: 0 };
  }
}
