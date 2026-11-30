import type { FetchFn } from "../fetcher/guarded-fetch";
// Server-side Turnstile check. Failure or unreachable is a signal (ok:false), never an error to the Voter (ADR-0006).
export const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyTurnstile(token: string, secret: string, deps: { fetch?: FetchFn } = {}): Promise<{ ok: boolean }> {
  if (!token) return { ok: false };
  try {
    const res = await (deps.fetch ?? fetch)(SITEVERIFY, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ secret, response: token }).toString() });
    if (!res.ok) return { ok: false };
    const j = (await res.json()) as { success?: boolean };
    return { ok: j.success === true };
  } catch {
    return { ok: false };
  }
}
