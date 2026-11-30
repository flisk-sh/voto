import { type D1Like, exec, many, one, } from "./db";
import type { BanRow, CaseRow, JobRow } from "./types";

export function moderationRepo(db: D1Like) {
  return {
    async createCase(c: { id: string; kind: string; listing_id?: string | null; launch_id?: string | null; opened_by?: string | null; report_reason?: string | null; note?: string | null }, now: number) {
      await exec(db, "insert into mod_case (id, kind, listing_id, launch_id, opened_by, report_reason, note, created_at, updated_at) values (?,?,?,?,?,?,?,?,?)",
        c.id, c.kind, c.listing_id ?? null, c.launch_id ?? null, c.opened_by ?? null, c.report_reason ?? null, c.note ?? null, now, now);
    },
    getCase: (id: string) => one<CaseRow>(db, "select * from mod_case where id = ?", id),
    listCases: (state: "open" | "decided", kind?: string | null) =>
      kind
        ? many<CaseRow>(db, "select * from mod_case where state = ? and kind = ? order by created_at desc, id desc", state, kind)
        : many<CaseRow>(db, "select * from mod_case where state = ? order by created_at desc, id desc", state),
    openCases: (kind?: string) =>
      kind
        ? many<CaseRow>(db, "select * from mod_case where state = 'open' and kind = ? order by created_at desc, id desc", kind)
        : many<CaseRow>(db, "select * from mod_case where state = 'open' order by created_at desc, id desc"),
    casesFor: (target: { listing_id?: string; launch_id?: string }) =>
      many<CaseRow>(db, "select * from mod_case where (listing_id = ? or launch_id = ?) order by created_at desc", target.listing_id ?? null, target.launch_id ?? null),
    /** open -> decided exactly once; false when someone decided it first. */
    async decideCase(id: string, decision: string, reason: string, by: string, now: number) {
      return (await exec(db, "update mod_case set state = 'decided', decision = ?, decision_reason = ?, decided_by = ?, decided_at = ?, updated_at = ? where id = ? and state = 'open'", decision, reason, by, now, now, id)) > 0;
    },
    openAppeal: (accountId: string) => one<CaseRow>(db, "select * from mod_case where kind = 'appeal' and state = 'open' and opened_by = ? limit 1", accountId),
    async createBan(b: { id: string; account_id: string; case_id: string; launch_id: string; evidence: string }, now: number) {
      await exec(db, "insert into ban (id, account_id, case_id, launch_id, evidence, created_at, updated_at) values (?,?,?,?,?,?,?)", b.id, b.account_id, b.case_id, b.launch_id, b.evidence, now, now);
    },
    /** A ban in one batch: the ban, the account banned, the launch pulled, the case decided (AC-18). */
    async applyBan(b: { id: string; account_id: string; case_id: string; launch_id: string; evidence: string; reason: string; by: string }, now: number) {
      await db.batch([
        db.prepare("insert into ban (id, account_id, case_id, launch_id, evidence, created_at, updated_at) values (?,?,?,?,?,?,?)").bind(b.id, b.account_id, b.case_id, b.launch_id, b.evidence, now, now),
        db.prepare("update account set state = 'banned', updated_at = ? where id = ?").bind(now, b.account_id),
        db.prepare("update launch set state = 'pulled', updated_at = ? where id = ?").bind(now, b.launch_id),
        db.prepare("update mod_case set state = 'decided', decision = 'banned', decision_reason = ?, decided_by = ?, decided_at = ?, updated_at = ? where id = ? and state = 'open'").bind(b.reason, b.by, now, now, b.case_id),
      ]);
    },
    /** An upheld appeal restores everything in one batch: ban lifted, account active, launch back (AC-18). */
    async upholdAppeal(a: { case_id: string; ban_id: string; account_id: string; launch_id: string; reason: string; by: string }, now: number) {
      await db.batch([
        db.prepare("update ban set state = 'lifted', lifted_at = ?, updated_at = ? where id = ?").bind(now, now, a.ban_id),
        db.prepare("update account set state = 'active', updated_at = ? where id = ?").bind(now, a.account_id),
        db.prepare("update launch set state = 'revealed', updated_at = ? where id = ? and state = 'pulled'").bind(now, a.launch_id),
        db.prepare("update mod_case set state = 'decided', decision = 'upheld', decision_reason = ?, decided_by = ?, decided_at = ?, updated_at = ? where id = ? and state = 'open'").bind(a.reason, a.by, now, now, a.case_id),
      ]);
    },
    getBan: (id: string) => one<BanRow>(db, "select * from ban where id = ?", id),
    banForLaunch: (launchId: string) => one<BanRow>(db, "select * from ban where launch_id = ? order by created_at desc limit 1", launchId),
    activeBan: (accountId: string) => one<BanRow>(db, "select * from ban where account_id = ? and state = 'active' limit 1", accountId),
    async liftBan(id: string, now: number) { await exec(db, "update ban set state = 'lifted', lifted_at = ?, updated_at = ? where id = ?", now, now, id); },
  };
}

/** Imports spend outside fetches and the shared free AI allowance, so they are counted per person and for the whole site (review 47). */
export function importHitsRepo(db: D1Like) {
  return {
    /**
     * Records one import and answers whether it is within the limits: per person per hour, per person per day and the site's day.
     * One conditional insert, so two requests at once cannot both take the last place (read-then-insert let them). A refused import is not recorded.
     */
    async allow(id: string, accountId: string, now: number, limits: { perAccountPerHour: number; perAccountPerDay: number; perDay: number }): Promise<boolean> {
      const hour = now - 3_600_000;
      const day = now - 86_400_000;
      return (await exec(db,
        `insert into import_hit (id, account_id, hit_at) select ?, ?, ?
         where (select count(*) from import_hit where account_id = ? and hit_at > ?) < ?
           and (select count(*) from import_hit where account_id = ? and hit_at > ?) < ?
           and (select count(*) from import_hit where hit_at > ?) < ?`,
        id, accountId, now, accountId, hour, limits.perAccountPerHour, accountId, day, limits.perAccountPerDay, day, limits.perDay)) > 0;
    },
    purgeOlderThan: (now: number) => exec(db, "delete from import_hit where hit_at < ?", now - 2 * 86_400_000),
  };
}

export function jobsRepo(db: D1Like) {
  const DAY = 86_400_000;
  return {
    get: (job: string, key: string) => one<JobRow>(db, "select * from job_run where job = ? and run_key = ?", job, key),
    /** Idempotency: a done or dead key is skipped; a failed or new key starts (or restarts). */
    async begin(job: string, key: string, now: number): Promise<"started" | "skip"> {
      const row = await one<JobRow>(db, "select * from job_run where job = ? and run_key = ?", job, key);
      if (!row) {
        await exec(db, "insert or ignore into job_run (id, job, run_key, state, attempts, created_at, updated_at) values (?,?,?,'running',1,?,?)", crypto.randomUUID(), job, key, now, now);
        return "started";
      }
      if (row.state === "done" || row.state === "dead") return "skip";
      const changed = await exec(db, "update job_run set state = 'running', attempts = attempts + 1, updated_at = ? where id = ? and state = ?", now, row.id, row.state);
      return changed > 0 ? "started" : "skip";
    },
    /** The keys of a job whose run is finished for good (done or dead) and that contain `:`, newest rows only: one read tells a tick what to skip (R3). */
    async doneKeys(job: string, like: string, sinceMs: number): Promise<Set<string>> {
      const rows = await many<{ run_key: string }>(db, "select run_key from job_run where job = ? and run_key like ? and state in ('done', 'dead') and created_at >= ?", job, like, sinceMs);
      return new Set(rows.map((r) => r.run_key));
    },
    async finish(job: string, key: string, now: number) { await exec(db, "update job_run set state = 'done', updated_at = ? where job = ? and run_key = ?", now, job, key); },
    async fail(job: string, key: string, error: string, now: number, maxAttempts: number) {
      await exec(db, "update job_run set state = case when attempts >= ? then 'dead' else 'failed' end, last_error = ?, updated_at = ? where job = ? and run_key = ?", maxAttempts, error.slice(0, 500), now, job, key);
    },
    async setCursor(job: string, key: string, cursor: string, now: number) { await exec(db, "update job_run set cursor = ?, updated_at = ? where job = ? and run_key = ?", cursor, now, job, key); },
    /** A batch of a long job finished: remember where to continue and forget earlier failures. */
    async batchDone(job: string, key: string, cursor: string | null, now: number) {
      await exec(db, "update job_run set cursor = ?, attempts = 0, state = 'running', last_error = null, updated_at = ? where job = ? and run_key = ?", cursor, now, job, key);
    },
    failed: (limit: number) => many<JobRow>(db, "select * from job_run where state = 'failed' order by updated_at limit ?", limit),
    purgeOlderThan: (now: number, days: number) => exec(db, "delete from job_run where created_at < ?", now - days * DAY),
  };
}
