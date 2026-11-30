import type { AccountRow } from "../adapters/d1/types";
import { SESSION_COOKIE, verifySession } from "../adapters/login/token";
import { Outcome } from "../domain/errors";
import { assertNotBanned } from "../domain/moderation/ban";
import type { Ctx } from "./types";

export function cookieValue(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

/** The signed-in account, or null. A banned account is still returned; callers decide. */
export async function sessionAccount(ctx: Ctx): Promise<AccountRow | null> {
  const raw = cookieValue(ctx.request, SESSION_COOKIE);
  if (!raw) return null;
  const id = await verifySession(raw, ctx.deps.config.sessionSecret, ctx.deps.now());
  return id ? await ctx.deps.repos.accounts.get(id) : null;
}

/** Sign-in required; a banned account is refused unless `allowBanned` (it must reach its notices and appeal). */
export async function requireAccount(ctx: Ctx, opts: { allowBanned?: boolean } = {}): Promise<AccountRow> {
  const account = await sessionAccount(ctx);
  if (!account) throw new Outcome("auth.required");
  if (!opts.allowBanned) assertNotBanned(account, await ctx.deps.repos.moderation.activeBan(account.id));
  return account;
}

export const moderatorKey = (a: Pick<AccountRow, "provider" | "provider_user_id">) => `${a.provider}:${a.provider_user_id}`;
export const isModerator = (ctx: Ctx, a: AccountRow) => ctx.deps.config.moderators.includes(moderatorKey(a));

/** Moderator-only: anyone else is denied and learns nothing about the queue (AC-17). */
export async function requireModerator(ctx: Ctx): Promise<AccountRow> {
  const a = await requireAccount(ctx);
  if (!isModerator(ctx, a)) throw new Outcome("mod.forbidden");
  return a;
}
