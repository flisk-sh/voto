import type { ClaimRow } from "../adapters/d1/types";
import { Outcome } from "../domain/errors";
import { claimTransition } from "../domain/listing/claim";
import { requireAccount } from "./auth";
import { iso, isUuid, ok } from "./http";
import { claimProof } from "./proof";
import type { Handler } from "./types";

/** Not set by any document: a claim code stays valid for 7 days, then the claim is expired. */
export const CLAIM_TTL_MS = 7 * 24 * 3600_000;

const claimBody = (c: ClaimRow) => ({ id: c.id, listing_id: c.listing_id, code: c.code, state: c.state, claimed_at: iso(c.claimed_at), created_at: iso(c.created_at)! });
const newCode = () => `voto-claim-${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

export const handlers: Record<string, Handler> = {
  startClaim: async (ctx) => {
    const account = await requireAccount(ctx); // a banned account is refused (OQ-API-1: built as the contract says)
    const listing = isUuid(ctx.params.listing_id) ? await ctx.deps.repos.listings.get(ctx.params.listing_id) : null;
    if (!listing) throw new Outcome("resource.not_found");
    if (listing.maker_id === account.id) throw new Outcome("listing.already_claimed"); // it is theirs
    const now = ctx.deps.now();
    const open = await ctx.deps.repos.listings.pendingClaim(listing.id, account.id);
    if (open && now - open.created_at < CLAIM_TTL_MS) return ok(claimBody(open), 201);
    if (open) await ctx.deps.repos.listings.setClaimState(open.id, "expired", now);
    const id = ctx.deps.newId();
    await ctx.deps.repos.listings.createClaim({ id, listing_id: listing.id, account_id: account.id, code: newCode() }, now);
    return ok(claimBody((await ctx.deps.repos.listings.getClaim(id))!), 201);
  },

  checkClaim: async (ctx) => {
    const account = await requireAccount(ctx);
    const claim = isUuid(ctx.params.claim_id) ? await ctx.deps.repos.listings.getClaim(ctx.params.claim_id) : null;
    if (!claim || claim.account_id !== account.id) throw new Outcome("resource.not_found");
    if (claim.state === "claimed") return ok(claimBody(claim));
    const now = ctx.deps.now();
    if (claim.state === "expired" || now - (claim).created_at >= CLAIM_TTL_MS) {
      if (claimTransition(claim.state, "expired")) await ctx.deps.repos.listings.setClaimState(claim.id, "expired", now);
      throw new Outcome("claim.proof_missing", { expired: true });
    }
    const listing = (await ctx.deps.repos.listings.get(claim.listing_id))!;
    const before = listing.maker_id;
    const proof = await claimProof(ctx.deps, listing, claim.code);
    if (proof !== "found") throw new Outcome("claim.proof_missing", proof === "unreadable" ? { unreadable: true } : undefined);
    if (!(await ctx.deps.repos.listings.setMaker(listing.id, account.id, now))) throw new Outcome("resource.not_found");
    if (before && before !== account.id)
      await ctx.deps.repos.notices.add({ account_id: before, kind: "claimed", subject_id: listing.id, body: `${listing.name} now belongs to the person who proved they run its website.` }, now);
    await ctx.deps.repos.listings.setClaimState(claim.id, "claimed", now);
    await ctx.deps.repos.notices.add({ account_id: account.id, kind: "claimed", subject_id: listing.id, body: `You are now the Maker of ${listing.name}.` }, now);
    await ctx.deps.snapshots.dropListing(listing.id);
    return ok(claimBody((await ctx.deps.repos.listings.getClaim(claim.id))!));
  },
};
