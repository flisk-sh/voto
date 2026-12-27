import { type D1Like, exec, many, one } from "./db";
import { uuidv7 } from "./ids";
import type { AccountRow, NoticeRow } from "./types";

export function accountsRepo(db: D1Like) {
  return {
    /**
     * The earlier creation date wins: an account made before login sent the date holds its first sign-in day, and the next
     * sign-in corrects it. A sign-in without a date comes in as now, so it never replaces a real one.
     */
    async upsertFromLogin(a: { id?: string; provider: string; provider_user_id: string; provider_created_at: number; display_name: string; avatar_url?: string | null; email?: string | null }, now: number): Promise<AccountRow> {
      await exec(db, `insert into account (id, provider, provider_user_id, provider_created_at, display_name, avatar_url, email, created_at, updated_at)
        values (?, ?, ?, ?, ?, ?, ?, ?, ?)
        on conflict (provider, provider_user_id) do update set display_name = excluded.display_name, avatar_url = excluded.avatar_url, email = coalesce(excluded.email, email), provider_created_at = min(provider_created_at, excluded.provider_created_at), updated_at = excluded.updated_at`,
        a.id ?? uuidv7(now), a.provider, a.provider_user_id, a.provider_created_at, a.display_name, a.avatar_url ?? null, a.email ?? null, now, now);
      return (await one<AccountRow>(db, "select * from account where provider = ? and provider_user_id = ?", a.provider, a.provider_user_id))!;
    },
    get: (id: string) => one<AccountRow>(db, "select * from account where id = ?", id),
    getByProvider: (provider: string, providerUserId: string) => one<AccountRow>(db, "select * from account where provider = ? and provider_user_id = ?", provider, providerUserId),
    /** Counts one active day per PT day. */
    async touchActive(id: string, ptDay: string, now: number) {
      await exec(db, "update account set active_days = active_days + 1, last_active_on = ?, updated_at = ? where id = ? and (last_active_on is null or last_active_on <> ?)", ptDay, now, id, ptDay);
    },
    async setState(id: string, state: "active" | "banned", now: number) {
      await exec(db, "update account set state = ?, updated_at = ? where id = ?", state, now, id);
    },
  };
}

export function noticesRepo(db: D1Like) {
  return {
    async add(n: { account_id: string; kind: string; subject_id?: string | null; body: string }, now: number): Promise<NoticeRow> {
      const id = uuidv7(now);
      await exec(db, "insert into notice (id, account_id, kind, subject_id, body, created_at) values (?, ?, ?, ?, ?, ?)", id, n.account_id, n.kind, n.subject_id ?? null, n.body, now);
      return (await one<NoticeRow>(db, "select * from notice where id = ?", id))!;
    },
    unread: (accountId: string) => many<NoticeRow>(db, "select * from notice where account_id = ? and read_at is null order by created_at desc, id desc", accountId),
    list: (accountId: string, limit: number) => many<NoticeRow>(db, "select * from notice where account_id = ? order by created_at desc, id desc limit ?", accountId, limit),
    /** Newest first. `after` is the id of the last item of the previous page. */
    async page(accountId: string, o: { after?: string; before?: string; limit: number }): Promise<{ items: NoticeRow[]; has_next: boolean; has_prev: boolean }> {
      const anchor = async (id: string) => one<NoticeRow>(db, "select * from notice where id = ? and account_id = ?", id, accountId);
      let items: NoticeRow[];
      let hasPrev = false;
      if (o.before) {
        const a = await anchor(o.before);
        items = a ? (await many<NoticeRow>(db, "select * from notice where account_id = ? and (created_at > ? or (created_at = ? and id > ?)) order by created_at asc, id asc limit ?", accountId, a.created_at, a.created_at, a.id, o.limit + 1)).reverse() : [];
        hasPrev = items.length > o.limit;
        if (hasPrev) items = items.slice(1);
        return { items, has_next: !!a, has_prev: hasPrev };
      }
      const a = o.after ? await anchor(o.after) : null;
      const rows = a
        ? await many<NoticeRow>(db, "select * from notice where account_id = ? and (created_at < ? or (created_at = ? and id < ?)) order by created_at desc, id desc limit ?", accountId, a.created_at, a.created_at, a.id, o.limit + 1)
        : await many<NoticeRow>(db, "select * from notice where account_id = ? order by created_at desc, id desc limit ?", accountId, o.limit + 1);
      return { items: rows.slice(0, o.limit), has_next: rows.length > o.limit, has_prev: !!a };
    },
    async markRead(id: string, accountId: string, now: number) {
      return (await exec(db, "update notice set read_at = ? where id = ? and account_id = ?", now, id, accountId)) > 0;
    },
    async markEmailed(id: string, now: number) {
      await exec(db, "update notice set emailed_at = ? where id = ?", now, id);
    },
  };
}
