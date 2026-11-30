/** AC-20: an offer is shown through its PT end day and hidden from the next PT day. */
export function offerVisible(listing: { offer?: { ends_on: string } | null }, today: string): boolean {
  return !!listing.offer && today <= listing.offer.ends_on;
}
