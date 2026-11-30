import { Outcome } from "../domain/errors";
import { iso, isUuid, ok, startAfter } from "./http";
import { listingBody } from "./serialize";
import type { Handler } from "./types";

export const handlers: Record<string, Handler> = {
  getListing: async (ctx) => {
    const listing = isUuid(ctx.params.listing_id) ? await ctx.deps.repos.listings.get(ctx.params.listing_id) : null;
    if (!listing) throw new Outcome("resource.not_found");
    return ok(await listingBody(ctx.deps, listing));
  },

  // AC-29: newest first; no effect on score or rank.
  listMentions: async (ctx) => {
    const listing = isUuid(ctx.params.listing_id) ? await ctx.deps.repos.listings.get(ctx.params.listing_id) : null;
    if (!listing) throw new Outcome("resource.not_found");
    const q = ctx.url.searchParams;
    const limit = Math.min(100, Math.max(1, Number(q.get("limit") ?? 20) || 20));
    const all = await ctx.deps.repos.listings.listMentions(listing.id, 100);
    const after = q.get("after");
    const start = startAfter(all, after, (m) => m.id);
    const slice = all.slice(start, start + limit);
    return ok({
      items: slice.map((m) => ({ id: m.id, source: m.source, author: m.author, title: m.title, url: m.url, posted_at: iso(m.posted_at)! })),
      has_next: start + limit < all.length, has_prev: start > 0, next_cursor: start + limit < all.length ? slice.at(-1)!.id : null,
    });
  },
};
