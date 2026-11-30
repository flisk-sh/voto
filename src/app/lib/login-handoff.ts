// The one place that knows how the shared Flisk login hands a person back to Voto (ADR-0007). The shape is login.flisk.si's own
// (its src/index.js, read 2026-11-30, ASK 3 closed): a button goes to `/start?return=<absolute https URL on *.flisk.si>`, and after GitHub
// the login sends a 302 back to that exact address with `flisk_token=<token>` added to the query. The token lives 60 seconds. The page
// reads it, takes it out of the address bar first, and trades it for the session cookie with a POST.
//
// Opening a link alone never signs anybody in (review lap 2, R11, login CSRF): a provider button first stores a random `state` in a
// `__Host-` cookie and sends the same value inside `return_to`; the page trades the token only when the address carries a `state`
// equal to that cookie. A link an attacker made (`/sign-in?flisk_token=<their token>`) has no matching state, so the visitor is not
// signed in as the attacker. This needs nothing from login.flisk.si beyond handing `return_to` back unchanged.

export const LOGIN_TOKEN_PARAM = "flisk_token";

/** The token the login sent back, from the fragment first, then the query. */
export function readLoginToken(loc: { search: string; hash: string }): string | null {
  const fromHash = new URLSearchParams(loc.hash.replace(/^#/, "")).get(LOGIN_TOKEN_PARAM);
  const fromQuery = new URLSearchParams(loc.search).get(LOGIN_TOKEN_PARAM);
  const token = fromHash || fromQuery;
  return token && token.length <= 4096 ? token : null;
}

/** The same address without the token and without a fragment, to put in the address bar before anything else happens. */
export function withoutLoginToken(url: URL): string {
  const u = new URL(url.href);
  u.searchParams.delete(LOGIN_TOKEN_PARAM);
  u.searchParams.delete(LOGIN_STATE_PARAM);
  u.hash = "";
  return `${u.pathname}${u.search}`;
}

/** Where a sign-in button goes: login.flisk.si's `/start?return=` (GitHub only there). The only place that builds it (review lap 2, R30). */
export const providerHref = (d: { loginBase: string; returnTo: string }, _provider: "github" | "google") => `${d.loginBase}/start?return=${encodeURIComponent(d.returnTo)}`;

/** The address the login sends the person back to (what the sign-in buttons carry as `return`), with the one-time `state` once there is one. */
export const returnAddress = (origin: string, next: string, state?: string) => `${origin}/sign-in?next=${encodeURIComponent(next)}${state ? `&state=${encodeURIComponent(state)}` : ""}`;

export const LOGIN_STATE_COOKIE = "__Host-voto-login";
export const LOGIN_STATE_PARAM = "state";
const LOGIN_STATE_MAX_AGE_S = 600;

/** A provider button was pressed: remember a fresh random state in a `__Host-` cookie (Secure, path /, no domain) and return it. */
export function startLogin(doc: { cookie: string }, random: () => string = () => crypto.randomUUID()): string {
  const state = random();
  doc.cookie = `${LOGIN_STATE_COOKIE}=${state}; Path=/; Secure; SameSite=Lax; Max-Age=${LOGIN_STATE_MAX_AGE_S}`;
  return state;
}

/** True when the address carries a `state` equal to the cookie set when the person pressed a provider button. */
export function loginStateMatches(search: string, cookies: string): boolean {
  const fromUrl = new URLSearchParams(search).get(LOGIN_STATE_PARAM);
  const fromCookie = cookies.split(";").map((c) => c.trim()).find((c) => c.startsWith(`${LOGIN_STATE_COOKIE}=`))?.slice(LOGIN_STATE_COOKIE.length + 1);
  return !!fromUrl && !!fromCookie && fromUrl === fromCookie;
}

/** The cookie is used once. */
export function clearLoginState(doc: { cookie: string }) {
  doc.cookie = `${LOGIN_STATE_COOKIE}=; Path=/; Secure; SameSite=Lax; Max-Age=0`;
}

export type Exchange = { kind: "ok" } | { kind: "banned" } | { kind: "failed" };

/** Trades the token for the session cookie. A banned account still gets a limited session so it can read its notice and appeal. */
export async function exchangeLoginToken(token: string, f: typeof fetch = fetch): Promise<Exchange> {
  try {
    const res = await f("/api/v1/session", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ login_token: token }) });
    if (res.ok) return { kind: "ok" };
    if (res.status === 403 && ((await res.json().catch(() => ({}))) as { code?: string }).code === "account.banned") return { kind: "banned" };
    return { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}
