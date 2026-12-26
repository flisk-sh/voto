// Rendered snapshots in the Cache API (ADR-0008). Key = kind + day-or-listing + seal state.
export interface CacheLike {
  match(req: Request): Promise<Response | undefined>;
  put(req: Request, res: Response): Promise<void>;
  delete(req: Request): Promise<boolean>;
}
export type SnapshotKind = "board" | "results" | "listing" | "badge" | "page" | "ad";
export type SealState = "sealed" | "revealed";

/**
 * The Cache API is per data center: a delete reaches one location only (Cloudflare docs). So a snapshot that must change is
 * not deleted, it is re-keyed: callers pass a `version` read from D1 (the day's or listing's updated_at), a changed version is a
 * different key, and a short max-age bounds anything that was not re-keyed.
 */
const key = (kind: SnapshotKind, id: string, state: SealState, version?: string | number) =>
  new Request(`https://snapshots.voto.internal/${kind}/${id}/${state}${version === undefined ? "" : `/v${version}`}`);
export const LIVE_TTL_SECONDS = 60;

export class Snapshots {
  constructor(private cache: CacheLike) {}
  async get(kind: SnapshotKind, id: string, state: SealState, version?: string | number): Promise<string | null> {
    const res = await this.cache.match(key(kind, id, state, version));
    return res ? await res.text() : null;
  }
  async put(kind: SnapshotKind, id: string, state: SealState, html: string, version?: string | number, ttlSeconds = 3600): Promise<void> {
    await this.cache.put(key(kind, id, state, version), new Response(html, { headers: { "cache-control": `public, max-age=${ttlSeconds}` } }));
  }
  /** A listing's badge snapshot only (the one key a listing ever has): the cheap drop for jobs that run under the subrequest quota. */
  async dropBadge(listingId: string) { await this.cache.delete(key("badge", listingId, "revealed")); }
  /**
   * A listing changed: its badge, the only snapshot written without a version, is dropped here (both seal states). Pages and boards are
   * keyed by the day's or listing's version, so a change makes a new key and nothing else needs a delete (review lap 2, R32).
   */
  async dropListing(listingId: string) {
    await this.cache.delete(key("badge", listingId, "sealed"));
    await this.cache.delete(key("badge", listingId, "revealed"));
  }
}
