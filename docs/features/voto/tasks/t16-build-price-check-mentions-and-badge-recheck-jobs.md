---
id: T16
title: "Build the price check, mentions and badge re-check jobs"
layer: "app"
deps: ["T3", "T8", "T15"]
blocks: ["T23"]
acs: ["AC-19", "AC-27", "AC-29"]
files_hint: ["src/jobs/price-check.ts", "src/jobs/mentions.ts", "src/jobs/badge-recheck.ts", "test/jobs/price-check.test.ts", "test/jobs/mentions.test.ts", "test/jobs/badge-recheck.test.ts"]
owner: "odykyi"
estimate: "7h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T16 — Build the price check, mentions and badge re-check jobs

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T3 — Build the launch calendar, launch rules and listing rules in the domain, T8 — Build the guarded fetcher, login, Turnstile, mail and price-reader adapters, T15 — Build the cron dispatcher, day start, reveal hand-off, awards and seeding jobs · **Blocks:** T23 — Verify the seal end to end, the daily seal probe, and the load and CPU budget · **Wave:** 7 (earliest wave this task can start in).
- **Lane:** own lane (three job files); registered in the dispatcher by the T1 stubs, so no shared file is edited.

## Why (user story)

> **As a** Visitor
> **I want** a listing to tell me when its price was last checked and when it changed
> **So that** I don't act on a stale price or an expired launch offer
>
> — `spec.md §4, US-07, verbatim` · full text: [spec.md](../spec.md)

> **As a** Visitor
> **I want** to see recent public posts that mention a product on its listing
> **So that** I get real outside opinions while counts are sealed
>
> — `spec.md §4, US-10, verbatim` · full text: [spec.md](../spec.md)

Keeps listing prices honest, shows recent outside mentions, and notices when a badge is removed from a product site.

## Inlined context

> **Chosen:** Structured data first, then Workers AI within its free daily allowance. The Maker always confirms, so a misread never becomes a fact on its own.
>
> — `adr/0010-read-prices-from-structured-data-first-then-workers-ai.md §Decision outcome, ADR-0010, verbatim` · full text: [0010-read-prices-from-structured-data-first-then-workers-ai.md](../adr/0010-read-prices-from-structured-data-first-then-workers-ai.md)

> **Chosen:** One dispatcher every 5 minutes. It fits the account's trigger budget and keeps every run under the outside-call limit. The reveal itself runs in each day's Durable Object alarm (ADR-0003); the dispatcher only checks it finished and drops sealed snapshots.
>
> — `adr/0009-run-all-timed-work-from-one-cron-dispatcher-in-small-batches.md §Decision outcome, ADR-0009, verbatim` · full text: [0009-run-all-timed-work-from-one-cron-dispatcher-in-small-batches.md](../adr/0009-run-all-timed-work-from-one-cron-dispatcher-in-small-batches.md)

> ```text
> # T=scheduler, S=service, X=external-system pricing page, AI=external-system price reader, D=data-store catalog, E=external-system email
>     Note over T,S: Trigger: dispatcher tick picks listings not checked for 7 days, at most 40 outside calls per tick
>     T->>S: run price checks
>     S->>S: check idempotency key per listing and week, skip if already checked
>     S->>X: fetch pricing page through the guarded fetcher
>     Note over S,X: retry 2 times with backoff on the next ticks
>     alt page read
>         S->>S: reads price per plan and currency from structured data
>         opt no structured data
>             S->>AI: read the price from the page text
>             AI-->>S: price or nothing
>         end
>         S->>D: compares with the listing and saves the check
>         Note over S,D: persists price check result and date
>         alt price differs
>             S->>D: marks the listing changed with the price found
>             S->>E: asks the Maker to update the price
>         end
>     else 2 failed reads
>         S->>D: marks the listing price not checked
>         Note over S,D: dead letter, listing shows price not checked until the next good read
>     end
>     Note over T,S: Expired launch offers are hidden when a listing renders, no job needed
> ```
>
> — `sad.md §6, «US-07: Weekly price check», abridged` · full text: [sad.md](../sad.md)

> ```text
> # T=scheduler, S=service, X=external-system discussion sites, D=data-store catalog
>     Note over T,S: Trigger: dispatcher tick, hourly for launches live today or in the past 7 days, weekly for the rest
>     S->>S: check idempotency key per listing and time slot
>     S->>X: search for the product's name and website
>     Note over S,X: retry on the next tick with backoff, mentions are shed first under load
>     alt results
>         S->>D: saves new mentions, skips ones already saved
>         Note over S,D: persists mention with source, author, date and link
>     else source unavailable 3 times in a row
>         S->>D: records the failure in the job log
>         Note over S,D: dead letter, the listing keeps its older mentions
>     end
>     Note over T,S: Mentions never change score or rank
> ```
>
> — `sad.md §6, «US-10: Mentions», abridged` · full text: [sad.md](../sad.md)

> - **Handler:** `jobs/price-check`. It fetches the page through the guarded fetcher and reads it from structured data first, then Workers AI. It then:
> - **Dead letter:** after 2 failed reads, `listing.price_status = not_checked` is shown on the listing until the next good read.
> - **Handler:** `jobs/mentions`. It searches the discussion sites and inserts the new `mention` rows. Rows already saved are skipped by UNIQUE (`listing_id`, `url`).
> - **Handler:** `jobs/badge-recheck`. If the badge is gone, it sets `listing.badge_verified_at = NULL`.
> - **Dead letter:** after 2 failed reads the job leaves `badge_verified_at` unchanged. A site being down is not proof that the badge was removed.
>
> — `contracts/events.md §Events, listing.price_check_due, listing.mentions_due, listing.badge_recheck_due, abridged` · full text: [events.md](../contracts/events.md)

> | Price check cadence | every listing with a pricing page checked at least every 7 days, per plan and currency; after 2 failed reads the listing shows "price not checked" | price-check log |
> | Mentions freshness | for launches live today or in the past 7 days, new mentions appear within 1 hour of being posted; for other listings within 7 days | mention fetch log |
>
> — `spec.md §6, NFR Price check cadence, Mentions freshness, verbatim` · full text: [spec.md](../spec.md)

> | Workers AI may misread prices | Medium | Always marked imported, Maker confirms; weekly re-check flags changes | Tech Lead |
>
> — `sad.md §11, RISK AI price, verbatim` · full text: [sad.md](../sad.md)

> **Chosen:** One guarded fetcher for every outside page.
>
> — `adr/0014-fetch-every-outside-page-through-one-guarded-fetcher.md §Decision outcome, ADR-0014, verbatim` · full text: [0014-fetch-every-outside-page-through-one-guarded-fetcher.md](../adr/0014-fetch-every-outside-page-through-one-guarded-fetcher.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Also updates `listing.price_status`, `price_changed_on`, `last_price_check_at`, `failed_price_reads`, `badge_verified_at`, and writes `notice` (`price_changed`). No schema change.

- `price_check` — `id` TEXT PK; `listing_id` TEXT NOT NULL, FK → `listing(id)`; `week` TEXT NOT NULL; `outcome` TEXT NOT NULL, CHECK in (`match`, `changed`, `failed`); `source` TEXT CHECK in (`structured`, `ai`); `found` TEXT; `checked_at` INTEGER NOT NULL.
- `mention` — `id` TEXT PK; `listing_id` TEXT NOT NULL, FK → `listing(id)`; `source` TEXT NOT NULL; `author` TEXT; `title` TEXT; `url` TEXT NOT NULL, UNIQUE with `listing_id`; `posted_at` INTEGER NOT NULL; `created_at` INTEGER NOT NULL.

— `data-model.md §Entities and Indexes, price_check, mention, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-19 — cross-context

> **Given** a listing's pricing page now shows a different price than the listing
> **When** the scheduled price check runs
> **Then** the listing is marked as changed, showing the price found, the date it changed and the date of the last check, and the Maker is asked to update the listing
>
> — `spec.md §5, AC-19, verbatim` · full text: [spec.md](../spec.md)

### AC-27 — cross-context

> **Given** a Maker placed the Voto launch badge on their website
> **When** someone views that website on the launch day and after the reveal
> **Then** while sealed the badge says the product is launching on Voto today and links to the listing, without any count or rank; after the reveal it shows the final rank and date, and later any award earned; the listing is marked verified because the badge is on the product's own site
>
> — `spec.md §5, AC-27, verbatim` · full text: [spec.md](../spec.md)

### AC-29 — cross-context

> **Given** public posts on outside discussion sites mention a product's name or website
> **When** a Visitor opens the product's listing
> **Then** the listing shows the most recent mentions with their source, author, date and a link to the original post, and they have no effect on score or rank
>
> — `spec.md §5, AC-29, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] `price-check`: pick listings with a pricing page not checked for 7 days; per (`listing_id`, ISO week) key; fetch through the guarded fetcher, read structured data, fall back to the AI reader; compare per plan and currency; write `price_check`; update the listing state with T3's state machine; on a change create a notice and email the Maker; 2 failed reads → `not_checked` — `src/jobs/price-check.ts`
- [x] `mentions`: hourly slot for launches live today or in the past 7 days, weekly for the rest; search Hacker News and Bluesky for the name and website; insert new mentions, skip known URLs; 3 failures in a row → `dead` for that slot — `src/jobs/mentions.ts`
- [x] `badge-recheck`: weekly; if the badge is gone clear `badge_verified_at`; 2 failed reads leave it unchanged — `src/jobs/badge-recheck.ts`
- [x] Respect the shared budget: ask the dispatcher for calls, never exceed what it grants; mentions are the first to be dropped
- [x] Tests with fake fetcher, fake AI and fake clock for each job — `test/jobs/`

## Edge cases

| Case | Behaviour |
|---|---|
| Pricing page now shows a different price | listing `changed` with the price found, the change date and the last check date; the Maker is asked to update (AC-19) |
| Two failed reads of a pricing page | listing shows "price not checked" until the next good read |
| No structured data on the page | AI reader result is used; nothing found means no change recorded |
| Same mention found again | skipped (unique on listing + URL) |
| Discussion site down 3 times in a row | slot marked `dead`; older mentions stay |
| Site down on badge re-check | `badge_verified_at` unchanged (a down site is not proof the badge is gone) |
| Budget exhausted | job defers to a later tick; no partial writes |

## Definition of Done

- [x] tests for AC-19 (price change detected and Maker asked), AC-27 (badge re-check keeps or clears verification) and AC-29 (mentions saved, no effect on score or rank) pass
- [x] a rerun with the same key does nothing
- [x] no job reads a vote or a result row (tests assert the repositories used)
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
