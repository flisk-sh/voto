---
id: T2
title: "Promote the 14 staged catalog migrations to the live D1 tree"
layer: "migration"
deps: ["T1"]
blocks: ["T6"]
acs: ["AC-09", "AC-18"]
files_hint: ["migrations/", "schema.sql", "docs/features/voto/migrations/01_*", "docs/features/voto/migrations/02_*", "docs/features/voto/migrations/03_*", "docs/features/voto/migrations/04_*", "docs/features/voto/migrations/05_*", "docs/features/voto/migrations/06_*", "docs/features/voto/migrations/07_*", "docs/features/voto/migrations/08_*", "docs/features/voto/migrations/09_*", "docs/features/voto/migrations/10_*", "docs/features/voto/migrations/11_*", "docs/features/voto/migrations/12_*", "docs/features/voto/migrations/13_*", "docs/features/voto/migrations/14_*", "test/migrations/"]
owner: "odykyi"
estimate: "5h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T2 — Promote the 14 staged catalog migrations to the live D1 tree

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T1 — Scaffold the Voto Worker, tooling, route table and error outcomes · **Blocks:** T6 — Build the D1 repositories, snapshot cache and test fixtures · **Wave:** 2 (earliest wave this task can start in).
- **Lane:** serialized migration lane — `layer: migration` tasks run one at a time; T7 promotes the separate Day votes database, not these tables.

## Why (user story)

> **As a** Maker
> **I want** to submit my product with its listing facts and pick a launch day
> **So that** it launches with honest buying information even if it has no source repo
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

Puts the schema that enforces "one launch per product" and "no ban without evidence" under the database itself, as the first of two lines of defence.

## Inlined context

> **Chosen:** D1 with cached snapshots. Pages and badges are rendered once per day and state and served from cache; D1 is read when a snapshot is missing or dropped.
>
> — `adr/0008-keep-the-catalog-in-d1-and-serve-reads-from-cached-snapshots.md §Decision outcome, ADR-0008, verbatim` · full text: [0008-keep-the-catalog-in-d1-and-serve-reads-from-cached-snapshots.md](../adr/0008-keep-the-catalog-in-d1-and-serve-reads-from-cached-snapshots.md)

> - **Ids:** `TEXT` UUID v7, made in the app (SAD §8 IDs). A launch day is keyed by its Pacific Time date.
>
> — `data-model.md §Conventions, Ids, verbatim` · full text: [data-model.md](../data-model.md)

> - **Times:** `INTEGER` epoch milliseconds. Pacific Time calendar days are `TEXT 'YYYY-MM-DD'`, weeks `'YYYY-Www'` and months `'YYYY-MM'`.
>
> — `data-model.md §Conventions, Times, verbatim` · full text: [data-model.md](../data-model.md)

> - **Deletes:** states, not deletes. Rejected, pulled, banned and lifted are states. Hard deletes happen only for these:
>
> — `data-model.md §Conventions, Deletes, verbatim` · full text: [data-model.md](../data-model.md)

> The staged pairs are the source of the SQL; this task promotes them unchanged into the live tree (`migrations/<NN>_*.up.sql` / `.down.sql`), then adds a `schema.sql` snapshot as in Flisk Ranker. The Day votes migration `dayvotes/01_create_day_votes.*` is **not** promoted here — T7 owns it.
>
> — `sad.md §2, Conventions, schema.sql plus migrations/, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Staged migration: `docs/features/voto/migrations/01_create_account.up.sql … 14_create_job_run.down.sql (14 up/down pairs)`.

- `account` — `id` TEXT PK; `provider` TEXT NOT NULL, CHECK in (`github`, `google`); `provider_user_id` TEXT NOT NULL, UNIQUE with `provider`; `provider_created_at` INTEGER NOT NULL; `display_name` TEXT NOT NULL; `avatar_url` TEXT; `email` TEXT; `active_days` INTEGER NOT NULL DEFAULT 0, ≥ 0; `last_active_on` TEXT; `state` TEXT NOT NULL DEFAULT `active`, CHECK in (`active`, `banned`); `created_at`, `updated_at` INTEGER NOT NULL.
- `notice` — `id` TEXT PK; `account_id` TEXT NOT NULL, FK → `account(id)`; `kind` TEXT NOT NULL, CHECK in (`ban`, `rejection`, `price_changed`, `appeal_outcome`, `report_outcome`, `claimed`); `subject_id` TEXT; `body` TEXT NOT NULL; `emailed_at` INTEGER; `read_at` INTEGER; `created_at` INTEGER NOT NULL.
- `listing` — `id` TEXT PK; `product_key` TEXT NOT NULL, UNIQUE; `maker_id` TEXT FK → `account(id)`; `origin` TEXT NOT NULL, CHECK in (`maker`, `seed`); `name` TEXT NOT NULL, 1–60 chars; `tagline` TEXT NOT NULL, 1–70 chars; `website_url`, `app_store_url` TEXT at least one NOT NULL; `logo_url` TEXT; `category` TEXT NOT NULL; `kind` TEXT NOT NULL, CHECK in (`software`, `app`, `hardware`, `service`); `platforms` TEXT NOT NULL DEFAULT `'[]'`; `pricing_model` TEXT NOT NULL, CHECK in (`free`, `freemium`, `subscription`, `one_time`, `quote`); `free_trial_days` INTEGER NULL or > 0; `offer_text`, `offer_ends_on` TEXT an offer needs an end day; `pricing_url`, `refunds`, `source_repo` TEXT; `badge_verified_at` INTEGER; `price_status` TEXT NOT NULL DEFAULT `unchecked`, CHECK in (`unchecked`, `ok`, `changed`, `not_checked`); `price_changed_on` TEXT; `last_price_check_at` INTEGER; `failed_price_reads` INTEGER NOT NULL DEFAULT 0; `created_at`, `updated_at` INTEGER NOT NULL.
- `listing_plan` — `id` TEXT PK; `listing_id` TEXT NOT NULL, FK → `listing(id)`; `name` TEXT NOT NULL, 1–40 chars; `amount_minor` INTEGER NOT NULL, ≥ 0; `currency` TEXT NOT NULL, 3 chars; `billing_period` TEXT NOT NULL, CHECK in (`once`, `month`, `year`); `position` INTEGER NOT NULL DEFAULT 0; `created_at`, `updated_at` INTEGER NOT NULL.
- `price_check` — `id` TEXT PK; `listing_id` TEXT NOT NULL, FK → `listing(id)`; `week` TEXT NOT NULL; `outcome` TEXT NOT NULL, CHECK in (`match`, `changed`, `failed`); `source` TEXT CHECK in (`structured`, `ai`); `found` TEXT; `checked_at` INTEGER NOT NULL.
- `mention` — `id` TEXT PK; `listing_id` TEXT NOT NULL, FK → `listing(id)`; `source` TEXT NOT NULL; `author` TEXT; `title` TEXT; `url` TEXT NOT NULL, UNIQUE with `listing_id`; `posted_at` INTEGER NOT NULL; `created_at` INTEGER NOT NULL.
- `claim` — `id` TEXT PK; `listing_id` TEXT NOT NULL, FK → `listing(id)`; `account_id` TEXT NOT NULL, FK → `account(id)`; `code` TEXT NOT NULL, UNIQUE; `state` TEXT NOT NULL DEFAULT `pending`, CHECK in (`pending`, `claimed`, `expired`); `checked_at`, `claimed_at` INTEGER; `created_at`, `updated_at` INTEGER NOT NULL.
- `launch_day` — `day` TEXT PK; `state` TEXT NOT NULL DEFAULT `scheduled`, CHECK in (`scheduled`, `live`, `revealed`, `final`); `launch_count` INTEGER NOT NULL DEFAULT 0; `stars_frozen_at` INTEGER; `revealed_at` INTEGER; `corrected_at`, `correction_note` INTEGER, TEXT; `final_at` INTEGER; `created_at`, `updated_at` INTEGER NOT NULL.
- `launch` — `id` TEXT PK; `listing_id` TEXT NOT NULL, FK → `listing(id)`; `maker_id` TEXT NOT NULL, FK → `account(id)`; `day` TEXT NOT NULL, FK → `launch_day(day)`; `state` TEXT NOT NULL, CHECK in (`flagged`, `scheduled`, `rejected`, `live`, `revealed`, `pulled`); `is_relaunch` INTEGER NOT NULL DEFAULT 0, 0 or 1; `spam_reason`, `reject_reason` TEXT; `stars_frozen` INTEGER NULL or ≥ 0; `created_at`, `updated_at` INTEGER NOT NULL.
- `launch_result` — `launch_id` TEXT PK, FK → `launch(id)`; `day` TEXT NOT NULL, FK → `launch_day(day)`; `rank` INTEGER NULL or ≥ 1; `score` INTEGER NOT NULL, ≥ 0; `votes_received` INTEGER NOT NULL, ≥ 0; `nc_automated`, `nc_coordinated`, `nc_low_trust` INTEGER NOT NULL DEFAULT 0, ≥ 0; `rules_version` TEXT NOT NULL; `scored_at`, `updated_at` INTEGER NOT NULL.
- `award` — `id` TEXT PK; `period_kind` TEXT NOT NULL, CHECK in (`day`, `week`, `month`); `period_key` TEXT NOT NULL; `place` INTEGER NOT NULL, 1–3; `launch_id` TEXT NOT NULL, FK → `launch(id)`; `issued_at` INTEGER NOT NULL.
- `mod_case` — `id` TEXT PK; `kind` TEXT NOT NULL, CHECK in (`flagged_submission`, `report`, `appeal`, `relaunch_request`, `ban_review`); `state` TEXT NOT NULL DEFAULT `open`, CHECK in (`open`, `decided`); `listing_id` TEXT FK → `listing(id)`; `launch_id` TEXT FK → `launch(id)`; `opened_by` TEXT FK → `account(id)`; `report_reason` TEXT CHECK in (`spam`, `wrong`, `organized_votes`); `note` TEXT; `decision` TEXT CHECK in (`approved`, `rejected`, `banned`, `upheld`, `dismissed`); `decision_reason` TEXT; `decided_by` TEXT FK → `account(id)`; `decided_at` INTEGER; `created_at`, `updated_at` INTEGER NOT NULL.
- `ban` — `id` TEXT PK; `account_id` TEXT NOT NULL, FK → `account(id)`; `case_id` TEXT NOT NULL, FK → `mod_case(id)`; `launch_id` TEXT NOT NULL, FK → `launch(id)`; `evidence` TEXT NOT NULL, not blank; `state` TEXT NOT NULL DEFAULT `active`, CHECK in (`active`, `lifted`); `lifted_at` INTEGER; `created_at`, `updated_at` INTEGER NOT NULL.
- `job_run` — `id` TEXT PK; `job` TEXT NOT NULL, CHECK in (`day_start`, `stars_freeze`, `awards`, `price_check`, `mentions`, `seed`, `badge_recheck`, `reveal_handoff`); `run_key` TEXT NOT NULL, UNIQUE with `job`; `state` TEXT NOT NULL, CHECK in (`running`, `done`, `failed`, `dead`); `attempts` INTEGER NOT NULL DEFAULT 0; `cursor` TEXT; `last_error` TEXT; `created_at`, `updated_at` INTEGER NOT NULL.

**Indexes and unique keys it relies on:**

| Index | Columns | Query it serves |
|---|---|---|
| `uq_launch_listing_once` | `launch` (`listing_id`), partial | AC-09 one launch per product |
| `idx_launch_day_state` | `launch` (`day`, `state`) | US-01 board snapshot, day start sets live |
| `award` unique | (`period_kind`, `period_key`, `place`) | US-09 awards issued once |
| `idx_ban_account_state` | `ban` (`account_id`, `state`) | sign-in, vote and submit refuse a banned account; FK |
| `job_run` unique | (`job`, `run_key`) | every async flow's idempotency check |

— `data-model.md §Entities and Indexes, account, notice, listing, listing_plan, price_check, mention, claim, launch_day, launch, launch_result, award, mod_case, ban, job_run, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-09 — domain invariant

> **Given** a product has already launched or is waiting to launch
> **When** any Maker, the same or another, submits a product with the same website or the same app store page
> **Then** the system blocks it, explains that a product launches once, and offers to ask a Moderator for a relaunch after a material change, or to claim the listing if it is unclaimed
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-18 — domain invariant

> **Given** a launch received many votes from automation or a coordinated group
> **When** a Moderator considers banning its Maker
> **Then** the system allows a ban only when the Moderator records evidence that the Maker organized the votes; the ban stops the account from signing in, voting and submitting, removes that launch from its day's results, and leaves the Maker's other listings in place; the Maker is told the ban and the reason by email and on their next visit and can appeal; an upheld appeal restores everything
>
> — `spec.md §5, AC-18, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] Copy each staged `NN_create_*.up.sql` / `.down.sql` pair to `migrations/` in order 01 to 14 without editing the SQL; if a staged file needs a change, change the staged file first and note it — `migrations/`
- [x] Generate `schema.sql` from the applied migrations — `schema.sql`
- [x] Write migration tests on in-memory SQLite (`bun:sqlite`): apply 01–14, assert each constraint below, apply the `.down.sql` files in reverse order and assert the schema is empty — `test/migrations/`
- [x] Assert the partial unique `uq_launch_listing_once`: a second non-relaunch launch for one listing fails; a rejected or pulled one does not block a new launch; a launch with `is_relaunch = 1` is allowed
- [x] Assert `ban.evidence` rejects a blank string (AC-18) and `job_run` rejects a duplicate (`job`, `run_key`)

## Edge cases

| Case | Behaviour |
|---|---|
| Second launch for a listing whose first launch is `scheduled`, `live`, `flagged` or `revealed` | insert fails on `uq_launch_listing_once` (the domain turns it into `product.already_launched`) |
| New launch for a listing whose earlier launch is `rejected` or `pulled` | insert succeeds (AC-11b: fix and send again) |
| Ban with empty or whitespace evidence | insert fails on the CHECK; no ban row exists |
| Award for the same period and place twice | insert fails on UNIQUE (`period_kind`, `period_key`, `place`) |
| Down migrations run out of order | tests only run them in reverse order; foreign keys block any other order |

## Definition of Done

- [x] every staged pair is present in `migrations/` byte for byte and applies to an empty D1 with `wrangler d1 migrations apply --local`
- [x] down migrations revert the schema to empty in reverse order (test)
- [x] the one-launch rule and the evidence CHECK are asserted by tests (AC-09, AC-18)
- [x] every Hard Rule inlined above still holds (no hard deletes added; ids and times conventions unchanged)
- [x] lint + typecheck clean
