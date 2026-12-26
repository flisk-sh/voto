import { Outcome } from "../../domain/errors";
import { type D1Like, exec, isUnique, many, one, readBatch } from "./db";
import { uuidv7 } from "./ids";
import { assembleListings, type ListingIn, listingInsertStmts, PLAN_ROWS_SQL, uniqueKeyOutcome } from "./listings";
import type { LaunchDayRow, LaunchRow, ListingRow, ResultRow } from "./types";

export function launchesRepo(db: D1Like) {
  return {
    getDay: (day: string) => one<LaunchDayRow>(db, "select * from launch_day where day = ?", day),
    ensureDay: (day: string, now: number) => exec(db, "insert or ignore into launch_day (day, created_at, updated_at) values (?, ?, ?)", day, now, now),
    async setDayState(day: string, state: LaunchDayRow["state"], extra: { revealed_at?: number; corrected_at?: number; correction_note?: string; final_at?: number; stars_frozen_at?: number } , now: number) {
      const sets = ["state = ?", "updated_at = ?"];
      const args: unknown[] = [state, now];
      for (const [k, v] of Object.entries(extra)) { sets.push(`${k} = ?`); args.push(v); }
      await exec(db, `update launch_day set ${sets.join(", ")} where day = ?`, ...args, day);
    },
    /** The states of several launch days in one read. */
    async dayStates(days: string[]): Promise<Map<string, LaunchDayRow["state"]>> {
      const out = new Map<string, LaunchDayRow["state"]>();
      const unique = [...new Set(days)];
      if (!unique.length) return out;
      for (const r of await many<{ day: string; state: LaunchDayRow["state"] }>(db, `select day, state from launch_day where day in (${unique.map(() => "?").join(",")})`, ...unique)) out.set(r.day, r.state);
      return out;
    },
    daysByState: (state: string) => many<LaunchDayRow>(db, "select * from launch_day where state = ? order by day", state),

    /** The one-launch rule is enforced by uq_launch_listing_once (AC-09). */
    async create(l: { id: string; listing_id: string; maker_id: string; day: string; state: string; is_relaunch?: boolean | number; spam_reason?: string | null }, now: number) {
      try {
        await db.batch([
          db.prepare("insert or ignore into launch_day (day, created_at, updated_at) values (?, ?, ?)").bind(l.day, now, now),
          db.prepare("insert into launch (id, listing_id, maker_id, day, state, is_relaunch, spam_reason, created_at, updated_at) values (?,?,?,?,?,?,?,?,?)")
            .bind(l.id, l.listing_id, l.maker_id, l.day, l.state, l.is_relaunch ? 1 : 0, l.spam_reason ?? null, now, now),
          db.prepare("update launch_day set launch_count = launch_count + 1, updated_at = ? where day = ?").bind(now, l.day),
        ]);
      } catch (e) {
        if (isUnique(e, "launch.listing_id")) throw new Outcome("product.already_launched", { listing_id: l.listing_id });
        throw e;
      }
    },
    /** A submit in one batch: the listing and its plans, the launch day, the launch, and a case when flagged. `saved`: the listing exists already (a claimed one launching for the first time). */
    async submit(listing: ListingIn, launch: { id: string; day: string; state: string; spam_reason?: string | null }, flaggedCaseId: string | null, now: number, saved = false) {
      const stmts = [
        ...(saved ? [] : listingInsertStmts(db, listing, now)),
        db.prepare("insert or ignore into launch_day (day, created_at, updated_at) values (?, ?, ?)").bind(launch.day, now, now),
        db.prepare("insert into launch (id, listing_id, maker_id, day, state, is_relaunch, spam_reason, created_at, updated_at) values (?,?,?,?,?,0,?,?,?)")
          .bind(launch.id, listing.id, listing.maker_id, launch.day, launch.state, launch.spam_reason ?? null, now, now),
        db.prepare("update launch_day set launch_count = launch_count + 1, updated_at = ? where day = ?").bind(now, launch.day),
      ];
      if (flaggedCaseId)
        stmts.push(db.prepare("insert into mod_case (id, kind, listing_id, launch_id, opened_by, note, created_at, updated_at) values (?, 'flagged_submission', ?, ?, null, ?, ?, ?)")
          .bind(flaggedCaseId, listing.id, launch.id, launch.spam_reason ?? null, now, now));
      try {
        await db.batch(stmts);
      } catch (e) {
        if (isUnique(e, "product_key") || isUnique(e, "app_store_key")) throw await uniqueKeyOutcome(db, listing.product_key, listing.app_store_key);
        if (isUnique(e, "launch.listing_id")) throw new Outcome("product.already_launched", { listing_id: listing.id });
        throw e;
      }
    },
    /** Launches a Maker has on a launch day, for the 3-per-day limit (rejected ones do not count). */
    async countByMakerAndDay(makerId: string, day: string): Promise<number> {
      return (await one<{ n: number }>(db, "select count(*) n from launch where maker_id = ? and day = ? and state <> 'rejected'", makerId, day))!.n;
    },
    // ---- Day jobs (T15) ----
    /** Days in a state up to and including `upTo` (a missed tick is repaired by the next one). */
    dueDays: (state: string, upTo: string) => many<LaunchDayRow>(db, "select * from launch_day where state = ? and day <= ? order by day", state, upTo),
    /** Going live: scheduled launches go live and the day goes live, which locks the listings (AC-07). */
    async startDay(day: string, now: number) {
      await db.batch([
        db.prepare("insert or ignore into launch_day (day, created_at, updated_at) values (?, ?, ?)").bind(day, now, now),
        db.prepare("update launch set state = 'live', updated_at = ? where day = ? and state = 'scheduled'").bind(now, day),
        db.prepare("update launch_day set state = 'live', updated_at = ? where day = ? and state = 'scheduled'").bind(now, day),
      ]);
    },
    /** Launches of a day that still need their stars read, with the repo to ask about, in id order after `afterId`: one joined read (R2). */
    starsDue: (day: string, afterId: string, limit: number) =>
      many<{ id: string; source_repo: string }>(db, "select l.id, li.source_repo from launch l join listing li on li.id = l.listing_id where l.day = ? and l.state in ('live', 'revealed') and l.stars_frozen is null and li.source_repo is not null and l.id > ? order by l.id limit ?", day, afterId, limit),
    /** The same read for named launches (the ones whose first read failed), still only those with no stars written. */
    starsDueIds: (ids: string[]) =>
      ids.length ? many<{ id: string; source_repo: string }>(db, `select l.id, li.source_repo from launch l join listing li on li.id = l.listing_id where l.id in (${ids.map(() => "?").join(",")}) and l.state in ('live', 'revealed') and l.stars_frozen is null and li.source_repo is not null order by l.id`, ...ids) : Promise.resolve([]),
    /** Frozen once, many launches in one write: a later value never overwrites it (AC-10). */
    async setStarsFrozenMany(rows: { id: string; stars: number }[], now: number) {
      if (rows.length) await db.batch(rows.map((r) => db.prepare("update launch set stars_frozen = ?, updated_at = ? where id = ? and stars_frozen is null").bind(r.stars, now, r.id)));
    },
    /** Several awards in one write; returns how many were new (the unique key makes a rerun a no-op). */
    async issueAwards(list: { period_kind: string; period_key: string; place: number; launch_id: string }[], now: number): Promise<number> {
      if (!list.length) return 0;
      const res = (await db.batch(list.map((a) => db.prepare("insert or ignore into award (id, period_kind, period_key, place, launch_id, issued_at) values (?,?,?,?,?,?)").bind(uuidv7(now), a.period_kind, a.period_key, a.place, a.launch_id, now)))) as { meta: { changes: number } }[];
      return res.reduce((n, r) => n + (r.meta?.changes ?? 0), 0);
    },
    /** The awards (kind and key) already issued for a day: the day's own and the week and month it falls in. */
    awardPeriods: (day: string, weekKey: string, monthKey: string) =>
      many<{ period_kind: "day" | "week" | "month"; period_key: string }>(db, "select distinct period_kind, period_key from award where (period_kind = 'day' and period_key = ?) or (period_kind = 'week' and period_key = ?) or (period_kind = 'month' and period_key = ?)", day, weekKey, monthKey),
    /** The awards of one period as they stand: who holds each place and since when. */
    awardsOf: (kind: string, key: string) => many<{ place: number; launch_id: string; issued_at: number }>(db, "select place, launch_id, issued_at from award where period_kind = ? and period_key = ? order by place", kind, key),
    /** A period's awards are set to exactly this list in one write (a ban or a restore changed the ranks); each place carries its own date (N12). */
    async replaceAwards(kind: string, key: string, list: { place: number; launch_id: string; issued_at: number }[]) {
      await db.batch([
        db.prepare("delete from award where period_kind = ? and period_key = ?").bind(kind, key),
        ...list.map((a) => db.prepare("insert into award (id, period_kind, period_key, place, launch_id, issued_at) values (?,?,?,?,?,?)").bind(uuidv7(a.issued_at), kind, key, a.place, a.launch_id, a.issued_at)),
      ]);
    },
    markStarsFrozen: (day: string, now: number) => exec(db, "update launch_day set stars_frozen_at = ?, updated_at = ? where day = ? and stars_frozen_at is null", now, now, day),
    /** Revealed -> final once the correction window is over. False when it was not revealed. */
    async finalizeDay(day: string, now: number): Promise<boolean> {
      return (await exec(db, "update launch_day set state = 'final', final_at = ?, updated_at = ? where day = ? and state = 'revealed'", now, now, day)) > 0;
    },
    /** Scored launches of a period (rank not null), with what a tie-break needs. */
    resultsBetween: (from: string, to: string) =>
      many<{ launch_id: string; day: string; score: number; rank: number; created_at: number; listing_id: string }>(db,
        "select r.launch_id, r.day, r.score, r.rank, l.created_at, l.listing_id from launch_result r join launch l on l.id = r.launch_id where r.day between ? and ? and r.rank is not null order by r.day, r.launch_id", from, to),
    daysBetween: (from: string, to: string) => many<LaunchDayRow>(db, "select * from launch_day where day between ? and ? order by day", from, to),
    get: (id: string) => one<LaunchRow>(db, "select * from launch where id = ?", id),
    getByListing: (listingId: string) => many<LaunchRow>(db, "select * from launch where listing_id = ? order by created_at desc", listingId),
    /** Every launch of a day in those states with its listing and plans: ONE round trip however many launches (free plan: 50 queries). */
    async cardsByDay(day: string, states: string[]): Promise<{ launch: LaunchRow; listing: ListingRow }[]> {
      const ph = states.map(() => "?").join(",");
      const sub = `select listing_id from launch where day = ? and state in (${ph})`;
      const [launches, listings, plans] = await readBatch(db, [
        db.prepare(`select * from launch where day = ? and state in (${ph}) order by created_at, id`).bind(day, ...states),
        db.prepare(`select * from listing where id in (${sub})`).bind(day, ...states),
        db.prepare(`${PLAN_ROWS_SQL} where listing_id in (${sub}) order by listing_id, position, name`).bind(day, ...states),
      ]);
      const byId = new Map(assembleListings(listings, plans).map((l) => [l.id, l]));
      return (launches as unknown as LaunchRow[]).filter((l) => byId.has(l.listing_id)).map((launch) => ({ launch, listing: byId.get(launch.listing_id)! }));
    },
    /** The ranked results of a revealed day with launches, listings, plans and awards, in one round trip. */
    async resultCards(day: string) {
      const sub = "select listing_id from launch where day = ?";
      const [results, launches, listings, plans, awards] = await readBatch(db, [
        db.prepare("select * from launch_result where day = ? and rank is not null order by rank, launch_id").bind(day),
        db.prepare("select * from launch where day = ?").bind(day),
        db.prepare(`select * from listing where id in (${sub})`).bind(day),
        db.prepare(`${PLAN_ROWS_SQL} where listing_id in (${sub}) order by listing_id, position, name`).bind(day),
        db.prepare("select launch_id, period_kind, period_key, place, issued_at from award where launch_id in (select id from launch where day = ?) order by issued_at, id").bind(day),
      ]);
      const lById = new Map((launches as unknown as LaunchRow[]).map((l) => [l.id, l]));
      const liById = new Map(assembleListings(listings, plans).map((l) => [l.id, l]));
      return (results as unknown as ResultRow[]).flatMap((r) => {
        const launch = lById.get(r.launch_id);
        const listing = launch && liById.get(launch.listing_id);
        return launch && listing ? [{ result: r, launch, listing, awards: (awards as any[]).filter((a) => a.launch_id === r.launch_id) }] : [];
      });
    },
    /** A change that shows on the day's pages (a listing edit, a price or badge change) re-keys the day's snapshots. */
    touchDay: (day: string, now: number) => exec(db, "update launch_day set updated_at = max(updated_at + 1, ?) where day = ?", now, day),
    listByDay: async (day: string, states: string[]) =>
      many<LaunchRow>(db, `select * from launch where day = ? and state in (${states.map(() => "?").join(",")}) order by created_at, id`, day, ...states),
    listByMaker: (makerId: string) => many<LaunchRow>(db, "select * from launch where maker_id = ? order by day desc, id desc", makerId),
    async setState(id: string, state: string, now: number, extra: { reject_reason?: string | null; spam_reason?: string | null } = {}) {
      const sets = ["state = ?", "updated_at = ?"];
      const args: unknown[] = [state, now];
      for (const [k, v] of Object.entries(extra)) { sets.push(`${k} = ?`); args.push(v); }
      await exec(db, `update launch set ${sets.join(", ")} where id = ?`, ...args, id);
    },
    async moveDay(id: string, day: string, now: number) {
      await db.batch([
        db.prepare("insert or ignore into launch_day (day, created_at, updated_at) values (?, ?, ?)").bind(day, now, now),
        db.prepare("update launch_day set launch_count = launch_count - 1, updated_at = ? where day = (select day from launch where id = ?)").bind(now, id),
        db.prepare("update launch set day = ?, updated_at = ? where id = ?").bind(day, now, id),
        db.prepare("update launch_day set launch_count = launch_count + 1, updated_at = ? where day = ?").bind(now, day),
      ]);
    },
    /** Frozen once: a later value never overwrites it (AC-10). */
    setStarsFrozen: (id: string, stars: number, now: number) => exec(db, "update launch set stars_frozen = ?, updated_at = ? where id = ? and stars_frozen is null", stars, now, id),

    /** Results exist only after the reveal; a sealed day cannot be listed (AC-01, AC-12). */
    async listResults(day: string): Promise<ResultRow[]> {
      const d = await one<LaunchDayRow>(db, "select * from launch_day where day = ?", day);
      if (!d || (d.state !== "revealed" && d.state !== "final")) throw new Outcome("day.sealed");
      return many<ResultRow>(db, "select * from launch_result where day = ? order by case when rank is null then 1 else 0 end, rank, launch_id", day);
    },
    getResult: (launchId: string) => one<ResultRow>(db, "select * from launch_result where launch_id = ?", launchId),
    async writeResults(day: string, rows: Pick<ResultRow, "launch_id" | "rank" | "score" | "votes_received" | "nc_automated" | "nc_coordinated" | "nc_low_trust" | "rules_version">[], now: number) {
      await db.batch(rows.map((r) =>
        db.prepare(`insert into launch_result (launch_id, day, rank, score, votes_received, nc_automated, nc_coordinated, nc_low_trust, rules_version, scored_at, updated_at)
          values (?,?,?,?,?,?,?,?,?,?,?) on conflict (launch_id) do update set rank = excluded.rank, score = excluded.score, votes_received = excluded.votes_received,
          nc_automated = excluded.nc_automated, nc_coordinated = excluded.nc_coordinated, nc_low_trust = excluded.nc_low_trust, rules_version = excluded.rules_version, updated_at = excluded.updated_at`)
          .bind(r.launch_id, day, r.rank, r.score, r.votes_received, r.nc_automated, r.nc_coordinated, r.nc_low_trust, r.rules_version, now, now)));
    },
    /** The reveal's one write: results, the day marked revealed, and its live launches marked revealed. */
    async revealDay(day: string, rows: Pick<ResultRow, "launch_id" | "rank" | "score" | "votes_received" | "nc_automated" | "nc_coordinated" | "nc_low_trust" | "rules_version">[], now: number) {
      await db.batch([
        ...rows.map((r) =>
          db.prepare(`insert into launch_result (launch_id, day, rank, score, votes_received, nc_automated, nc_coordinated, nc_low_trust, rules_version, scored_at, updated_at)
            values (?,?,?,?,?,?,?,?,?,?,?) on conflict (launch_id) do update set rank = excluded.rank, score = excluded.score, votes_received = excluded.votes_received,
            nc_automated = excluded.nc_automated, nc_coordinated = excluded.nc_coordinated, nc_low_trust = excluded.nc_low_trust, rules_version = excluded.rules_version, updated_at = excluded.updated_at`)
            .bind(r.launch_id, day, r.rank, r.score, r.votes_received, r.nc_automated, r.nc_coordinated, r.nc_low_trust, r.rules_version, now, now)),
        db.prepare("update launch set state = 'revealed', updated_at = ? where day = ? and state = 'live'").bind(now, day),
        db.prepare("update launch_day set state = 'revealed', revealed_at = coalesce(revealed_at, ?), updated_at = ? where day = ? and state in ('scheduled', 'live')").bind(now, now, day),
      ]);
    },
    /** A correction: new results and the corrected date and note Visitors see (AC-22). */
    async applyCorrection(day: string, rows: Pick<ResultRow, "launch_id" | "rank" | "score" | "votes_received" | "nc_automated" | "nc_coordinated" | "nc_low_trust" | "rules_version">[], note: string, now: number) {
      await db.batch([
        ...rows.map((r) =>
          db.prepare("update launch_result set rank = ?, score = ?, votes_received = ?, nc_automated = ?, nc_coordinated = ?, nc_low_trust = ?, rules_version = ?, updated_at = ? where launch_id = ?")
            .bind(r.rank, r.score, r.votes_received, r.nc_automated, r.nc_coordinated, r.nc_low_trust, r.rules_version, now, r.launch_id)),
        db.prepare("update launch_day set corrected_at = ?, correction_note = ?, updated_at = ? where day = ?").bind(now, note, now, day),
      ]);
    },
    async issueAward(a: { period_kind: string; period_key: string; place: number; launch_id: string }, now: number): Promise<boolean> {
      return (await exec(db, "insert or ignore into award (id, period_kind, period_key, place, launch_id, issued_at) values (?,?,?,?,?,?)", uuidv7(now), a.period_kind, a.period_key, a.place, a.launch_id, now)) > 0;
    },
    listAwards: (launchId: string) => many<{ period_kind: string; period_key: string; place: number; issued_at: number }>(db, "select period_kind, period_key, place, issued_at from award where launch_id = ? and exists (select 1 from launch where id = award.launch_id and state <> 'pulled') order by issued_at, id", launchId),
  };
}
