import type { ListingRow } from "../adapters/d1/types";
import { type FliskStory, fliskMentions, readFliskStories, type SourceRead, searchBluesky, searchHackerNews } from "../adapters/mentions/search";
import { addDays, ptDay, weekKey } from "../domain/launch/calendar";
import { budgetLeft, type JobCtx, once, RESERVE, UNIT_COST } from "./job-run";

export const MENTION_BATCH = 15;
export const MENTION_MAX_FAILURES = 3;
export const MENTION_BACKOFF_MS = 5 * 60_000;
export const SOURCE_CALLS = 2; // one call to each discussion site

const ptHourSlot = (ts: number) =>
  `${ptDay(ts)}T${new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "2-digit", hourCycle: "h23" }).format(ts)}`;
const hostOf = (u: string | null) => {
  try {
    return u ? new URL(u).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
};

async function search(ctx: JobCtx, l: ListingRow, stories: () => Promise<FliskStory[]>) {
  const q = hostOf(l.website_url) ?? l.name; // the website is the more exact search; the name is the fallback
  const reads: SourceRead[] = [await searchHackerNews(ctx.fetcher, q), await searchBluesky(ctx.fetcher, q)];
  const ours = l.source_repo ? fliskMentions(await stories(), l.name, l.source_repo) : [];
  const found = [...ours, ...reads.flatMap((r) => (r.kind === "ok" ? r.items : []))];
  if (found.length) await ctx.deps.repos.listings.saveMentions(l.id, found, ctx.now); // known URLs are skipped
  if (reads.some((r) => r.kind === "unavailable")) throw new Error("a discussion site was unavailable"); // retried on a later tick; 3 in a row is dead for the slot
}

/** Mentions never change score or rank, so this job reads no vote and no result. Hourly for recent launches, weekly for the rest. */
export async function mentions(ctx: JobCtx): Promise<void> {
  const today = ptDay(ctx.now);
  const from = addDays(today, -7);
  const hour = ptHourSlot(ctx.now);
  const week = weekKey(today);
  const plans: [ListingRow[], string][] = [
    [await ctx.deps.repos.listings.mentionsDue("recent", from, today, hour, Math.min(MENTION_BATCH, Math.max(1, Math.floor((budgetLeft(ctx) - RESERVE) / UNIT_COST)))), hour],
    [await ctx.deps.repos.listings.mentionsDue("other", from, today, week, Math.min(MENTION_BATCH, Math.max(1, Math.floor((budgetLeft(ctx) - RESERVE) / UNIT_COST)))), week],
  ];
  let read: Promise<FliskStory[]> | undefined; // read once a tick, and only when a listing has a repo
  const stories = () => (read ??= readFliskStories(ctx.fetcher));
  for (const [listings, slot] of plans)
    for (const l of listings) {
      if (ctx.fetcher.remaining() < SOURCE_CALLS + 1 || budgetLeft(ctx) < UNIT_COST + RESERVE) return; // mentions are the first to be dropped when the budget is tight
      await once(ctx, "mentions", `${l.id}:${slot}`, () => search(ctx, l, stories), { maxAttempts: MENTION_MAX_FAILURES, backoffMs: MENTION_BACKOFF_MS });
    }
}
