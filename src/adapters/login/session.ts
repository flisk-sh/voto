// Sign-in through login.flisk.si and the Voto session cookie, both from the shared file src/flisk-session.js (flisk-sh/connectors ADR 0142).
// The token carries the GitHub name and GitHub's number for the account, and (right after a sign-in) when GitHub made the account.
// It has no email, name or picture: the picture is GitHub's own address for the number.
import { fliskSession, type Person, type SessionEnv } from "../../flisk-session.js";

export interface LoginIdentity {
  provider: "github" | "google";
  provider_user_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  provider_created_at: number;
}

/** The cookies are `__Host-flisk_voto` (the session, 30 days) and `__Host-flisk_voto_state` (a started sign-in, 10 minutes). */
export const auth = fliskSession({ slug: "voto", days: 30, donePath: "/auth/done" });

export interface SessionConfig { publicOrigin: string; sessionSecret: string; loginKey: string; loginBase: string }

/** What the shared file reads from the Worker's settings. publicOrigin always has a value (the setting, else voto.flisk.si). */
export const sessionEnv = (c: SessionConfig): SessionEnv => ({ PUBLIC_ORIGIN: c.publicOrigin, SESSION_SECRET: c.sessionSecret, LOGIN_PUBLIC_KEY: c.loginKey, LOGIN_ORIGIN: c.loginBase });

/** The account row's provider for a person: GitHub is the only one login.flisk.si offers. */
export const GITHUB = "github";

/**
 * A person who just came back from the login. Without GitHub's creation date for the account, trust rests on Voto activity (age 0),
 * as before. A later sign-in can only move the stored date back (accounts.ts), for an account made before login sent the date.
 */
export function identityOf(person: Person, now: number): LoginIdentity {
  const created = person.createdAt ? Date.parse(person.createdAt) : Number.NaN;
  return {
    provider: GITHUB,
    provider_user_id: String(person.id),
    display_name: person.login,
    avatar_url: `https://avatars.githubusercontent.com/u/${person.id}?v=4`,
    email: null,
    provider_created_at: Number.isFinite(created) && created <= now ? created : now,
  };
}
