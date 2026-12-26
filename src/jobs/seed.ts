import type { ListingIn } from "../adapters/d1/listings";
import { readSeedBatch, type SeedItem } from "../adapters/ranker/client";
import { CATALOG, CATALOG_KEY, type CatalogItem } from "../data/catalog";
import { productKey } from "../domain/launch/product-key";
import { ownerAlert } from "./alerts";
import { budgetLeft, type JobCtx, once, RESERVE } from "./job-run";

export const SEED_BATCH_SIZE = 20;
export const SEED_MAX_FAILURES = 3;
const clip = (s: string, n: number) => s.trim().slice(0, n);

/** Subrequests one seed tick spends however many items it reads: the job rows, the Ranker read, one read of known keys, one write, one write of logos. */
export const SEED_COST = 9;

/** Saves the products nobody listed yet as unclaimed listings. A price that nobody checked is stored as "quote" and shown as not checked. */
async function saveUnclaimed({ deps, now }: JobCtx, found: (SeedItem & Partial<Pick<CatalogItem, "pricing_model" | "platforms">>)[]): Promise<void> {
  const items = found.flatMap((item) => {
    if (!clip(item.name, 60)) return []; // an empty name would fail the whole batch: skip that item only
    const key = productKey(item.website_url, null);
    return key ? [{ item, key }] : [];
  });
  const known = await deps.repos.listings.existingKeys(items.map((i) => i.key));
  const fresh: ListingIn[] = [];
  for (const { item, key } of items) {
    if (known.has(key)) continue; // already a listing, or twice in this batch: saved once
    known.add(key);
    const name = clip(item.name, 60);
    fresh.push({
      id: deps.newId(), product_key: key, maker_id: null, origin: "seed", name, tagline: clip(item.tagline ?? name, 70) || name, website_url: item.website_url,
      app_store_url: null, logo_url: item.logo_url, category: clip(item.category ?? "other", 40) || "other", kind: "software", platforms: item.platforms ?? ["web"],
      pricing_model: item.pricing_model ?? "quote", free_trial_days: null, offer_text: null, offer_ends_on: null, pricing_url: null, refunds: null, source_repo: null,
    });
  }
  await deps.repos.listings.createMany(fresh, now);
}

/** One batch per tick of the products Voto lists itself (ADR-0016). No outside call. */
async function seedCatalog(ctx: JobCtx): Promise<void> {
  if (budgetLeft(ctx) < SEED_COST + RESERVE) return;
  const { jobs } = ctx.deps.repos;
  const row = await jobs.get("seed", CATALOG_KEY);
  if (row && (row.state === "done" || row.state === "dead")) return;
  await once(ctx, "seed", CATALOG_KEY, async () => {
    const start = Number(row?.cursor ?? 0);
    const batch = CATALOG.slice(start, start + SEED_BATCH_SIZE);
    await saveUnclaimed(ctx, batch);
    await ctx.deps.repos.listings.setUnclaimedLogos(batch.flatMap((c) => { const key = productKey(c.website_url, null); return key && c.logo_url ? [{ key, logo_url: c.logo_url }] : []; }), ctx.now);
    const next = start + SEED_BATCH_SIZE;
    if (next < CATALOG.length) {
      await jobs.batchDone("seed", CATALOG_KEY, String(next), ctx.now);
      return "more";
    }
  }, { maxAttempts: SEED_MAX_FAILURES, onDead: (e) => ownerAlert(ctx, "seed-catalog-dead", "Voto: listing products stopped", `Saving Voto's own product list failed ${SEED_MAX_FAILURES} times in a row: ${e}. Nothing else waits on it.`).then(() => {}) });
}

export async function seed(ctx: JobCtx): Promise<void> {
  await seedRanker(ctx);
  await seedCatalog(ctx);
}

/**
 * One batch per tick of Ranker's website-only products, saved as unclaimed listings; known products are skipped (ADR-0013, AC-30).
 * The batch costs a fixed handful of subrequests whatever its size (one read of the known keys, one write of the new listings),
 * and the job waits for a tick with the quota to spare (review lap 2, R4).
 */
async function seedRanker(ctx: JobCtx): Promise<void> {
  const { deps } = ctx;
  if (budgetLeft(ctx) < SEED_COST + RESERVE) return; // later ticks carry on from the saved cursor
  const row = await deps.repos.jobs.get("seed", "seed");
  if (row && (row.state === "done" || row.state === "dead")) return;
  await once(ctx, "seed", "seed", async () => {
    const cursor = (await deps.repos.jobs.get("seed", "seed"))?.cursor ?? null;
    const read = await readSeedBatch(ctx.fetcher, deps.config.rankerBase, cursor, SEED_BATCH_SIZE);
    if (read.kind !== "ok") throw new Error("Ranker seed read failed");
    await saveUnclaimed(ctx, read.items);
    if (read.next_cursor) {
      await deps.repos.jobs.batchDone("seed", "seed", read.next_cursor, ctx.now); // more to read next tick; the run stays open
      return "more";
    }
  }, { maxAttempts: SEED_MAX_FAILURES, onDead: (e) => ownerAlert(ctx, "seed-dead", "Voto: seeding stopped", `Seeding from Ranker failed ${SEED_MAX_FAILURES} times in a row: ${e}. Nothing else waits on it.`).then(() => {}) });
}
