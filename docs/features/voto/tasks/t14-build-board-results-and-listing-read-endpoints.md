---
id: T14
title: "Build the board, day results, launch results, listing and mentions read endpoints"
layer: "ports"
deps: ["T3", "T6"]
blocks: ["T17", "T18", "T20", "T21"]
acs: ["AC-01", "AC-02", "AC-10", "AC-12", "AC-15", "AC-16", "AC-19", "AC-20", "AC-29"]
files_hint: ["src/api/results.ts", "src/api/listings-read.ts", "test/api/results.test.ts", "test/api/listings-read.test.ts"]
owner: "odykyi"
estimate: "8h"
context_budget: "L"   # justified: nine ACs and three flows are one read surface that shares the seal rule; splitting would copy the same hard rules into each half
status: "done"
step: "COMMIT"
---

# T14 — Build the board, day results, launch results, listing and mentions read endpoints

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T3 — Build the launch calendar, launch rules and listing rules in the domain, T6 — Build the D1 repositories, snapshot cache and test fixtures · **Blocks:** T17 — Build the board, day results and sign-in screens (SCR-01, SCR-02, SCR-04), T18 — Build the listing page and the report dialog (SCR-03, SCR-11), T20 — Build My launches, My launch results and the account notice (SCR-07, SCR-08, SCR-14), T21 — Build the launch badge and claim screens (SCR-09, SCR-10) · **Wave:** 4 (earliest wave this task can start in).
- **Lane:** own lane (`src/api/results.ts`, `src/api/listings-read.ts`).

## Why (user story)

> **As a** Visitor
> **I want** to see today's launches with their listing facts but without counts or ranks
> **So that** I judge products on what they are, not on who is winning
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

> **As a** Visitor
> **I want** to see each past launch day's final rank and scores after the reveal
> **So that** I can find the products real people liked most
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

The read side: a sealed board with no counts and no ranks that is the same bytes for everyone, revealed results, a Maker's private view of their own launch, and listing facts with price state, offer and mentions.

## Inlined context

> ```text
> # U=user, UI=ui, S=service, D=data-store catalog
>     alt snapshot cached for today and sealed state
>         S-->>UI: cached board, same for everyone, no counts or ranks
>     else no snapshot yet
>         S->>D: reads today's launches with listing facts
>         D-->>S: launches
>         S->>S: renders the board and caches it keyed by day and seal state
>         S-->>UI: board, no counts or ranks
>     end
>     alt no launches yet
>     end
>     Note over U,S: Postcondition: nothing per person or per count was rendered on the server
> ```
>
> — `sad.md §6, «US-01: Browse today's sealed board», abridged` · full text: [sad.md](../sad.md)

> ```text
> # U=user, UI=ui, S=service, D=data-store catalog
>     S->>D: reads ranks, whole-number scores, correction state
>     alt day still sealed
>         S-->>UI: redirect to today's board
>     else within the 3-day correction window
>         S-->>UI: ranks and scores, may still be corrected, corrected date if any
>     else final
>         S-->>UI: final ranks, scores and awards
>     end
>     Note over U,S: Postcondition: scores already reflect vote trust, automation added nothing
> ```
>
> — `sad.md §6, «US-04: See the revealed results», abridged` · full text: [sad.md](../sad.md)

> ```text
> # U=user, UI=ui, S=service, D=data-store catalog
>     S->>D: reads launch owner and results
>     alt the person is the launch's Maker or a Moderator
>         S-->>UI: votes received, votes' worth not counted by broad reason
>     else anyone else
>         S-->>UI: public rank and score only
>     end
>     Note over U,S: Postcondition: no per-vote detail and no exact rule reached a Maker
> ```
>
> — `sad.md §6, «US-05: Understand my not-counted votes», abridged` · full text: [sad.md](../sad.md)

> **Chosen:** One cached page shuffled in the browser. Every person gets the same bytes from cache; the order is computed locally from a seed.
>
> — `adr/0004-serve-one-cached-board-page-and-shuffle-it-in-the-browser.md §Decision outcome, ADR-0004, verbatim` · full text: [0004-serve-one-cached-board-page-and-shuffle-it-in-the-browser.md](../adr/0004-serve-one-cached-board-page-and-shuffle-it-in-the-browser.md)

> **Chosen:** D1 with cached snapshots. Pages and badges are rendered once per day and state and served from cache; D1 is read when a snapshot is missing or dropped.
>
> — `adr/0008-keep-the-catalog-in-d1-and-serve-reads-from-cached-snapshots.md §Decision outcome, ADR-0008, verbatim` · full text: [0008-keep-the-catalog-in-d1-and-serve-reads-from-cached-snapshots.md](../adr/0008-keep-the-catalog-in-d1-and-serve-reads-from-cached-snapshots.md)

> | Seal | Before the reveal no route, loader, job or badge may read a tally; the Day votes object exposes no such operation | ADR-0003, ADR-0004 |
>
> — `sad.md §8, Seal, verbatim` · full text: [sad.md](../sad.md)

> | Seal integrity | 0 counts or ranks of a sealed day exposed through any page, feed, badge, export or response | automated test on every release plus a daily probe |
>
> — `spec.md §6, NFR Seal integrity, verbatim` · full text: [spec.md](../spec.md)

> | Caching | Rendered board, listing and badge snapshots in the Cache API, keyed by day and state; dropped on reveal, correction, edit | ADR-0008 |
>
> — `sad.md §8, Caching, verbatim` · full text: [sad.md](../sad.md)

> - Deviation from spec AC-01, accepted by owner: a browser that runs no scripts sees one fixed daily order, the same for everyone.
>
> — `sad.md §11, accepted debt, AC-01, verbatim` · full text: [sad.md](../sad.md)

Ranker stars shown on a listing are the total as they stood at 00:01 PT on the launch day and do not change until the reveal; they never affect score or rank (`launch.stars_frozen`, written by T15).

> — `spec.md §5, AC-10 and Clarify decisions, stars, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Reads `launch_day`, `launch`, `listing_plan`, `price_check` (latest), `mention`, `award`. No writes, no schema change.

- `launch_result` — `launch_id` TEXT PK, FK → `launch(id)`; `day` TEXT NOT NULL, FK → `launch_day(day)`; `rank` INTEGER NULL or ≥ 1; `score` INTEGER NOT NULL, ≥ 0; `votes_received` INTEGER NOT NULL, ≥ 0; `nc_automated`, `nc_coordinated`, `nc_low_trust` INTEGER NOT NULL DEFAULT 0, ≥ 0; `rules_version` TEXT NOT NULL; `scored_at`, `updated_at` INTEGER NOT NULL.
- `listing` — `id` TEXT PK; `product_key` TEXT NOT NULL, UNIQUE; `maker_id` TEXT FK → `account(id)`; `origin` TEXT NOT NULL, CHECK in (`maker`, `seed`); `name` TEXT NOT NULL, 1–60 chars; `tagline` TEXT NOT NULL, 1–70 chars; `website_url`, `app_store_url` TEXT at least one NOT NULL; `logo_url` TEXT; `category` TEXT NOT NULL; `kind` TEXT NOT NULL, CHECK in (`software`, `app`, `hardware`, `service`); `platforms` TEXT NOT NULL DEFAULT `'[]'`; `pricing_model` TEXT NOT NULL, CHECK in (`free`, `freemium`, `subscription`, `one_time`, `quote`); `free_trial_days` INTEGER NULL or > 0; `offer_text`, `offer_ends_on` TEXT an offer needs an end day; `pricing_url`, `refunds`, `source_repo` TEXT; `badge_verified_at` INTEGER; `price_status` TEXT NOT NULL DEFAULT `unchecked`, CHECK in (`unchecked`, `ok`, `changed`, `not_checked`); `price_changed_on` TEXT; `last_price_check_at` INTEGER; `failed_price_reads` INTEGER NOT NULL DEFAULT 0; `created_at`, `updated_at` INTEGER NOT NULL.

— `data-model.md §Entities and Indexes, launch_result, listing, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `GET /api/v1/days/{day}/board` (`getBoard`) → `200` `Board` · errors: `404 resource.not_found`.
- `GET /api/v1/days/{day}/results` (`getDayResults`) → `200` `DayResults` · errors: `404 resource.not_found`, `409 day.sealed`.
- `GET /api/v1/listings/{listing_id}` (`getListing`) → `200` `Listing` · errors: `404 resource.not_found`.
- `GET /api/v1/listings/{listing_id}/mentions` (`listMentions`) → `200` `MentionPage` · errors: `404 resource.not_found`.
- `GET /api/v1/launches/{launch_id}/results` (`getLaunchResults`) → `200` `LaunchResults` · errors: `404 resource.not_found`, `409 day.sealed`.

— `contracts/openapi.yaml, operationId getBoard, getDayResults, getListing, listMentions, getLaunchResults, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-01 — happy path

> **Given** a launch day is sealed and has several launches
> **When** a Visitor opens the board
> **Then** the Visitor sees every launch with its name, tagline, price summary, platforms and category, sees no vote count and no rank anywhere, and sees the launches in an order shuffled for that Visitor
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — domain invariant

> **Given** a Maker is signed in and their product is launching today
> **When** the Maker opens their own listing or the board while the day is sealed
> **Then** the Maker sees no vote count and no rank for their launch or any other, exactly as other Voters do
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — cross-context

> **Given** a Maker names a source repo that Flisk Ranker tracks
> **When** the listing is shown
> **Then** the listing shows the repo's total Ranker stars as they stood at 00:01 PT on the launch day, unchanged until the reveal, and the launch's score and rank are the same as they would be without the repo
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-12 — happy path

> **Given** a launch day has ended and its reveal has run
> **When** a Visitor opens that day's results
> **Then** the Visitor sees every launch in order of score with its rank and its score as a whole number, and sees no raw vote count and no count of not-counted votes for any product
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-15 — happy path

> **Given** a Maker's launch day has been revealed and some of the launch's votes did not count fully
> **When** the Maker opens the results for their launch
> **Then** the Maker sees how many votes they received, how many votes' worth did not count (the missing trust, rounded to whole votes), split into broad reason groups (automated, coordinated groups, low-trust accounts, each vote under one main reason in that order), and never sees which Voter cast which vote or the exact rule that applied
>
> — `spec.md §5, AC-15, verbatim` · full text: [spec.md](../spec.md)

### AC-16 — authorization

> **Given** a Voter is not the Maker of a launch
> **When** the Voter opens that launch's results
> **Then** the Voter sees only the public rank and score, and nothing about that launch's not-counted votes
>
> — `spec.md §5, AC-16, verbatim` · full text: [spec.md](../spec.md)

### AC-19 — cross-context

> **Given** a listing's pricing page now shows a different price than the listing
> **When** the scheduled price check runs
> **Then** the listing is marked as changed, showing the price found, the date it changed and the date of the last check, and the Maker is asked to update the listing
>
> — `spec.md §5, AC-19, verbatim` · full text: [spec.md](../spec.md)

### AC-20 — domain invariant

> **Given** a listing has a launch offer whose end date has passed
> **When** a Visitor views the listing
> **Then** the launch offer is no longer shown as available
>
> — `spec.md §5, AC-20, verbatim` · full text: [spec.md](../spec.md)

### AC-29 — cross-context

> **Given** public posts on outside discussion sites mention a product's name or website
> **When** a Visitor opens the product's listing
> **Then** the listing shows the most recent mentions with their source, author, date and a link to the original post, and they have no effect on score or rank
>
> — `spec.md §5, AC-29, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] `getBoard(day)`: launches with listing facts only (name, tagline, price summary from the lowest plan, platforms, category, logo, Ranker stars frozen); no count, no rank, no voted state; same body for every caller; cached under day + sealed key; fixed daily order on the server for browsers without scripts — `src/api/results.ts`
- [x] `getDayResults(day)`: `409 day.sealed` for an unrevealed day; rank order, whole-number scores, correction state and date, awards once final; never `votes_received` or not-counted — `src/api/results.ts`
- [x] `getLaunchResults(launch)`: public rank and score for everyone; add `maker_view` (votes received, not-counted by the three groups) only for the launch's Maker or a Moderator; `409 day.sealed` before the reveal — `src/api/results.ts`
- [x] `getListing`: listing facts, plans, price-check state with the price found and dates, offer hidden after its end day (T3 `offerVisible`), frozen stars, `locked` — `src/api/listings-read.ts`
- [x] `listMentions`: newest first, source, author, date, link — `src/api/listings-read.ts`
- [x] Seal tests: serialize every response of these operations for a sealed day and assert no field named like a count, rank or score exists — `test/api/`

## Edge cases

| Case | Behaviour |
|---|---|
| A Maker opens their own board or listing on a sealed day | same body as anyone; no count or rank (AC-02) |
| Board for a day with no launches | `200` with an empty list and `next_day_starts_at` |
| Results for a sealed day | `409 day.sealed`; the UI redirects to the board |
| Voter who is not the Maker opens a launch's results | public rank and score only (AC-16) |
| Listing offer end day passed | `offer: null` (AC-20) |
| Pricing page differs from the listing | `price_check.status = changed` with the price found, the change date and the last check date (AC-19) |
| Unknown day or listing | `404 resource.not_found` |

## Definition of Done

- [x] contract tests pass for all five operations
- [x] tests for AC-01, AC-02, AC-10, AC-12, AC-15, AC-16, AC-19, AC-20, AC-29 pass at the endpoint
- [x] the seal test fails if any sealed-day response gains a count or rank field
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
