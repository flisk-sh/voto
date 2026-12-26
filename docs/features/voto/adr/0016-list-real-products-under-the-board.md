---
status: Accepted
owner: "odykyi"
updated_at: "2026-12-26"
ticket: "voto"
---

# 0016 — List real products under the board

- **Status:** Accepted when the owner merges it
- **Date:** 2026-12-26
- **Deciders:** odykyi (asked to fill the empty site), with Claude for the details

## Context

On a day without launches the board is an empty box. ADR-0013 seeds listings from Ranker only, but Ranker's seed endpoint has one product (checked 2026-12-26), and no page linked to a seeded listing.

## Decision

1. **Voto keeps its own short list** in `src/data/catalog.ts`: Flisk's products and well-known independent ones. Each product's own home page was read before it was added. The taglines are Voto's words. No launch board was copied, so the terms-of-use reason in ADR-0013 still holds.
2. **They are unclaimed listings** (origin `seed`, no maker). They do not launch and take no votes until claimed (AC-30). No maker, launch or vote is made up.
3. **The board shows 12 of them in their own section under the launches,** another set each day and the same for everybody. The section says they did not launch here. It has no vote button, count or rank.
4. **Flisk's own products are marked "From Flisk".**
5. **A price is stored only when the product's page states it.** Otherwise it is `quote` in the database, the listing page says "Not checked yet", and the board shows no price.
6. **A Maker who claims a listing can launch it.** Submitting the claimed product with a day saves the facts and creates its first launch. Before this, a claimed listing could never launch. A listing that ever had a launch, also a pulled or rejected one, still needs a Moderator.
7. **It can never break the board.** When the list cannot be read, the section is left out.

## Consequences

- One more D1 query for a board that is not in the cache.
- To take a product off, delete it from `catalog.ts` and from the database (runbook, "Products Voto lists itself"). To add products, add them and change `CATALOG_KEY`.
- Logos (added the same day): Flisk products use the icon of their own site, Squoosh the icon its page names, and the rest a file in `public/logos` from an open icon set. Buttondown and Tally had none, so they show initials. A claimed listing keeps whatever logo its Maker set.
- The weekly mentions job now also covers these listings.
