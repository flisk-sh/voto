import { Outcome } from "../../domain/errors";
import { type D1Like, exec, isUnique, many, one, readBatch } from "./db";
import { uuidv7 } from "./ids";
import type { ClaimRow, ListingRow, MentionRow, PlanRow } from "./types";

type ListingIn = Omit<ListingRow, "app_store_key" | "plans" | "badge_verified_at" | "price_status" | "price_changed_on" | "last_price_check_at" | "failed_price_reads" | "created_at" | "updated_at"> & { plans?: PlanRow[]; app_store_key?: string | null };
const EDITABLE = ["product_key", "app_store_key", "name", "tagline", "website_url", "app_store_url", "logo_url", "picture_url", "description", "category", "kind", "pricing_model", "free_trial_days", "offer_text", "offer_ends_on", "pricing_url", "refunds", "source_repo"] as const;

export type { ListingIn };

/** Listing rows and their plans (the two reads of one batch) as full rows. */
export function assembleListings(rows: any[], plans: any[]): ListingRow[] {
  const by = new Map<string, PlanRow[]>();
  for (const { listing_id, ...p } of plans) (by.get(listing_id) ?? by.set(listing_id, []).get(listing_id)!).push(p as PlanRow);
  return rows.map((r) => ({ ...r, platforms: JSON.parse(r.platforms), plans: by.get(r.id) ?? [] }));
}
export const PLAN_ROWS_SQL = "select listing_id, name, amount_minor, currency, billing_period from listing_plan";

/** The statements that insert a listing and its plans, so a submit can add them to one batch. */
export function listingInsertStmts(db: D1Like, l: ListingIn, now: number) {
  const insert = db.prepare(`insert into listing (id, product_key, app_store_key, maker_id, origin, name, tagline, website_url, app_store_url, logo_url, category, kind, platforms, pricing_model,
        free_trial_days, offer_text, offer_ends_on, pricing_url, refunds, source_repo, picture_url, description, created_at, updated_at) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(l.id, l.product_key, l.app_store_key ?? null, l.maker_id, l.origin, l.name, l.tagline, l.website_url, l.app_store_url, l.logo_url, l.category, l.kind, JSON.stringify(l.platforms), l.pricing_model,
      l.free_trial_days, l.offer_text, l.offer_ends_on, l.pricing_url, l.refunds, l.source_repo, l.picture_url ?? null, l.description ?? null, now, now);
  const plans = (l.plans ?? []).map((p, i) =>
    db.prepare("insert into listing_plan (id, listing_id, name, amount_minor, currency, billing_period, position, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(uuidv7(now), l.id, p.name, p.amount_minor, p.currency, p.billing_period, i, now, now));
  return [insert, ...plans];
}

export async function uniqueKeyOutcome(db: D1Like, key: string, appStoreKey?: string | null): Promise<Outcome> {
  const existing = await one<{ id: string; maker_id: string | null }>(db, "select id, maker_id from listing where product_key = ? or (? is not null and app_store_key = ?)", key, appStoreKey ?? null, appStoreKey ?? null);
  if (existing?.maker_id === null) return new Outcome("listing.unclaimed", { listing_id: existing.id }, 409);
  return new Outcome("product.already_launched", existing ? { listing_id: existing.id } : undefined);
}

export function listingsRepo(db: D1Like) {
  const PLAN_SQL = "select listing_id, name, amount_minor, currency, billing_period from listing_plan";
  const withPlans = (rows: any[], plans: any[]): ListingRow[] => {
    const by = new Map<string, PlanRow[]>();
    for (const { listing_id, ...p } of plans) (by.get(listing_id) ?? by.set(listing_id, []).get(listing_id)!).push(p as PlanRow);
    return rows.map((r) => ({ ...r, platforms: JSON.parse(r.platforms), plans: by.get(r.id) ?? [] }));
  };
  /** One listing and its plans in one round trip (a D1 batch is a single query against the per-invocation limit). */
  const loadOne = async (sql: string, ...args: unknown[]): Promise<ListingRow | null> => {
    const [rows, plans] = await readBatch(db, [db.prepare(sql).bind(...args), db.prepare(`${PLAN_SQL} where listing_id in (select id from (${sql})) order by position, name`).bind(...args)]);
    return rows.length ? withPlans(rows, plans)[0]! : null;
  };
  /** Many listings with their plans: the plans of the whole set come back in the same single query. */
  const loadMany = async (sql: string, ...args: unknown[]): Promise<ListingRow[]> => {
    const [rows, plans] = await readBatch(db, [db.prepare(sql).bind(...args), db.prepare(`${PLAN_SQL} where listing_id in (select id from (${sql})) order by listing_id, position, name`).bind(...args)]);
    return withPlans(rows, plans);
  };
  const hydrateIds = async (rows: any[]): Promise<ListingRow[]> => {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const plans: any[] = [];
    for (let i = 0; i < ids.length; i += 90) plans.push(...(await many(db, `${PLAN_SQL} where listing_id in (${ids.slice(i, i + 90).map(() => "?").join(",")}) order by listing_id, position, name`, ...ids.slice(i, i + 90))));
    return withPlans(rows, plans);
  };
  const planStmts = (id: string, plans: PlanRow[], now: number) =>
    plans.map((p, i) => db.prepare("insert into listing_plan (id, listing_id, name, amount_minor, currency, billing_period, position, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(uuidv7(now), id, p.name, p.amount_minor, p.currency, p.billing_period, i, now, now));

  return {
    async create(l: ListingIn, now: number): Promise<void> {
      try {
        await db.batch(listingInsertStmts(db, l, now));
      } catch (e) {
        if (isUnique(e, "product_key") || isUnique(e, "app_store_key")) throw await uniqueKeyOutcome(db, l.product_key, l.app_store_key);
        throw e;
      }
    },
    /** Several new listings in one write (the seed job, R4): one batch is one query. Keys must be new; the caller checked with `existingKeys`. */
    async createMany(list: ListingIn[], now: number): Promise<void> {
      if (list.length) await db.batch(list.flatMap((l) => listingInsertStmts(db, l, now)));
    },
    /** Gives the listings nobody claimed the logo of Voto's own list, in one batch. A claimed listing belongs to its Maker and is left alone. */
    async setUnclaimedLogos(items: { key: string; logo_url: string }[], now: number): Promise<void> {
      if (items.length) await db.batch(items.map((i) => db.prepare("update listing set logo_url = ?, updated_at = ? where product_key = ? and origin = 'seed' and maker_id is null and logo_url is not ?").bind(i.logo_url, now, i.key, i.logo_url)));
    },
    /** Which of these product keys already belong to a listing: one read. */
    async existingKeys(keys: string[]): Promise<Set<string>> {
      const out = new Set<string>();
      for (let i = 0; i < keys.length; i += 90) {
        const part = keys.slice(i, i + 90);
        for (const r of await many<{ product_key: string }>(db, `select product_key from listing where product_key in (${part.map(() => "?").join(",")})`, ...part)) out.add(r.product_key);
      }
      return out;
    },
    get: (id: string) => loadOne("select * from listing where id = ?", id),
    /** Several listings by id, in one round trip. */
    async getMany(ids: string[]): Promise<ListingRow[]> {
      const unique = [...new Set(ids)];
      const out: ListingRow[] = [];
      for (let i = 0; i < unique.length; i += 90) {
        const part = unique.slice(i, i + 90);
        out.push(...(await loadMany(`select * from listing where id in (${part.map(() => "?").join(",")})`, ...part)));
      }
      return out;
    },
    /** The newest listings Voto made that nobody has claimed: the products the board shows under the launches (ADR-0016). */
    listUnclaimed: (limit: number) => loadMany("select * from listing where origin = 'seed' and maker_id is null order by id desc limit ?", limit),
    /** Unclaimed listings of one category, for the foot of a product's page. */
    listUnclaimedIn: (category: string, exceptId: string, limit: number) => loadMany("select * from listing where origin = 'seed' and maker_id is null and category = ? and id != ? order by id desc limit ?", category, exceptId, limit),
    getByProductKey: (key: string) => loadOne("select * from listing where product_key = ?", key),
    /** A product is known by its website host and by its app store page: either one matches (AC-09). */
    async getByAnyKey(key: string, appStoreKey: string | null, exceptId?: string) {
      return loadOne("select * from listing where (product_key = ? or (? is not null and app_store_key = ?)) and id <> ? limit 1", key, appStoreKey, appStoreKey, exceptId ?? "");
    },
    listByMaker: (makerId: string) => loadMany("select * from listing where maker_id = ? order by created_at desc, id desc", makerId),
    /** Update the editable facts. `plans`, when given, replaces the plan list. */
    async update(id: string, fields: Partial<Pick<ListingRow, (typeof EDITABLE)[number]>> & { platforms?: string[] }, plans: PlanRow[] | undefined, now: number) {
      const sets: string[] = [];
      const args: unknown[] = [];
      for (const k of EDITABLE) if (k in fields) { sets.push(`${k} = ?`); args.push((fields as any)[k]); }
      if (fields.platforms) { sets.push("platforms = ?"); args.push(JSON.stringify(fields.platforms)); }
      const stmts = [];
      if (sets.length) stmts.push(db.prepare(`update listing set ${sets.join(", ")}, updated_at = ? where id = ?`).bind(...args, now, id));
      if (plans) stmts.push(db.prepare("delete from listing_plan where listing_id = ?").bind(id), ...planStmts(id, plans, now));
      if (stmts.length) await db.batch(stmts);
    },
    /** Does a rejected launch exist whose listing has this website host? (spam-check rule) */
    async rejectedHostExists(host: string): Promise<boolean> {
      const r = await one<{ n: number }>(db, "select count(*) n from launch l join listing li on li.id = l.listing_id where l.state = 'rejected' and (li.website_url like ? or li.website_url like ? or li.product_key = ?)", `http://${host}%`, `https://${host}%`, host);
      return (r?.n ?? 0) > 0;
    },
    async latestPriceCheck(listingId: string) {
      const r = await one<{ outcome: string; found: string | null; checked_at: number }>(db, "select outcome, found, checked_at from price_check where listing_id = ? order by checked_at desc, id desc limit 1", listingId);
      return r ? { ...r, found: r.found ? (JSON.parse(r.found) as PlanRow[]) : null } : null;
    },
    /** Only an unclaimed listing can be claimed: false when somebody else got there first. */
    async setMaker(id: string, makerId: string, now: number): Promise<boolean> {
      // The person who proved the website last is the Maker, and the launches go with the listing (ADR-0022).
      const moved = (await exec(db, "update listing set maker_id = ?, updated_at = ? where id = ?", makerId, now, id)) > 0;
      if (moved) await exec(db, "update launch set maker_id = ?, updated_at = ? where listing_id = ?", makerId, now, id);
      return moved;
    },
    async setBadgeVerified(id: string, at: number | null, now: number) { await exec(db, "update listing set badge_verified_at = ?, updated_at = ? where id = ?", at, now, id); },
    /** A failed read changes the state but not the date of the last good check, so the listing stays due. */
    async setPriceFailure(id: string, s: { price_status: string; failed_price_reads: number; price_changed_on: string | null }, now: number) {
      await exec(db, "update listing set price_status = ?, failed_price_reads = ?, price_changed_on = ?, updated_at = ? where id = ?", s.price_status, s.failed_price_reads, s.price_changed_on, now, id);
    },
    async setPriceState(id: string, s: { price_status: string; failed_price_reads: number; price_changed_on: string | null }, checkedAt: number, now: number) {
      await exec(db, "update listing set price_status = ?, failed_price_reads = ?, price_changed_on = ?, last_price_check_at = ?, updated_at = ? where id = ?", s.price_status, s.failed_price_reads, s.price_changed_on, checkedAt, now, id);
    },
    /** Listings with a pricing page not checked since `before`, oldest check first (idx_listing_price_due). */
    async listPriceDue(before: number, limit: number) {
      const rows = await many(db, "select * from listing where pricing_url is not null and (last_price_check_at is null or last_price_check_at < ?) order by coalesce(last_price_check_at, 0) limit ?", before, limit);
      return hydrateIds(rows);
    },
    /** Claimed paid listings with a pricing page that were not checked for 7 days (T16). */
    async priceDue(before: number, week: string, limit: number) {
      const rows = await many(db, `select * from listing where maker_id is not null and pricing_url is not null and exists (select 1 from listing_plan p where p.listing_id = listing.id)
        and (last_price_check_at is null or last_price_check_at < ?)
        and not exists (select 1 from job_run j where j.job = 'price_check' and j.run_key = listing.id || ':' || ? and j.state in ('done', 'dead'))
        order by coalesce(last_price_check_at, 0), id limit ?`, before, week, limit);
      return hydrateIds(rows);
    },
    /** Listings whose badge was verified and not re-checked in this week's slot. */
    async badgeRecheckDue(week: string, limit: number) {
      const rows = await many(db, `select * from listing where badge_verified_at is not null and website_url is not null
        and not exists (select 1 from job_run j where j.job = 'badge_recheck' and j.run_key = listing.id || ':' || ? and j.state in ('done', 'dead')) order by id limit ?`, week, limit);
      return hydrateIds(rows);
    },
    /**
     * Listings whose mentions are due for a slot. `recent`: launched today or in the past 7 days (hourly slot).
     * `other`: everything else (weekly slot). Done and dead slots are left out; a failed one comes back.
     */
    async mentionsDue(kind: "recent" | "other", fromDay: string, toDay: string, slot: string, limit: number) {
      const recent = "id in (select listing_id from launch where day between ? and ? and state in ('live', 'revealed'))";
      const rows = await many(db, `select * from listing where ${kind === "recent" ? recent : `id not in (select listing_id from launch where day between ? and ? and state in ('live', 'revealed'))`}
        and not exists (select 1 from job_run j where j.job = 'mentions' and j.run_key = listing.id || ':' || ? and j.state in ('done', 'dead')) order by id limit ?`, fromDay, toDay, slot, limit);
      return hydrateIds(rows);
    },
    async recordPriceCheck(c: { listing_id: string; week: string; outcome: string; source: string | null; found: unknown }, now: number): Promise<boolean> {
      return (await exec(db, "insert or ignore into price_check (id, listing_id, week, outcome, source, found, checked_at) values (?,?,?,?,?,?,?)",
        uuidv7(now), c.listing_id, c.week, c.outcome, c.source, c.found == null ? null : JSON.stringify(c.found), now)) > 0;
    },
    /** One batch for the whole set (one query against the per-invocation limit). Known URLs are skipped. */
    async saveMentions(listingId: string, items: { source: string; author: string | null; title: string | null; url: string; posted_at: number }[], now: number): Promise<number> {
      if (!items.length) return 0;
      const res = (await db.batch(items.map((m) => db.prepare("insert or ignore into mention (id, listing_id, source, author, title, url, posted_at, created_at) values (?,?,?,?,?,?,?,?)").bind(uuidv7(now), listingId, m.source, m.author, m.title, m.url, m.posted_at, now)))) as { meta?: { changes: number } }[];
      return res.reduce((n, r) => n + (r.meta?.changes ?? 0), 0);
    },
    listMentions: (listingId: string, limit: number) => many<MentionRow>(db, "select id, listing_id, source, author, title, url, posted_at from mention where listing_id = ? order by posted_at desc, id desc limit ?", listingId, limit),
    async createClaim(c: { id: string; listing_id: string; account_id: string; code: string }, now: number) {
      await exec(db, "insert into claim (id, listing_id, account_id, code, created_at, updated_at) values (?,?,?,?,?,?)", c.id, c.listing_id, c.account_id, c.code, now, now);
    },
    /** Housekeeping: a claim code unanswered past its lifetime is expired. */
    expireOldClaims: (olderThan: number, now: number) => exec(db, "update claim set state = 'expired', updated_at = ? where state = 'pending' and created_at < ?", now, olderThan),
    getClaim: (id: string) => one<ClaimRow>(db, "select * from claim where id = ?", id),
    pendingClaim: (listingId: string, accountId: string) => one<ClaimRow>(db, "select * from claim where listing_id = ? and account_id = ? and state = 'pending' order by created_at desc limit 1", listingId, accountId),
    async setClaimState(id: string, state: "claimed" | "expired", now: number) {
      await exec(db, "update claim set state = ?, claimed_at = case when ? = 'claimed' then ? else claimed_at end, checked_at = ?, updated_at = ? where id = ? and state = 'pending'", state, state, now, now, now, id);
    },
  };
}
