// Public posts that mention a product, from Hacker News and Bluesky, read through the guarded fetcher (ADR-0014).
// The endpoint shapes are those the two services document publicly; they are kept in this one module.
import type { GuardedFetcher } from "../fetcher/guarded-fetch";

export interface FoundMention { source: "hacker_news" | "bluesky" | "flisk"; author: string | null; title: string | null; url: string; posted_at: number }
export type SourceRead = { kind: "ok"; items: FoundMention[] } | { kind: "unavailable" };

export const hnUrl = (q: string) => `https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=10&query=${encodeURIComponent(q)}`;
// api.bsky.app, not public.api.bsky.app: the public host answers 403 to every search (145 of 145 calls on 2026-12-26). flisk-sh/ranker uses this host too.
export const bskyUrl = (q: string) => `https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?limit=10&sort=latest&q=${encodeURIComponent(q)}`;
const clip = (s: unknown, n: number) => (typeof s === "string" && s.trim() ? s.trim().slice(0, n) : null);

export async function searchHackerNews(f: GuardedFetcher, q: string): Promise<SourceRead> {
  const res = await f.fetchPublic(hnUrl(q));
  if (!res.ok) return { kind: "unavailable" };
  try {
    const hits = JSON.parse(res.text)?.hits;
    if (!Array.isArray(hits)) return { kind: "unavailable" };
    return {
      kind: "ok",
      items: hits.filter((h: any) => h?.objectID && Number.isFinite(h?.created_at_i)).map((h: any) => ({
        source: "hacker_news" as const, author: clip(h.author, 80), title: clip(h.title, 200), url: `https://news.ycombinator.com/item?id=${encodeURIComponent(h.objectID)}`, posted_at: h.created_at_i * 1000,
      })),
    };
  } catch {
    return { kind: "unavailable" };
  }
}

export async function searchBluesky(f: GuardedFetcher, q: string): Promise<SourceRead> {
  const res = await f.fetchPublic(bskyUrl(q));
  if (!res.ok) return { kind: "unavailable" };
  try {
    const posts = JSON.parse(res.text)?.posts;
    if (!Array.isArray(posts)) return { kind: "unavailable" };
    const items: FoundMention[] = [];
    for (const p of posts) {
      const rkey = typeof p?.uri === "string" ? p.uri.split("/").pop() : null;
      const handle = clip(p?.author?.handle, 80);
      const at = Date.parse(p?.record?.createdAt ?? p?.indexedAt ?? "");
      if (!rkey || !handle || Number.isNaN(at)) continue;
      items.push({ source: "bluesky", author: handle, title: clip(p?.record?.text, 140), url: `https://bsky.app/profile/${handle}/post/${rkey}`, posted_at: at });
    }
    return { kind: "ok", items };
  } catch {
    return { kind: "unavailable" };
  }
}

/** Pages of the Flisk blog and the repos each one lists (ADR-0023). One small file of ours, not a search. */
export const FLISK_STORIES = "https://flisk.si/blog/stories.json";
export interface FliskStory { url: string; title: string; date: string; repos: string[] }

export async function readFliskStories(f: GuardedFetcher): Promise<FliskStory[]> {
  const res = await f.fetchPublic(FLISK_STORIES);
  if (!res.ok) return [];
  try {
    const items = JSON.parse(res.text)?.items;
    if (!Array.isArray(items)) return [];
    return items.filter((s: any) => typeof s?.url === "string" && s.url.startsWith("https://flisk.si/blog/") && typeof s.title === "string" && !Number.isNaN(Date.parse(s.date)) && Array.isArray(s.repos));
  } catch {
    return [];
  }
}

/** The newest three pages that list this product's repo. The title names the product, as the listing page asks of a mention. */
export function fliskMentions(stories: FliskStory[], name: string, sourceRepo: string | null): FoundMention[] {
  const repo = sourceRepo?.toLowerCase().replace(/^https:\/\/(www\.)?github\.com\//, "").replace(/(\.git)?\/*$/, "");
  if (!repo) return [];
  return stories
    .filter((s) => s.repos.some((r) => typeof r === "string" && r.toLowerCase() === repo))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 3)
    .map((s) => ({ source: "flisk" as const, author: "Flisk blog", title: clip(`${name} on the Flisk blog: ${s.title}`, 200), url: s.url, posted_at: Date.parse(s.date) }));
}
