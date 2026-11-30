// Flisk Login token check and the Voto session cookie (ADR-0007).
// The contract is login.flisk.si's own src/token.js (read 2026-11-30, ASK 3 closed): "<payload>.<signature>", both base64url, signed
// with Ed25519 so Voto holds only the PUBLIC key; payload { login, id (GitHub's number), aud (the site's origin), iat, exp }, 60 s life.
// GitHub is the only provider. The token has no name, picture, email or account creation date.
import { Outcome } from "../../domain/errors";

export interface LoginIdentity {
  provider: "github" | "google";
  provider_user_id: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  provider_created_at: number;
}
/** The __Host- prefix makes the browser keep the cookie to this exact host: Secure, Path=/, no Domain. A sibling *.flisk.si page cannot set or replace it. */
export const SESSION_COOKIE = "__Host-voto_session";
export const SESSION_TTL_MS = 30 * 86_400_000;

const enc = new TextEncoder();
const b64url = (b: ArrayBuffer | Uint8Array) => Buffer.from(b as ArrayBuffer).toString("base64url");
async function sign(key: string, data: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const unb64url = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));

/** The GitHub identity in a genuine, unexpired token made for `audience` (this site's origin); auth.invalid_token otherwise. */
export async function verifyLoginToken(token: string, publicKey: string, audience: string, now: number): Promise<LoginIdentity> {
  const fail = () => new Outcome("auth.invalid_token");
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1] || !publicKey) throw fail();
  let c: any;
  try {
    const key = await crypto.subtle.importKey("raw", unb64url(publicKey), "Ed25519", false, ["verify"]);
    if (!(await crypto.subtle.verify("Ed25519", key, unb64url(parts[1]), enc.encode(parts[0])))) throw fail();
    c = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch {
    throw fail();
  }
  if (c?.aud !== audience || typeof c.exp !== "number" || c.exp * 1000 <= now) throw fail();
  if (typeof c.login !== "string" || !/^[A-Za-z0-9-]{1,39}$/.test(c.login) || !Number.isSafeInteger(c.id) || c.id <= 0) throw fail();
  const created = typeof c.created_at === "string" ? Date.parse(c.created_at) : Number.NaN;
  return {
    provider: "github",
    provider_user_id: String(c.id),
    display_name: c.login,
    avatar_url: `https://avatars.githubusercontent.com/u/${c.id}?v=4`,
    email: null,
    // Without the GitHub account's creation date, trust rests on Voto activity (age 0), as before. A created_at claim is used if login adds one.
    provider_created_at: Number.isFinite(created) && created <= now ? created : now,
  };
}

/** Returns the Set-Cookie header value for a new session. */
export async function issueSession(accountId: string, secret: string, now: number): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify({ sub: accountId, exp: now + SESSION_TTL_MS })));
  const value = `${payload}.${await sign(secret, payload)}`;
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}`;
}
export const clearSessionCookie = () => `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

/** The account id in a valid, unexpired session value, else null. */
export async function verifySession(value: string, secret: string, now: number): Promise<string | null> {
  const [payload, sig] = value.split(".");
  if (!payload || !sig || !safeEqual(await sign(secret, payload), sig)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof p.sub === "string" && typeof p.exp === "number" && p.exp > now ? p.sub : null;
  } catch {
    return null;
  }
}
