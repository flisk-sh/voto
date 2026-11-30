import { readSeedBatch } from "../adapters/ranker/client";
import { productKey } from "../domain/launch/product-key";
import { ownerAlert } from "./alerts";
import { budgetLeft, type JobCtx, once, RESERVE } from "./job-run";

export const SEED_BATCH_SIZE = 20;
export const SEED_MAX_FAILURES = 3;
const clip = (s: string, n: number) => s.trim().slice(0, n);

/** Subrequests one seed tick spends however many items it reads: the job rows, the Ranker read, one read of known keys, one write. */
export const SEED_COST = 8;

/**
 * One batch per tick of Ranker's website-only products, saved as unclaimed listings; known products are skipped (ADR-0013, AC-30).
 * The batch costs a fixed handful of subrequests whatever its size (one read of the known keys, one write of the new listings),
 * and the job waits for a tick with the quota to spare (review lap 2, R4).
 */
export async function seed(ctx: JobCtx): Promise<void> {
  const { deps } = ctx;
  if (budgetLeft(ctx) < SEED_COST + RESERVE) return; // later ticks carry on from the saved cursor
  const row = await deps.repos.jobs.get("seed", "seed");
  if (row && (row.state === "done" || row.state === "dead")) return;
  await once(ctx, "seed", "seed", async () => {
    const cursor = (await deps.repos.jobs.get("seed", "seed"))?.cursor ?? null;
    const read = await readSeedBatch(ctx.fetcher, deps.config.rankerBase, cursor, SEED_BATCH_SIZE);
    if (read.kind !== "ok") throw new Error("Ranker seed read failed");
    const items = read.items.flatMap((item) => { if (!clip(item.name, 60)) return []; // an empty name would fail the whole batch: skip that item only
      const key = productKey(item.website_url, null); return key ? [{ item, key }] : []; });
    const known = await deps.repos.listings.existingKeys(items.map((i) => i.key));
    const fresh: typeof items = [];
    for (const i of items) {
      if (known.has(i.key)) continue; // already a listing, or twice in this batch: saved once
      known.add(i.key);
      fresh.push(i);
    }
    await deps.repos.listings.createMany(fresh.map(({ item, key }) => {
      const name = clip(item.name, 60);
      return {
        id: deps.newId(), product_key: key, maker_id: null, origin: "seed" as const, name, tagline: clip(item.tagline ?? name, 70) || name, website_url: item.website_url,
        app_store_url: null, logo_url: item.logo_url, category: clip(item.category ?? "other", 40) || "other", kind: "software", platforms: ["web"],
        pricing_model: "quote", free_trial_days: null, offer_text: null, offer_ends_on: null, pricing_url: null, refunds: null, source_repo: null,
      };
    }), ctx.now);
    if (read.next_cursor) {
      await deps.repos.jobs.batchDone("seed", "seed", read.next_cursor, ctx.now); // more to read next tick; the run stays open
      return "more";
    }
  }, { maxAttempts: SEED_MAX_FAILURES, onDead: (e) => ownerAlert(ctx, "seed-dead", "Voto: seeding stopped", `Seeding from Ranker failed ${SEED_MAX_FAILURES} times in a row: ${e}. Nothing else waits on it.`).then(() => {}) });
}
