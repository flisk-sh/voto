// Fakes with the same interface as each outside adapter, for tests of later tasks.

import type { AiLike } from "../../src/adapters/ai/price-reader";
import type { FetchResult, GuardedFetcher } from "../../src/adapters/fetcher/guarded-fetch";
import type { LoginIdentity } from "../../src/adapters/login/session";

/** A fetcher that serves canned pages by URL and counts calls. Unknown URLs are "http_404". */
export function fakeFetcher(pages: Record<string, string | FetchResult>, meter?: { hit(): void; left(): number }): GuardedFetcher & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async fetchPublic(url: string): Promise<FetchResult> {
      if (meter && meter.left() < 1) return { ok: false, reason: "budget" };
      calls.push(url);
      meter?.hit();
      const p = pages[url];
      if (p === undefined) return { ok: false, reason: "http_404" };
      return typeof p === "string" ? { ok: true, url, status: 200, text: p, contentType: "text/html" } : p;
    },
    used: () => calls.length,
    remaining: () => Math.max(0, Math.min(40 - calls.length, meter ? meter.left() : 40)),
  };
}
export const fakeAi = (response: string): AiLike & { calls: number } => {
  const ai = { calls: 0, async run() { ai.calls++; return { response }; } };
  return ai;
};
export function fakeMail() {
  const sent: { to: string; kind: string; subject: string; body: string }[] = [];
  return { sent, async send(m: { to: string; kind: string; subject: string; body: string }) { sent.push(m); return { sent: true }; } };
}
export const fakeTurnstile = (ok = true) => async (_token: string) => ({ ok });
export const fakeIdentity = (o: Partial<LoginIdentity> = {}): LoginIdentity => ({
  provider: "github", provider_user_id: "1001", display_name: "Test User", avatar_url: null, email: "user@example.test", provider_created_at: 1_700_000_000_000, ...o,
});
