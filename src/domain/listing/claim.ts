export type ClaimState = "pending" | "claimed" | "expired";

/** pending -> claimed | expired; everything else is final. Returns null when not allowed. */
export function claimTransition(from: ClaimState, to: ClaimState): ClaimState | null {
  return from === "pending" && (to === "claimed" || to === "expired") ? to : null;
}

/** AC-30: a listing without a Maker never launches and never takes votes. */
export function canLaunch(listing: { maker_id: string | null }): boolean {
  return listing.maker_id !== null;
}
