---
id: T6
title: "Build the D1 repositories, snapshot cache and test fixtures"
layer: "infra"
deps: ["T2", "T3"]
blocks: ["T9", "T10", "T11", "T12", "T13", "T14", "T15"]
acs: ["AC-09", "AC-10"]
files_hint: ["src/adapters/d1/", "src/adapters/cache/", "test/fixtures/", "test/adapters/d1/"]
owner: "odykyi"
estimate: "8h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T6 — Build the D1 repositories, snapshot cache and test fixtures

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T2 — Promote the 14 staged catalog migrations to the live D1 tree, T3 — Build the launch calendar, launch rules and listing rules in the domain · **Blocks:** T9 — Build the reveal alarm: score the day, write results, correct a day, T10 — Build the session, notice and vote endpoints, T11 — Build the submit, edit, move-day, review and relaunch endpoints, T12 — Build the one-link import, the badge image, badge verification and claim endpoints, T13 — Build the report, appeal, case, vote-detail, ban and correction endpoints, T14 — Build the board, day results, launch results, listing and mentions read endpoints, T15 — Build the cron dispatcher, day start, reveal hand-off, awards and seeding jobs · **Wave:** 3 (earliest wave this task can start in).
- **Lane:** own lane (`src/adapters/d1/`, `src/adapters/cache/`, `test/fixtures/`).

## Why (user story)

> **As a** Visitor
> **I want** to see today's launches with their listing facts but without counts or ranks
> **So that** I judge products on what they are, not on who is winning
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

> **As a** Maker
> **I want** to submit my product with its listing facts and pick a launch day
> **So that** it launches with honest buying information even if it has no source repo
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

Reads and writes every catalog table behind domain-owned interfaces, and caches rendered snapshots so most requests cost no database reads.

## Inlined context

> **Chosen:** D1 with cached snapshots. Pages and badges are rendered once per day and state and served from cache; D1 is read when a snapshot is missing or dropped.
>
> — `adr/0008-keep-the-catalog-in-d1-and-serve-reads-from-cached-snapshots.md §Decision outcome, ADR-0008, verbatim` · full text: [0008-keep-the-catalog-in-d1-and-serve-reads-from-cached-snapshots.md](../adr/0008-keep-the-catalog-in-d1-and-serve-reads-from-cached-snapshots.md)

> | Caching | Rendered board, listing and badge snapshots in the Cache API, keyed by day and state; dropped on reveal, correction, edit | ADR-0008 |
>
> — `sad.md §8, Caching, verbatim` · full text: [sad.md](../sad.md)

> | IDs | Sortable time-based ids made in the app; product identity is the normalized website host, or the app store page when there is no website | here |
>
> — `sad.md §8, IDs, verbatim` · full text: [sad.md](../sad.md)

> - D1 (free): 5 million rows read and 100,000 rows written per day, 5 GB.
>
> — `sad.md §2, Technical, D1, verbatim` · full text: [sad.md](../sad.md)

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
> ```
>
> — `sad.md §6, «US-01: Browse today's sealed board, snapshot branches», abridged` · full text: [sad.md](../sad.md)

> | Per-person pages (My launches, My launch results, Moderator queue and case) cannot be cached | Medium | Small pages, few rows, data from D1 indexes; measure CPU on them first | Tech Lead |
>
> — `sad.md §11, RISK per-person pages, verbatim` · full text: [sad.md](../sad.md)

> **Fixtures** (builders in `test/fixtures/`, each returning a row with fixed ids and the `example.test` domain):
>
> - `anAccount({ provider, ageDays, activeDays })` — `display_name: "Test User"`, `email: user-<id>@example.test`.
> - `aListing({ origin, maker, pricingModel, plans })` — `product_key: <id>.example.test`.
> - `aLaunch({ listing, day, state })` and `aLaunchDay({ day, state })`.
> - `aVote({ voter, launch, turnstileOk, isSelf })` — for the Day votes store.
> - `aCase({ kind, reason })`, `aBan({ evidence })`, `aClaim({ state })`.
> - `aResult({ launch, score, notCounted })`.
>
> — `data-model.md §Test fixtures, builders, verbatim` · full text: [data-model.md](../data-model.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Reads and writes all 14 catalog tables as defined in `data-model.md`; no schema change. The access patterns below are what the repositories must serve with an index:


**Indexes and unique keys it relies on:**

| Index | Columns | Query it serves |
|---|---|---|
| `account` unique | (`provider`, `provider_user_id`) | sign-in finds the account (SAD §8 Authentication) |
| `idx_notice_account_unread` | `notice` (`account_id`, `read_at`, `created_at`) | SCR-14 account notices; FK |
| `listing` unique | `product_key` | US-03 submit "already launched or unclaimed", US-08 import, seed skips known products |
| `idx_listing_maker` | `listing` (`maker_id`) | SCR-07 My launches; FK |
| `idx_listing_price_due` | `listing` (`last_price_check_at`) where `pricing_url` is not NULL | US-07 pick listings not checked for 7 days |
| `listing_plan` unique | (`listing_id`, `name`, `currency`) | listing render reads plans; FK |
| `price_check` unique | (`listing_id`, `week`) | US-07 idempotency key; FK |
| `mention` unique | (`listing_id`, `url`) | US-10 skip mentions already saved; FK |
| `idx_mention_listing_posted` | `mention` (`listing_id`, `posted_at` DESC) | SCR-03 listing mentions, newest first |
| `claim` unique | `code` | US-11 check claim by code |
| `idx_claim_listing_state` | `claim` (`listing_id`, `state`) | US-11 pending claim for a listing; FK |
| `idx_claim_account` | `claim` (`account_id`) | FK |
| `idx_launch_day_by_state` | `launch_day` (`state`, `day`) | awards job finds days past the correction window |
| `uq_launch_listing_once` | `launch` (`listing_id`), partial | AC-09 one launch per product |
| `idx_launch_listing` | `launch` (`listing_id`) | FK; listing page shows its launch |
| `idx_launch_day_state` | `launch` (`day`, `state`) | US-01 board snapshot, day start sets live |
| `idx_launch_maker` | `launch` (`maker_id`, `day`) | SCR-07 My launches; FK |
| `idx_launch_result_day_rank` | `launch_result` (`day`, `rank`) | US-04 day results in rank order; FK |
| `award` unique | (`period_kind`, `period_key`, `place`) | US-09 awards issued once |
| `idx_award_launch` | `award` (`launch_id`) | US-09 badge and listing show awards; FK |
| `idx_mod_case_queue` | `mod_case` (`state`, `kind`, `created_at`) | SCR-12 review queue |
| `idx_mod_case_listing` / `_launch` / `_opened_by` / `_decided_by` | one each | FKs; SCR-13 case shows prior cases for the target |
| `idx_ban_account_state` | `ban` (`account_id`, `state`) | sign-in, vote and submit refuse a banned account; FK |
| `idx_ban_case`, `idx_ban_launch` | one each | FKs |
| `job_run` unique | (`job`, `run_key`) | every async flow's idempotency check |
| `idx_job_run_retry` | `job_run` (`state`, `updated_at`) where `state = 'failed'` | dispatcher picks retries |
| `vote` PK | (`voter_id`, `launch_id`) | US-02 already voted, did-I-vote, take back |
| `idx_vote_launch` | `vote` (`launch_id`, `cast_at`) | reveal scoring per launch; US-06 per-vote detail |
| `vote_score` PK | (`launch_id`, `voter_id`) | Maker totals by reason, correction re-score |

— `data-model.md §Entities and Indexes, indexes, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-09 — domain invariant

> **Given** a product has already launched or is waiting to launch
> **When** any Maker, the same or another, submits a product with the same website or the same app store page
> **Then** the system blocks it, explains that a product launches once, and offers to ask a Moderator for a relaunch after a material change, or to claim the listing if it is unclaimed
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-10 — cross-context

> **Given** a Maker names a source repo that Flisk Ranker tracks
> **When** the listing is shown
> **Then** the listing shows the repo's total Ranker stars as they stood at 00:01 PT on the launch day, unchanged until the reveal, and the launch's score and rank are the same as they would be without the repo
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] One repository per aggregate behind an interface owned by the domain: account (+ activity day count), notice, listing (+ plans), price check, mention, claim, launch day, launch, launch result, award, case, ban, job run — `src/adapters/d1/*.ts`
- [x] UUID v7 id generator in the app (sortable, time-based) — `src/adapters/d1/ids.ts`
- [x] Map the partial-unique violation on `uq_launch_listing_once` and the `product_key` unique violation to named outcomes the domain understands (`already_launched`, `unclaimed`)
- [x] Use D1 `batch` for multi-row writes to stay under the 100,000 rows-written-per-day limit; every list read uses the index named in the table above
- [x] Snapshot cache over the Cache API: `get`, `put`, `drop(day)`, `drop(listing)`; key = kind + day + seal state; sealed and revealed renders never share a key — `src/adapters/cache/snapshots.ts`
- [x] Fixture builders from the table above — `test/fixtures/`
- [x] Repository tests on in-memory SQLite with the promoted migrations — `test/adapters/d1/`

## Edge cases

| Case | Behaviour |
|---|---|
| Two Makers submit the same site at once | one insert wins; the other gets the already-launched outcome (AC-09) |
| Snapshot missing or dropped | the next request renders once from D1 and caches; concurrent requests may render twice, never serve a sealed snapshot after the reveal |
| `launch.stars_frozen` NULL | read as "not frozen yet"; listing reads show the last known value (AC-10); scoring never reads it |
| Result rows for a sealed day | none exist; repositories expose no method that lists results for an unrevealed day |

## Definition of Done

- [x] repository tests pass on the promoted migrations
- [x] a test proves the one-launch rule through the repository (AC-09)
- [x] a test proves frozen stars are stored per launch and are not read by any scoring query (AC-10)
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
