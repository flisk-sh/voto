import type { ListingIn } from "../adapters/d1/listings";
import { Outcome } from "../domain/errors";
import { ptDay } from "../domain/launch/calendar";
import { appStoreKey, productKey } from "../domain/launch/product-key";
import { canMoveDay, isLocked, validLaunchDay } from "../domain/launch/rules";
import { shownTagline, storedTagline } from "../domain/listing/tagline";
import { type ListingInput, validateListing } from "../domain/listing/validate";
import { requireAccount } from "./auth";
import { iso, isUuid, ok, readJson, startAfter } from "./http";
import { launchBody, listingBody } from "./serialize";
import { spamReason } from "./spam-check";
import type { Ctx, Handler } from "./types";

export const MAX_SUBMISSIONS_PER_DAY = 3;
/** Fields a Maker may still change while the launch is live (AC-23). */
const FACT_FIELDS = new Set(["pricing_model", "plans", "free_trial_days", "offer", "pricing_url", "refunds", "source_repo"]);
const ALL_FIELDS = new Set(["name", "tagline", "website_url", "app_store_url", "logo_url", "picture_url", "description", "category", "kind", "platforms", ...FACT_FIELDS]);

const fail = (fields: Record<string, string>) => new Outcome("validation.failed", { fields });

function toRow(id: string, makerId: string, f: ListingInput, key: string): ListingIn {
  return {
    id, product_key: key, app_store_key: appStoreKey(f.app_store_url), maker_id: makerId, origin: "maker", name: f.name.trim(), tagline: storedTagline(f.name, f.tagline), website_url: f.website_url ?? null, app_store_url: f.app_store_url ?? null,
    logo_url: f.logo_url ?? null, picture_url: f.picture_url || null, description: f.description?.trim() || null, category: f.category, kind: f.kind, platforms: f.platforms, pricing_model: f.pricing_model, plans: f.plans ?? [],
    free_trial_days: f.free_trial_days ?? null, offer_text: f.offer?.text ?? null, offer_ends_on: f.offer?.ends_on ?? null, pricing_url: f.pricing_url ?? null,
    refunds: f.refunds ?? null, source_repo: f.source_repo ?? null,
  };
}

/** From a place that is blocked for all of Flisk: refused, and the answer gives no reason. */
async function refuseBlocked(ctx: Ctx, f: ListingInput) {
  if (await ctx.deps.blocked([f.website_url, f.app_store_url, f.source_repo, f.pricing_url])) throw fail({ website_url: "This product cannot be listed on Voto." });
}

async function ownedListing(ctx: Ctx, accountId: string) {
  const listing = isUuid(ctx.params.listing_id) ? await ctx.deps.repos.listings.get(ctx.params.listing_id) : null;
  if (!listing) throw new Outcome("resource.not_found");
  if (listing.maker_id === null) throw new Outcome("listing.unclaimed"); // AC-30
  if (listing.maker_id !== accountId) throw new Outcome("listing.not_owner");
  return listing;
}
async function ownedLaunch(ctx: Ctx, accountId: string) {
  const launch = isUuid(ctx.params.launch_id) ? await ctx.deps.repos.launches.get(ctx.params.launch_id) : null;
  if (!launch) throw new Outcome("resource.not_found");
  if (launch.maker_id !== accountId) throw new Outcome("launch.not_owner");
  return launch;
}

/** The answer for a product that another listing holds. It says what the form may offer next: only its Maker, and only after results, can ask for a relaunch. */
async function alreadyListed(ctx: Ctx, other: { id: string; maker_id: string | null }, accountId: string): Promise<Outcome> {
  if (other.maker_id === null) return new Outcome("listing.unclaimed", { listing_id: other.id }, 409);
  const mine = other.maker_id === accountId;
  const launches = mine ? (await ctx.deps.repos.launches.getByListing(other.id)).filter((l) => l.state !== "pulled" && l.state !== "rejected") : [];
  return new Outcome("product.already_launched", { listing_id: other.id, mine, relaunch: launches[0]?.state === "revealed" }, 409);
}

export const handlers: Record<string, Handler> = {
  submitListing: async (ctx) => {
    const account = await requireAccount(ctx);
    const body = await readJson<{ listing?: ListingInput; day?: string }>(ctx);
    const f = body.listing;
    if (!f || typeof f !== "object") throw fail({ listing: "Send the listing facts." });
    const now = ctx.deps.now();
    const problems: Record<string, string> = validateListing(f, ptDay(now)); // checks every type itself, never throws
    const day = body.day ?? "";
    if (!validLaunchDay(ptDay(now), day)) problems.day = "Pick a launch day from 2 to 60 days ahead.";
    const key = productKey(f.website_url, f.app_store_url);
    if (Object.keys(problems).length) throw fail(problems);
    if (!key) throw fail({ website_url: "Give a website or an app store page." });

    await refuseBlocked(ctx, f);
    const known = await ctx.deps.repos.listings.getByAnyKey(key, appStoreKey(f.app_store_url)); // AC-09, AC-30: the website host or the app store page
    // A claimed listing that never had a launch (Voto listed it itself) gets its first one here. A pulled or rejected launch counts as one, so this is no way around a Moderator.
    const first = known?.maker_id === account.id && !(await ctx.deps.repos.launches.getByListing(known.id)).length ? known : null;
    if (known && !first) throw await alreadyListed(ctx, known, account.id);
    if ((await ctx.deps.repos.launches.countByMakerAndDay(account.id, day)) >= MAX_SUBMISSIONS_PER_DAY)
      throw fail({ day: `You can submit at most ${MAX_SUBMISSIONS_PER_DAY} products for one launch day.` });

    const reason = await spamReason(f, ctx.deps);
    const launchId = ctx.deps.newId();
    const listingId = first?.id ?? ctx.deps.newId();
    const row = toRow(listingId, account.id, f, key);
    if (first) {
      const other = await ctx.deps.repos.listings.getByAnyKey(key, row.app_store_key ?? null, first.id);
      if (other) throw await alreadyListed(ctx, other, account.id);
      await ctx.deps.repos.listings.update(first.id, row, row.plans ?? [], now);
      await ctx.deps.snapshots.dropListing(first.id);
    }
    await ctx.deps.repos.launches.submit(row, { id: launchId, day, state: reason ? "flagged" : "scheduled", spam_reason: reason }, reason ? ctx.deps.newId() : null, now, !!first);
    const listing = (await ctx.deps.repos.listings.get(listingId))!;
    const launch = (await ctx.deps.repos.launches.get(launchId))!;
    return ok({ listing: await listingBody(ctx.deps, listing, launch), launch: launchBody(launch) }, 201);
  },

  updateListing: async (ctx) => {
    const account = await requireAccount(ctx);
    const listing = await ownedListing(ctx, account.id);
    const patch = await readJson<Record<string, any>>(ctx);
    const keys = Object.keys(patch);
    if (!keys.length) throw fail({ body: "Send at least one field to change." });
    const unknown = keys.filter((k) => !ALL_FIELDS.has(k));
    if (unknown.length) throw fail(Object.fromEntries(unknown.map((k) => [k, "This field cannot be changed here."])));
    const launch = (await ctx.deps.repos.launches.getByListing(listing.id)).find((l) => l.state !== "rejected" && l.state !== "pulled");
    if (launch && isLocked({ state: launch.state as any }) && keys.some((k) => !FACT_FIELDS.has(k))) throw new Outcome("listing.locked"); // AC-23

    const merged: ListingInput = {
      name: listing.name, tagline: shownTagline(listing), website_url: listing.website_url, app_store_url: listing.app_store_url, logo_url: listing.logo_url, picture_url: listing.picture_url, description: listing.description, category: listing.category,
      kind: listing.kind, platforms: listing.platforms, pricing_model: listing.pricing_model as any, plans: listing.plans, free_trial_days: listing.free_trial_days,
      offer: listing.offer_text && listing.offer_ends_on ? { text: listing.offer_text, ends_on: listing.offer_ends_on } : null, pricing_url: listing.pricing_url,
      refunds: listing.refunds, source_repo: listing.source_repo, ...patch,
    };
    const now = ctx.deps.now();
    const problems = validateListing(merged, "offer" in patch ? ptDay(now) : undefined); // an offer that ended since it was saved blocks no other change
    if (Object.keys(problems).length) throw fail(problems);
    await refuseBlocked(ctx, merged);
    // Changing the website or the app store page changes what the product is: recompute its identity (AC-09).
    const newKey = productKey(merged.website_url, merged.app_store_url);
    const newStoreKey = appStoreKey(merged.app_store_url);
    if (!newKey) throw fail({ website_url: "Give a website or an app store page." });
    if (newKey !== listing.product_key || newStoreKey !== listing.app_store_key) {
      const other = await ctx.deps.repos.listings.getByAnyKey(newKey, newStoreKey, listing.id);
      if (other) throw new Outcome(other.maker_id === null ? "listing.unclaimed" : "product.already_launched", { listing_id: other.id }, 409);
    }
    // The spam check ran on the address that was submitted: a new one must pass it too, or an edit would be the way around a Moderator (AC-11).
    if (newKey !== listing.product_key && (await spamReason(merged, ctx.deps))) throw fail({ website_url: "Use your product's own website, not a shortened link or a site that a Moderator refused." });
    const { plans, offer, ...rest } = patch;
    const fields: Record<string, unknown> = { ...rest, product_key: newKey, app_store_key: newStoreKey };
    // cleared fields are stored as empty, as a submit stores them
    if ("description" in patch) fields.description = merged.description?.trim() || null;
    if ("picture_url" in patch) fields.picture_url = merged.picture_url || null;
    if ("name" in patch || "tagline" in patch) fields.tagline = storedTagline(merged.name, merged.tagline);
    if ("offer" in patch) {
      fields.offer_text = offer?.text ?? null;
      fields.offer_ends_on = offer?.ends_on ?? null;
    }
    await ctx.deps.repos.listings.update(listing.id, fields as any, "plans" in patch ? plans : undefined, now);
    await ctx.deps.snapshots.dropListing(listing.id);
    if (launch) await ctx.deps.repos.launches.touchDay(launch.day, now); // the board shows listing facts: a new day version re-keys its snapshots
    return ok(await listingBody(ctx.deps, (await ctx.deps.repos.listings.get(listing.id))!));
  },

  moveLaunchDay: async (ctx) => {
    const account = await requireAccount(ctx);
    const launch = await ownedLaunch(ctx, account.id);
    const { day } = await readJson<{ day?: string }>(ctx);
    const now = ctx.deps.now();
    if (typeof day !== "string" || !validLaunchDay(ptDay(now), day)) throw fail({ day: "Pick a launch day from 2 to 60 days ahead." });
    if (!canMoveDay(now, { day: launch.day, state: launch.state as any }, (await ctx.deps.repos.launches.getDay(launch.day))?.state)) throw new Outcome("launch.day_move_closed");
    if ((await ctx.deps.repos.launches.countByMakerAndDay(account.id, day)) >= MAX_SUBMISSIONS_PER_DAY) throw fail({ day: `You can launch at most ${MAX_SUBMISSIONS_PER_DAY} products on one day.` });
    await ctx.deps.repos.launches.moveDay(launch.id, day, now);
    return ok(launchBody((await ctx.deps.repos.launches.get(launch.id))!));
  },

  requestReview: async (ctx) => {
    const account = await requireAccount(ctx);
    const launch = await ownedLaunch(ctx, account.id);
    if (launch.state !== "rejected") throw new Outcome("launch.invalid_state");
    const now = ctx.deps.now();
    await ctx.deps.repos.launches.setState(launch.id, "flagged", now, { reject_reason: null });
    await ctx.deps.repos.moderation.createCase({ id: ctx.deps.newId(), kind: "flagged_submission", listing_id: launch.listing_id, launch_id: launch.id, opened_by: account.id, note: "Sent for review again after a fix." }, now);
    return ok(launchBody((await ctx.deps.repos.launches.get(launch.id))!), 201);
  },

  requestRelaunch: async (ctx) => {
    const account = await requireAccount(ctx);
    const listing = await ownedListing(ctx, account.id);
    const { note } = await readJson<{ note?: unknown }>(ctx);
    if (typeof note !== "string" || note.trim() === "" || note.length > 1000) throw fail({ note: "Describe the material change in 1 to 1000 characters." });
    const now = ctx.deps.now();
    // One product never has two launches at once (AC-09): the last launch must have been revealed, and one request waits at a time.
    const launches = (await ctx.deps.repos.launches.getByListing(listing.id)).filter((l) => l.state !== "pulled" && l.state !== "rejected");
    if (!launches.length || launches[0]!.state !== "revealed") throw new Outcome("relaunch.not_ready");
    if ((await ctx.deps.repos.moderation.casesFor({ listing_id: listing.id })).some((c) => c.kind === "relaunch_request" && c.state === "open")) throw new Outcome("relaunch.already_requested");
    const id = ctx.deps.newId();
    await ctx.deps.repos.moderation.createCase({ id, kind: "relaunch_request", listing_id: listing.id, opened_by: account.id, note }, now);
    const c = (await ctx.deps.repos.moderation.getCase(id))!;
    return ok({ id: c.id, kind: c.kind, state: c.state, listing_id: c.listing_id, launch_id: c.launch_id, report_reason: c.report_reason, note: c.note, decision: c.decision, decision_reason: c.decision_reason, decided_at: iso(c.decided_at), created_at: iso(c.created_at)! }, 201);
  },

  listMyLaunches: async (ctx) => {
    const account = await requireAccount(ctx);
    const q = ctx.url.searchParams;
    const limit = Math.min(100, Math.max(1, Number(q.get("limit") ?? 20) || 20));
    const all = await ctx.deps.repos.launches.listByMaker(account.id);
    const after = q.get("after");
    const start = startAfter(all, after, (l) => l.id);
    const slice = all.slice(start, start + limit);
    const names = new Map((await ctx.deps.repos.listings.getMany(slice.map((l) => l.listing_id))).map((l) => [l.id, l.name])); // one round trip, not one per launch
    return ok({
      items: slice.map((l) => ({ launch: launchBody(l), listing_name: names.get(l.listing_id) ?? "" })),
      has_next: start + limit < all.length, has_prev: start > 0, next_cursor: start + limit < all.length ? slice.at(-1)!.id : null,
    });
  },
};
