---
status: Accepted
owner: "odykyi"
updated_at: "2026-12-26"
ticket: "voto"
---

# 0015 — Show one partner card under the board

- **Status:** Accepted
- **Date:** 2026-12-26
- **Deciders:** odykyi (asked for cards on Voto), with Claude for the details

## Context

[ads.flisk.si](https://github.com/flisk-sh/ads) is a free exchange: a partner shows our card, and theirs shows on Flisk sites. No money, no tracking. The spec rules out paid placement and sponsored slots, because Voto promises that no slot is worth buying. A card must not weaken that promise.

## Decision

1. **One card on the board page, under everything else.** Never between launches, on a listing, in results, or near a vote button.
2. **It says what it is:** the label from the exchange ("Partner", or "From Flisk" for ours) and "not a launch, and nobody paid for it". The link has `rel="sponsored noopener"`.
3. **Not for a product that launches today.** A card whose link has the website of one of the day's products is left out, so nobody gets a second place on the page on their launch day.
4. **No part in votes.** The card has no vote button and reads or writes nothing about votes, trust or ranks.
5. **The same for everybody.** The Worker asks `ads.flisk.si/api/place/voto-board` and keeps the answer for an hour (ten minutes when it was no good). The card is chosen at random when the page is rendered, and the page snapshot lives 60 seconds, so the choice changes often and says nothing about the visitor.
6. **It can never break the board.** One second at most, and every failure means no card. `ADS_URL` empty turns it off.

## Considered options

1. **Under the board (chosen).** Seen by fewer people, and does not touch the ranking.
2. **A card between the launches, as on Flisk Games.** Seen more, but it is a slot in the list, which is what Voto promises not to have.
3. **Cards on listing pages.** A competitor's card on a maker's own page.

## Consequences

- One more cached outside call on the board, in the subrequest meter. No new request for a visitor except the picture.
- With partners present, a page render reads the day's products once more from D1. Snapshots keep that to about one a minute in each location.

Update (2026-12-28): a paid card says "Sponsored" and does not say that nobody paid for it ([partners ADR 0023](https://github.com/flisk-sh/partners/blob/main/docs/adr/0023-ads-you-paid-for-and-pay-to-be-shown.md)).
