import type { AccountRow, NoticeRow } from "../adapters/d1/types";
import { clearSessionCookie, issueSession } from "../adapters/login/token";
import { Outcome } from "../domain/errors";
import { isModerator, requireAccount, sessionAccount } from "./auth";
import { iso, isUuid, noContent, ok, readJson } from "./http";
import type { Ctx, Handler } from "./types";

export const accountBody = (a: AccountRow) => ({ id: a.id, provider: a.provider, display_name: a.display_name, avatar_url: a.avatar_url, state: a.state });
export const noticeBody = (n: NoticeRow) => ({ id: n.id, kind: n.kind, subject_id: n.subject_id, body: n.body, read_at: iso(n.read_at), created_at: iso(n.created_at)! });

async function meBody(ctx: Ctx, a: AccountRow) {
  return { account: accountBody(a), unread_notices: (await ctx.deps.repos.notices.unread(a.id)).length, is_moderator: isModerator(ctx, a) };
}

export const handlers: Record<string, Handler> = {
  createSession: async (ctx) => {
    const { login_token } = await readJson<{ login_token?: unknown }>(ctx);
    if (typeof login_token !== "string" || !login_token) throw new Outcome("validation.failed", { fields: { login_token: "Send the token from the sign-in page." } });
    const id = await ctx.deps.verifyLogin(login_token); // auth.invalid_token on a bad token; no session is set
    const account = await ctx.deps.repos.accounts.upsertFromLogin(id, ctx.deps.now());
    const cookie = await issueSession(account.id, ctx.deps.config.sessionSecret, ctx.deps.now());
    const banned = account.state === "banned" || (await ctx.deps.repos.moderation.activeBan(account.id));
    if (banned) {
      // A banned account cannot vote, submit or claim, but keeps a session to read its notice and appeal (AC-18, SCR-14).
      const res = Response.json({ code: "account.banned", message: "This account is banned. See your notices to appeal.", details: { notice_url: "/me/notice" } }, { status: 403 });
      res.headers.append("set-cookie", cookie);
      return res;
    }
    const res = ok(await meBody(ctx, account));
    res.headers.append("set-cookie", cookie);
    return res;
  },
  deleteSession: async (ctx) => {
    if (!(await sessionAccount(ctx))) throw new Outcome("auth.required");
    const res = noContent();
    res.headers.append("set-cookie", clearSessionCookie());
    return res;
  },
  getMe: async (ctx) => ok(await meBody(ctx, await requireAccount(ctx, { allowBanned: true }))),
  listMyNotices: async (ctx) => {
    const a = await requireAccount(ctx, { allowBanned: true });
    const q = ctx.url.searchParams;
    const limit = Math.min(100, Math.max(1, Number(q.get("limit") ?? 20) || 20));
    const after = q.get("after") ?? undefined;
    const before = q.get("before") ?? undefined;
    if ((after && !isUuid(after)) || (before && !isUuid(before))) throw new Outcome("validation.failed", { fields: { cursor: "That page marker is not valid." } });
    const page = await ctx.deps.repos.notices.page(a.id, { after, before, limit });
    return ok({ items: page.items.map(noticeBody), has_next: page.has_next, has_prev: page.has_prev, next_cursor: page.has_next ? page.items.at(-1)!.id : null });
  },
  markNoticeRead: async (ctx) => {
    const a = await requireAccount(ctx, { allowBanned: true });
    if (!isUuid(ctx.params.notice_id) || !(await ctx.deps.repos.notices.markRead(ctx.params.notice_id, a.id, ctx.deps.now()))) throw new Outcome("resource.not_found");
    return noContent();
  },
};
