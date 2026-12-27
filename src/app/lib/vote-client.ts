import { browserCheckToken } from "./browser-check";

export type VoteOutcome = { kind: "voted" } | { kind: "signed_out" } | { kind: "locked" } | { kind: "error"; message: string };

async function code(res: Response): Promise<string> {
  try {
    return ((await res.json()) as { code?: string }).code ?? "";
  } catch {
    return "";
  }
}

/**
 * Where this visit came from: the host of `document.referrer` as it was on the first page load (the bundle is loaded once, so later
 * in-page navigations do not change it). The Referer header of the vote request itself is always Voto's own board page, so the
 * server cannot read the arrival from it (review lap 2, R6). Empty for a direct visit or a link from Voto itself.
 */
export function arrivalHost(doc: { referrer?: string } | undefined = (globalThis as { document?: { referrer?: string } }).document, own = (globalThis as { location?: { host?: string } }).location?.host): string {
  try {
    const host = new URL(doc?.referrer ?? "").host;
    return host && host !== own ? host : "";
  } catch {
    return "";
  }
}
const firstArrival = arrivalHost();

/** Refusals where trying again at once cannot help. */
const REFUSED: Record<string, string> = {
  "account.switched": "You switched to another account in another tab, so this vote was not saved. Reload this page.",
  "vote.paused": "Voting is paused for now, so this change was not saved. Please try again later.",
  "rate.limited": "You changed your votes many times in a short while. Please wait an hour and try again.",
};

/** Cast a vote from the browser (AC-03, AC-05, AC-06). */
export async function castVote(launchId: string, f: typeof fetch = fetch, arrival: string = firstArrival): Promise<VoteOutcome> {
  const token = await browserCheckToken();
  const res = await f(`/api/v1/launches/${launchId}/vote`, {
    method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json", "x-voto-page-ms": String(Math.round(typeof performance === "undefined" ? 0 : performance.now())), ...(arrival ? { "x-voto-arrival": arrival } : {}) },
    body: JSON.stringify({ turnstile_token: token }),
  });
  if (res.ok) return { kind: "voted" };
  const c = await code(res);
  if (res.status === 401) return { kind: "signed_out" };
  if (c === "vote.locked") return { kind: "locked" };
  if (c === "vote.already_voted") return { kind: "voted" };
  if (REFUSED[c]) return { kind: "error", message: REFUSED[c] };
  return { kind: "error", message: c === "account.banned" ? "This account cannot vote. See your notices." : "The vote could not be saved. Please try again." };
}

export async function takeBackVote(launchId: string, f: typeof fetch = fetch): Promise<VoteOutcome> {
  const res = await f(`/api/v1/launches/${launchId}/vote`, { method: "DELETE", credentials: "same-origin" });
  if (res.ok || res.status === 204) return { kind: "voted" };
  const c = await code(res);
  if (res.status === 401) return { kind: "signed_out" };
  if (c === "vote.locked") return { kind: "locked" };
  if (REFUSED[c]) return { kind: "error", message: REFUSED[c] };
  return { kind: "error", message: "The vote could not be taken back. Please try again." };
}
