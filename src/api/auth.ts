import type { AccountRow } from "../adapters/d1/types";
import { auth, GITHUB, sessionEnv } from "../adapters/login/session";
import { Outcome } from "../domain/errors";
import { assertNotBanned } from "../domain/moderation/ban";
import type { Ctx } from "./types";

/** The signed-in account, or null. A banned account is still returned; callers decide. */
export async function sessionAccount(ctx: Ctx): Promise<AccountRow | null> {
  const user = await auth.read(ctx.request, sessionEnv(ctx.deps.config), ctx.deps.now());
  return user ? await ctx.deps.repos.accounts.getByProvider(GITHUB, String(user.id)) : null;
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
