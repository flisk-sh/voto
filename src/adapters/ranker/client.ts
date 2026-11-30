// Flisk Ranker, read through the guarded fetcher (public addresses only, shared outside-call budget).
// Ranker's public endpoints (flisk-sh/ranker#80): GET /api/v1/stars?repo=<GitHub URL> -> {stars}, 404 when untracked; GET /api/v1/seed -> {items, next_cursor}.
import type { GuardedFetcher } from "../fetcher/guarded-fetch";

export type StarsRead = { kind: "ok"; stars: number } | { kind: "untracked" } | { kind: "unavailable" };
export interface SeedItem { name: string; tagline: string | null; website_url: string; logo_url: string | null; category: string | null }
export type SeedRead = { kind: "ok"; items: SeedItem[]; next_cursor: string | null } | { kind: "unavailable" };

export const starsUrl = (base: string, repoUrl: string) => `${base}/api/v1/stars?repo=${encodeURIComponent(repoUrl)}`;
export const seedUrl = (base: string, cursor: string | null, size: number) => `${base}/api/v1/seed?limit=${size}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;

export async function readStars(f: GuardedFetcher, base: string, repoUrl: string): Promise<StarsRead> {
  const res = await f.fetchPublic(starsUrl(base, repoUrl));
  if (!res.ok) return res.reason === "http_404" ? { kind: "untracked" } : { kind: "unavailable" };
  try {
    const stars = JSON.parse(res.text)?.stars;
    return Number.isInteger(stars) && stars >= 0 ? { kind: "ok", stars } : { kind: "unavailable" };
  } catch {
    return { kind: "unavailable" };
  }
}

export async function readSeedBatch(f: GuardedFetcher, base: string, cursor: string | null, size: number): Promise<SeedRead> {
  const res = await f.fetchPublic(seedUrl(base, cursor, size));
  if (!res.ok) return { kind: "unavailable" };
  try {
    const j = JSON.parse(res.text);
    if (!Array.isArray(j?.items)) return { kind: "unavailable" };
    const items: SeedItem[] = j.items
      .filter((i: any) => typeof i?.name === "string" && typeof i?.website_url === "string")
      .map((i: any) => ({ name: i.name, tagline: typeof i.tagline === "string" ? i.tagline : null, website_url: i.website_url, logo_url: typeof i.logo_url === "string" ? i.logo_url : null, category: typeof i.category === "string" ? i.category : null }));
    return { kind: "ok", items, next_cursor: typeof j.next_cursor === "string" && j.next_cursor ? j.next_cursor : null };
  } catch {
    return { kind: "unavailable" };
  }
}
