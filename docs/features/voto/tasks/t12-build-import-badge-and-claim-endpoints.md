---
id: T12
title: "Build the one-link import, the badge image, badge verification and claim endpoints"
layer: "ports"
deps: ["T3", "T6", "T8"]
blocks: ["T19", "T21"]
acs: ["AC-25", "AC-26", "AC-27", "AC-30"]
files_hint: ["src/api/imports.ts", "src/api/import/", "src/api/badge.ts", "src/api/claims.ts", "test/api/imports.test.ts", "test/api/badge.test.ts", "test/api/claims.test.ts"]
owner: "odykyi"
estimate: "8h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T12 — Build the one-link import, the badge image, badge verification and claim endpoints

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T3 — Build the launch calendar, launch rules and listing rules in the domain, T6 — Build the D1 repositories, snapshot cache and test fixtures, T8 — Build the guarded fetcher, login, Turnstile, mail and price-reader adapters · **Blocks:** T19 — Build the paste-link and listing form screens (SCR-05, SCR-06), T21 — Build the launch badge and claim screens (SCR-09, SCR-10) · **Wave:** 4 (earliest wave this task can start in).
- **Lane:** own lane (`src/api/imports.ts`, `src/api/import/`, `src/api/badge.ts`, `src/api/claims.ts`).

## Why (user story)

> **As a** Maker
> **I want** to paste one link (my website, an app store page, a package page, a source repo or a Product Hunt page) and get a filled-in listing
> **So that** launching takes minutes and the listing facts start from what my product already publishes
>
> — `spec.md §4, US-08, verbatim` · full text: [spec.md](../spec.md)

> **As a** Maker
> **I want** to claim the unclaimed listing Voto made for my product
> **So that** I can correct it and launch it without starting over
>
> — `spec.md §4, US-11, verbatim` · full text: [spec.md](../spec.md)

Fills a listing form from one pasted link, serves the badge image Makers embed, verifies the badge on the Maker's own site, and lets a Maker claim a seeded listing.

## Inlined context

> ```text
> # M=user Maker, UI=ui, S=service, X=external-system product page, AI=external-system price reader
>     S->>X: fetch the page through the guarded fetcher
>     alt page cannot be read or is not public
>         S-->>UI: could not read it, link kept as the website
>     else page read
>         opt a pricing page is found
>             S->>X: fetch the pricing page
>             opt no structured price
>                 S->>AI: read the price from the page text
>             end
>         end
>         S-->>UI: filled fields, each marked imported
>     end
> ```
>
> — `sad.md §6, «US-08: Import a product from one link», abridged` · full text: [sad.md](../sad.md)

> ```text
> # M=user Maker, UI=ui, S=service, X=external-system maker site, D=data-store catalog, T=scheduler
>     alt badge found
>         S->>D: marks the listing verified
>         S-->>UI: verified
>     else not found
>         S-->>UI: not found yet, try again
>     end
>     X->>S: a visitor's browser loads the badge image
>     alt day sealed
>         S-->>X: cached badge, launching on Voto today, no count or rank
>     else revealed
>         S-->>X: cached badge with rank, date and any award
>     end
> ```
>
> — `sad.md §6, «US-09: Launch badge and awards, verify and serve steps», abridged` · full text: [sad.md](../sad.md)

> ```text
> # U=user, UI=ui, S=service, X=external-system product site, D=data-store catalog
>     alt tries to vote on or launch it unclaimed
>     else claims it
>         S->>D: saves a claim code for this person and listing
>         alt badge or code found
>             S->>D: makes the person the listing's Maker
>             S-->>UI: claimed, continue to the listing form
>         else not found
>             S-->>UI: not found, how to fix
>         end
>     end
> ```
>
> — `sad.md §6, «US-11: Claim a listing», abridged` · full text: [sad.md](../sad.md)

> **Chosen:** Structured data first, then Workers AI within its free daily allowance. The Maker always confirms, so a misread never becomes a fact on its own.
>
> — `adr/0010-read-prices-from-structured-data-first-then-workers-ai.md §Decision outcome, ADR-0010, verbatim` · full text: [0010-read-prices-from-structured-data-first-then-workers-ai.md](../adr/0010-read-prices-from-structured-data-first-then-workers-ai.md)

> - Hijacking a seeded listing: claim needs the badge or a claim code on the product's own website.
>
> — `spec.md §6.1, abuse case, hijack, verbatim` · full text: [spec.md](../spec.md)

> | Import speed | a pasted link fills the form within 5 s p95 | import timing |
>
> — `spec.md §6, NFR Import speed, verbatim` · full text: [spec.md](../spec.md)

> **Badge image:** an SVG Voto serves at `/badge/{listing_id}.svg`, 220 × 48. It is not an Astryx component and runs no Voto code on the Maker's site. States: sealed ("Launching today on voto", links to SCR-03, no count or rank), revealed (rank and date), award (award and date). An unknown listing returns `badge.not_found` and the image shows nothing.
>
> — `screens.md §EXT-01, badge image, abridged` · full text: [screens.md](../screens.md)

**OQ-API-1 (open, not resolved here):** the ban check (`account.banned`) on `startClaim` is in the contract but not drawn in the US-11 flow. Build it as the contract says.
>
> — `contracts/api-sync-report.md §B, drift finding 4, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Also reads `listing` (`product_key`, `badge_verified_at` updated by badge verification, `maker_id` set by a claim), `launch_result` and `award` (badge). No schema change.

- `claim` — `id` TEXT PK; `listing_id` TEXT NOT NULL, FK → `listing(id)`; `account_id` TEXT NOT NULL, FK → `account(id)`; `code` TEXT NOT NULL, UNIQUE; `state` TEXT NOT NULL DEFAULT `pending`, CHECK in (`pending`, `claimed`, `expired`); `checked_at`, `claimed_at` INTEGER; `created_at`, `updated_at` INTEGER NOT NULL.

— `data-model.md §Entities and Indexes, claim, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST /api/v1/imports` (`importFromLink`) → `200` `ImportResult` · request `ImportRequest`: `url` · errors: `401 auth.required`, `422 import.unreadable`.
- `GET /badge/{listing_id}.svg` (`getBadge`) → `200` · errors: `404 resource.not_found`.
- `POST /api/v1/listings/{listing_id}/badge-verification` (`verifyBadge`) → `200` `BadgeVerification` · errors: `401 auth.required`, `403 listing.not_owner`, `409 badge.not_found`.
- `POST /api/v1/listings/{listing_id}/claims` (`startClaim`) → `201` `Claim` · errors: `401 auth.required`, `403 account.banned`, `404 resource.not_found`, `409 listing.already_claimed`.
- `POST /api/v1/claims/{claim_id}/check` (`checkClaim`) → `200` `Claim` · errors: `401 auth.required`, `404 resource.not_found`, `409 claim.proof_missing`.

— `contracts/openapi.yaml, operationId importFromLink, getBadge, verifyBadge, startClaim, checkClaim, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-25 — happy path

> **Given** a Voter has a link to their product (a website, an app store page, a package page, a source repo or a Product Hunt page)
> **When** the Voter pastes it on the submit screen
> **Then** the form is filled with the name, tagline, logo, platforms and, where a pricing page can be read, the pricing model and price, each field marked as imported so the Maker can check and change it before submitting
>
> — `spec.md §5, AC-25, verbatim` · full text: [spec.md](../spec.md)

### AC-26 — error

> **Given** a Voter pastes a link Voto cannot read
> **When** the import runs
> **Then** the system says it could not read that page, keeps the link as the website, and lets the Voter fill the fields in by hand
>
> — `spec.md §5, AC-26, verbatim` · full text: [spec.md](../spec.md)

### AC-27 — cross-context

> **Given** a Maker placed the Voto launch badge on their website
> **When** someone views that website on the launch day and after the reveal
> **Then** while sealed the badge says the product is launching on Voto today and links to the listing, without any count or rank; after the reveal it shows the final rank and date, and later any award earned; the listing is marked verified because the badge is on the product's own site
>
> — `spec.md §5, AC-27, verbatim` · full text: [spec.md](../spec.md)

### AC-30 — authorization

> **Given** Voto made an unclaimed listing for a product
> **When** a Voter tries to launch it or edit it without proving they run the product's website
> **Then** the system blocks it and explains how to claim it by placing the Voto badge or a claim code on that website; until claimed the listing can be viewed but never launches and never takes votes
>
> — `spec.md §5, AC-30, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] `importFromLink`: guarded fetch of the page; read name, tagline, logo, platforms from page metadata or store data (website, app store page, package page, repo page, Product Hunt page); look for a pricing page, read price from structured data, then the AI reader; return fields marked imported; save nothing — `src/api/imports.ts`, `src/api/import/`
- [x] Unreadable or private page: `422 import.unreadable` and the link is kept as the website (AC-26)
- [x] `getBadge`: render the SVG from cached snapshot keyed by day and seal state; sealed = "launching on Voto today", revealed = rank and date, plus any award; no count, no score on a sealed day — `src/api/badge.ts`
- [x] `verifyBadge`: owner only; fetch the product site; found → set `badge_verified_at`, else `409 badge.not_found` — `src/api/badge.ts`
- [x] `startClaim`: for an unclaimed listing create a random claim code for the caller; `409 listing.already_claimed` if claimed — `src/api/claims.ts`
- [x] `checkClaim`: fetch the site, look for the badge or the code; found → the caller becomes the listing's Maker; else `409 claim.proof_missing` — `src/api/claims.ts`
- [x] Contract tests; an import timing test with fake fetcher shows the p95 budget of 5 s is met when the fakes answer in under 1 s

## Edge cases

| Case | Behaviour |
|---|---|
| Pasted link cannot be read, is not public, or is an internal address | `422 import.unreadable`; the form keeps the link (AC-26) |
| No pricing page found | price fields stay empty; not an error |
| Price read by the AI reader | returned marked imported; the Maker must confirm |
| Badge requested for a listing on a sealed day | image carries no count or rank (AC-27) |
| Badge not on the Maker's site yet | `409 badge.not_found`; the listing stays unverified |
| Claim by someone without proof on the site | `409 claim.proof_missing`; nothing changes (AC-30) |
| Claim code expired | claim row `expired`; a new code is created on the next `startClaim` |

## Definition of Done

- [x] contract tests pass for all five operations
- [x] tests for AC-25, AC-26, AC-27, AC-30 pass with fake adapters
- [x] no request in these operations reaches a private address (T8 fetcher is the only path)
- [x] sealed-day badge test shows no count or rank in the SVG text
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
