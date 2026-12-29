---
status: Draft
owner: "odykyi"
reviewers: ["Backend Lead"]
updated_at: "2026-11-29"
feature_size: "L"
---

# Data model — voto

Two stores, both SQLite and both on the Cloudflare free plan (SAD §5, ADR-0003, ADR-0008):

- **Catalog (D1)** — accounts, listings, launches, results, awards, moderation and the job log. 14 tables.
- **Day votes (Durable Object, SQLite storage, one database per launch day)** — the votes and their signals. Nothing else reads them before the reveal. They are deleted 30 days after the day.

**Conventions (greenfield, confirmed with the owner):**
- **Ids:** `TEXT` UUID v7, made in the app (SAD §8 IDs). A launch day is keyed by its Pacific Time date.
- **Times:** `INTEGER` epoch milliseconds. Pacific Time calendar days are `TEXT 'YYYY-MM-DD'`, weeks `'YYYY-Www'` and months `'YYYY-MM'`.
- **Money:** `INTEGER` minor units plus an ISO 4217 `currency`.
- **Audit:** `created_at` and `updated_at` on every mutable table, and `created_at` only on append-only rows.
- **Deletes:** states, not deletes. Rejected, pulled, banned and lifted are states. Hard deletes happen only for these:
  - a taken-back vote
  - Day votes data after 30 days
  - expired claim codes
  - old job log rows
- **Constraints:** `CHECK` for enums, ranges and cross-column rules, on top of the same checks in `domain/`.
- **Lists:** JSON in `TEXT`, used only for lists that are never queried (`platforms`, `found`, `signals`).

## ER diagram

```mermaid
erDiagram
    account ||--o{ notice : receives
    account ||--o{ listing : makes
    account ||--o{ claim : starts
    account ||--o{ launch : makes
    account ||--o{ ban : "is banned by"
    account ||--o{ mod_case : opens
    listing ||--o{ listing_plan : prices
    listing ||--o{ price_check : "is checked by"
    listing ||--o{ mention : "is named in"
    listing ||--o{ claim : "is claimed by"
    listing ||--o{ launch : "launches as"
    listing ||--o{ mod_case : "is reviewed in"
    launch_day ||--o{ launch : holds
    launch_day ||--o{ launch_result : ranks
    launch ||--o| launch_result : "scores as"
    launch ||--o{ award : wins
    launch ||--o{ mod_case : "is reviewed in"
    mod_case ||--o| ban : decides
    launch ||--o{ ban : "is pulled by"
    account {
        text id PK
        text provider
        text provider_user_id
        integer provider_created_at
        text state
    }
    listing {
        text id PK
        text product_key UK
        text maker_id FK
        text origin
        text pricing_model
        text price_status
    }
    listing_plan {
        text id PK
        text listing_id FK
        integer amount_minor
        text currency
    }
    price_check {
        text id PK
        text listing_id FK
        text week
        text outcome
    }
    mention {
        text id PK
        text listing_id FK
        text url
        integer posted_at
    }
    claim {
        text id PK
        text listing_id FK
        text account_id FK
        text code UK
        text state
    }
    notice {
        text id PK
        text account_id FK
        text kind
        integer read_at
    }
    launch_day {
        text day PK
        text state
        integer revealed_at
        integer final_at
    }
    launch {
        text id PK
        text listing_id FK
        text maker_id FK
        text day FK
        text state
        integer stars_frozen
    }
    launch_result {
        text launch_id PK
        text day FK
        integer rank
        integer score
        integer votes_received
    }
    award {
        text id PK
        text period_kind
        text period_key
        integer place
        text launch_id FK
    }
    mod_case {
        text id PK
        text kind
        text state
        text listing_id FK
        text launch_id FK
        text decision
    }
    ban {
        text id PK
        text account_id FK
        text case_id FK
        text launch_id FK
        text evidence
    }
```

The job log, `job_run`, is standalone and has no relations. The Day votes tables (`day_state`, `vote`, `vote_score`) are in a separate database, one per day. They refer to `account.id` and `launch.id` by value only, because no foreign key can cross stores.

## Entities

### Aggregate: account (root)

#### `account`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | UUID v7 |
| `provider` | TEXT | NOT NULL, CHECK in (`github`, `google`) | from the Flisk Login token |
| `provider_user_id` | TEXT | NOT NULL, UNIQUE with `provider` | |
| `provider_created_at` | INTEGER | NOT NULL | provider account age, a trust input (ADR-0007) |
| `display_name` | TEXT | NOT NULL | personal data |
| `avatar_url` | TEXT | | |
| `email` | TEXT | | personal data, used only for the ADR-0012 notices, never shown |
| `active_days` | INTEGER | NOT NULL DEFAULT 0, ≥ 0 | count of PT days with real activity, a trust input |
| `last_active_on` | TEXT | | PT day, so `active_days` counts once per day |
| `state` | TEXT | NOT NULL DEFAULT `active`, CHECK in (`active`, `banned`) | checked at sign-in |
| `created_at`, `updated_at` | INTEGER | NOT NULL | |

**Access patterns:** sign-in looks up by (`provider`, `provider_user_id`) through the unique key.

Moderators are an allow-list in config (SAD §8), so there is no role column.

#### `notice`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | |
| `account_id` | TEXT | NOT NULL, FK → `account(id)` | |
| `kind` | TEXT | NOT NULL, CHECK in (`ban`, `rejection`, `price_changed`, `appeal_outcome`, `report_outcome`, `claimed`) | SCR-14 account notice |
| `subject_id` | TEXT | | the listing, launch or case it is about |
| `body` | TEXT | NOT NULL | plain-language message |
| `emailed_at` | INTEGER | | set when the email service accepted it |
| `read_at` | INTEGER | | |
| `created_at` | INTEGER | NOT NULL | append-only |

**Access patterns:** unread notices for the signed-in account, newest first → `idx_notice_account_unread`.

### Aggregate: listing (root)

#### `listing`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | |
| `product_key` | TEXT | NOT NULL, UNIQUE | the normalized website host, or the app store page when there is no website (AC-09) |
| `app_store_key` | TEXT | UNIQUE when set (`uq_listing_app_store_key`) | the normalized app store page, set whenever one is given, whatever the website is; a product is known by both keys (migration 16, review 33) |
| `maker_id` | TEXT | FK → `account(id)` | NULL means unclaimed |
| `origin` | TEXT | NOT NULL, CHECK in (`maker`, `seed`) | a `maker` listing must have `maker_id` |
| `name` | TEXT | NOT NULL, 1–60 chars | <!-- TBD: the spec sets no name limit; 60 is a placeholder --> |
| `tagline` | TEXT | NOT NULL, 1–70 chars; optional for the Maker: a listing without one stores its name here, read back as no tagline | AC-07, AC-08 |
| `website_url`, `app_store_url` | TEXT | at least one NOT NULL | |
| `logo_url` | TEXT | | |
| `picture_url` | TEXT | | a wide picture of the product (migration 18) |
| `description` | TEXT | | "What it does", at most 600 characters (migration 18) |
| `category` | TEXT | NOT NULL | <!-- TBD: fixed list or free text; not decided in the spec --> |
| `kind` | TEXT | NOT NULL, CHECK in (`software`, `app`, `hardware`, `service`) | |
| `platforms` | TEXT | NOT NULL DEFAULT `'[]'` | JSON array, never queried |
| `pricing_model` | TEXT | NOT NULL, CHECK in (`free`, `freemium`, `subscription`, `one_time`, `quote`) | a paid model needs at least one `listing_plan` row, enforced in the domain (AC-08) |
| `free_trial_days` | INTEGER | NULL or > 0 | |
| `offer_text`, `offer_ends_on` | TEXT | an offer needs an end day | AC-08; an offer past its PT end day is hidden at render (AC-20) |
| `pricing_url`, `refunds`, `source_repo` | TEXT | | `source_repo` links to Ranker stars (AC-10) |
| `badge_verified_at` | INTEGER | | set when the badge was found (AC-27) |
| `price_status` | TEXT | NOT NULL DEFAULT `unchecked`, CHECK in (`unchecked`, `ok`, `changed`, `not_checked`) | AC-19 |
| `price_changed_on` | TEXT | | PT day the change was seen |
| `last_price_check_at` | INTEGER | | |
| `failed_price_reads` | INTEGER | NOT NULL DEFAULT 0 | becomes `not_checked` at 2 |
| `created_at`, `updated_at` | INTEGER | NOT NULL | |

**Access patterns:**
- Find a product by `product_key` (submit, import, seed) through the unique key.
- My listings → `idx_listing_maker`.
- Listings due for a price check → `idx_listing_price_due`.

#### `listing_plan`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | |
| `listing_id` | TEXT | NOT NULL, FK → `listing(id)` | |
| `name` | TEXT | NOT NULL, 1–40 chars | <!-- TBD: limit is a placeholder --> |
| `amount_minor` | INTEGER | NOT NULL, ≥ 0 | |
| `currency` | TEXT | NOT NULL, 3 chars | ISO 4217 |
| `billing_period` | TEXT | NOT NULL, CHECK in (`once`, `month`, `year`) | |
| `position` | INTEGER | NOT NULL DEFAULT 0 | display order |
| `created_at`, `updated_at` | INTEGER | NOT NULL | |

**Constraints:** UNIQUE (`listing_id`, `name`, `currency`): a price is per plan and per currency. Its leading column serves the FK.

#### `price_check`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | |
| `listing_id` | TEXT | NOT NULL, FK → `listing(id)` | |
| `week` | TEXT | NOT NULL | ISO week, so the job's key is (`listing_id`, `week`) |
| `outcome` | TEXT | NOT NULL, CHECK in (`match`, `changed`, `failed`) | |
| `source` | TEXT | CHECK in (`structured`, `ai`) | ADR-0010 |
| `found` | TEXT | | JSON plans found, shown beside the Maker's price |
| `checked_at` | INTEGER | NOT NULL | append-only |

**Constraints:** UNIQUE (`listing_id`, `week`) is the idempotency key from the US-07 flow.

#### `mention`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | |
| `listing_id` | TEXT | NOT NULL, FK → `listing(id)` | |
| `source` | TEXT | NOT NULL | discussion site |
| `author` | TEXT | | public handle as posted |
| `title` | TEXT | | |
| `url` | TEXT | NOT NULL, UNIQUE with `listing_id` | dedup, so saving skips mentions already stored |
| `posted_at` | INTEGER | NOT NULL | |
| `created_at` | INTEGER | NOT NULL | append-only |

**Access patterns:** a listing's mentions, newest first → `idx_mention_listing_posted`.

#### `claim`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | |
| `listing_id` | TEXT | NOT NULL, FK → `listing(id)` | |
| `account_id` | TEXT | NOT NULL, FK → `account(id)` | |
| `code` | TEXT | NOT NULL, UNIQUE | random claim code placed on the site |
| `state` | TEXT | NOT NULL DEFAULT `pending`, CHECK in (`pending`, `claimed`, `expired`) | |
| `checked_at`, `claimed_at` | INTEGER | | |
| `created_at`, `updated_at` | INTEGER | NOT NULL | |

**Access patterns:**
- Pending claims of a listing (check claim) → `idx_claim_listing_state`.
- A person's claims → `idx_claim_account`.

### Aggregate: launch_day (root)

#### `launch_day`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `day` | TEXT | PK | PT date. Created on the first submit for that day (insert or ignore). |
| `state` | TEXT | NOT NULL DEFAULT `scheduled`, CHECK in (`scheduled`, `live`, `revealed`, `final`) | `final` after the 3-day correction window |
| `launch_count` | INTEGER | NOT NULL DEFAULT 0 | award threshold of 10 or more (AC-28) |
| `stars_frozen_at` | INTEGER | | day start job |
| `revealed_at` | INTEGER | | set from the Day votes alarm |
| `corrected_at`, `correction_note` | INTEGER, TEXT | | AC-22, shown to Visitors |
| `final_at` | INTEGER | | |
| `created_at`, `updated_at` | INTEGER | NOT NULL | |

**Access patterns:** days whose correction window closed and need awards or finalizing → `idx_launch_day_by_state`.

#### `award`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | |
| `period_kind` | TEXT | NOT NULL, CHECK in (`day`, `week`, `month`) | |
| `period_key` | TEXT | NOT NULL | `YYYY-MM-DD`, `YYYY-Www`, `YYYY-MM` |
| `place` | INTEGER | NOT NULL, 1–3 | <!-- TBD: how many places per award; 3 is a placeholder --> |
| `launch_id` | TEXT | NOT NULL, FK → `launch(id)` | |
| `issued_at` | INTEGER | NOT NULL | append-only |

**Constraints:** UNIQUE (`period_kind`, `period_key`, `place`), so awards are never issued twice (US-09 flow).
**Access patterns:** a launch's awards for its listing and badge → `idx_award_launch`.

### Aggregate: launch (root)

#### `launch`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | also the id the Day votes object stores |
| `listing_id` | TEXT | NOT NULL, FK → `listing(id)` | |
| `maker_id` | TEXT | NOT NULL, FK → `account(id)` | the Maker at submit time; the self-vote check uses it |
| `day` | TEXT | NOT NULL, FK → `launch_day(day)` | |
| `state` | TEXT | NOT NULL, CHECK in (`flagged`, `scheduled`, `rejected`, `live`, `revealed`, `pulled`) | `pulled` means banned and removed from results; an upheld appeal sets it back to `revealed` |
| `is_relaunch` | INTEGER | NOT NULL DEFAULT 0, 0 or 1 | set only when a Moderator approved a relaunch |
| `spam_reason`, `reject_reason` | TEXT | | AC-11, AC-11b |
| `stars_frozen` | INTEGER | NULL or ≥ 0 | Ranker stars at 00:01 PT (AC-10); never read by scoring |
| `created_at`, `updated_at` | INTEGER | NOT NULL | |

**Constraints:** partial UNIQUE (`listing_id`) where `is_relaunch = 0` and the state is not `rejected` or `pulled`. This is the one-launch rule (AC-09). A rejected launch can be fixed and sent again (AC-11b).

**Access patterns:**
- The board and day start, today's live launches → `idx_launch_day_state`.
- My launches → `idx_launch_maker`.
- A listing's launches → `idx_launch_listing`.

#### `launch_result`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `launch_id` | TEXT | PK, FK → `launch(id)` | one result per launch |
| `day` | TEXT | NOT NULL, FK → `launch_day(day)` | |
| `rank` | INTEGER | NULL or ≥ 1 | NULL while pulled; ranks are rewritten on pull, restore and correction <!-- TBD: tie rank, spec §8 --> |
| `score` | INTEGER | NOT NULL, ≥ 0 | **Deviation (review lap 2, R21):** the score is a decimal number (a vote weighs 0 to 1), and the column keeps its INTEGER affinity from migration 10. SQLite keeps a value with a fraction as it is in a column with INTEGER affinity (it only turns a whole-valued real into an integer), so the stored value is not rounded; ranks and awards compare the full value. "Whole number" in AC-12 is read as "no rounding"; the column does not enforce an integer. |
| `votes_received` | INTEGER | NOT NULL, ≥ 0 | Maker and Moderator only (AC-15, AC-16) |
| `nc_automated`, `nc_coordinated`, `nc_low_trust` | INTEGER | NOT NULL DEFAULT 0, ≥ 0 | not-counted votes' worth by reason; self-votes are in none (AC-03b) |
| `rules_version` | TEXT | NOT NULL | which secret rule set scored it, never the rules themselves (ADR-0011) |
| `scored_at`, `updated_at` | INTEGER | NOT NULL | |

**Access patterns:** a day's results in rank order → `idx_launch_result_day_rank`.

Results are written only by the Day votes alarm and by a correction, so a sealed day has no rows at all.

### Aggregate: mod_case (root)

#### `mod_case`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | |
| `kind` | TEXT | NOT NULL, CHECK in (`flagged_submission`, `report`, `appeal`, `relaunch_request`, `ban_review`) | |
| `state` | TEXT | NOT NULL DEFAULT `open`, CHECK in (`open`, `decided`) | a decided case needs a `decision` and `decided_by` |
| `listing_id` | TEXT | FK → `listing(id)` | |
| `launch_id` | TEXT | FK → `launch(id)` | |
| `opened_by` | TEXT | FK → `account(id)` | reporter, appellant or Maker; NULL for the spam check |
| `report_reason` | TEXT | CHECK in (`spam`, `wrong`, `organized_votes`) | required when `kind = 'report'` (AC-24) |
| `note` | TEXT | | |
| `decision` | TEXT | CHECK in (`approved`, `rejected`, `banned`, `upheld`, `dismissed`) | |
| `decision_reason` | TEXT | | sent to the Maker or reporter |
| `decided_by` | TEXT | FK → `account(id)` | Moderator |
| `decided_at` | INTEGER | | |
| `created_at`, `updated_at` | INTEGER | NOT NULL | |

**Access patterns:**
- The review queue, open cases by group, oldest first → `idx_mod_case_queue`.
- Cases for a listing or a launch → `idx_mod_case_listing` and `idx_mod_case_launch`.
- FK indexes `idx_mod_case_opened_by` and `idx_mod_case_decided_by`.

#### `ban`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | |
| `account_id` | TEXT | NOT NULL, FK → `account(id)` | |
| `case_id` | TEXT | NOT NULL, FK → `mod_case(id)` | |
| `launch_id` | TEXT | NOT NULL, FK → `launch(id)` | the launch pulled from results |
| `evidence` | TEXT | NOT NULL, not blank | AC-18: no ban without recorded evidence |
| `state` | TEXT | NOT NULL DEFAULT `active`, CHECK in (`active`, `lifted`) | lifted by an upheld appeal |
| `lifted_at` | INTEGER | | |
| `created_at`, `updated_at` | INTEGER | NOT NULL | |

**Access patterns:**
- Active ban for an account (sign-in, vote, submit) → `idx_ban_account_state`.
- FK indexes `idx_ban_case` and `idx_ban_launch`.

### Standalone: `job_run`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | |
| `job` | TEXT | NOT NULL, CHECK in (`day_start`, `stars_freeze`, `awards`, `price_check`, `mentions`, `seed`, `badge_recheck`, `reveal_handoff`, `seal_probe`) | `seal_probe` added by migration 15 (review 30): the probe's slice cursor and its alert dedupe live here |
| `run_key` | TEXT | NOT NULL, UNIQUE with `job` | idempotency key: day, period, or listing plus slot |
| `state` | TEXT | NOT NULL, CHECK in (`running`, `done`, `failed`, `dead`) | `dead` is the dead-letter state after the retry limit |
| `attempts` | INTEGER | NOT NULL DEFAULT 0 | |
| `cursor` | TEXT | | resume point for batched jobs such as seeding |
| `last_error` | TEXT | | |
| `created_at`, `updated_at` | INTEGER | NOT NULL | rows older than 90 days are deleted <!-- TBD: retention --> |

**Access patterns:**
- Skip a key that is already done, through the unique key.
- Failed runs to retry on the next tick → `idx_job_run_retry`.

### Standalone: `import_hit`

Added by migration 17 (review 47): one row per accepted import, to limit imports per person and for the whole site.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | TEXT | PK | |
| `account_id` | TEXT | NOT NULL | by value, no foreign key: the row is a counter, not a relation |
| `hit_at` | INTEGER | NOT NULL | rows older than 2 days are deleted by housekeeping |

**Access patterns:**
- Imports by one account in the last hour → `idx_import_hit_account` (`account_id`, `hit_at`).
- Imports by everybody in the last day → `idx_import_hit_time` (`hit_at`).

### Day votes store (one SQLite database per launch day, in the Durable Object)

#### `day_state`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | INTEGER | PK, = 1 | single row |
| `day` | TEXT | NOT NULL | PT date this object owns |
| `state` | TEXT | NOT NULL DEFAULT `open`, CHECK in (`open`, `locked`, `scored`) | `locked` at 22:00 PT (AC-05) |
| `scored_at` | INTEGER | | |
| `delete_after` | INTEGER | | day end plus 30 days; the alarm wipes the store |

#### `vote`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `voter_id` | TEXT | NOT NULL, PK with `launch_id` | one vote per Voter per launch (AC-04) |
| `launch_id` | TEXT | NOT NULL | |
| `cast_at` | INTEGER | NOT NULL | |
| `is_self` | INTEGER | NOT NULL DEFAULT 0, 0 or 1 | Maker voting for their own launch (AC-03b) |
| `turnstile_ok` | INTEGER | NOT NULL, 0 or 1 | ADR-0006 |
| `provider` | TEXT | NOT NULL, CHECK in (`github`, `google`) | |
| `provider_age_days`, `voto_active_days` | INTEGER | NOT NULL, ≥ 0 | trust inputs copied at vote time (ADR-0005) |
| `signals` | TEXT | NOT NULL DEFAULT `'{}'` | JSON, other signals; never returned before the reveal |

A take-back deletes the row (AC-03).

**Access patterns:** all votes of one launch, for scoring and for Moderator detail after the reveal → `idx_vote_launch`.

#### `vote_score`

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `launch_id` | TEXT | NOT NULL, PK with `voter_id` | |
| `voter_id` | TEXT | NOT NULL | |
| `trust` | REAL | NOT NULL, 0 to 1 | |
| `reason` | TEXT | NOT NULL, CHECK in (`counted`, `self`, `automated`, `coordinated`, `low_trust`) | one main reason per vote (AC-15) |
| `cluster_id` | TEXT | | coordinated group, shown to Moderators after the reveal (AC-21) |

Written by the reveal alarm and rewritten by a correction (AC-22). Read only after `day_state.state = 'scored'`.

## Indexes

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

## Test fixtures

No fixtures go in migrations. Builders in `test/fixtures/` (TypeScript, `bun test`), each returning a row with fixed ids and the `example.test` domain:

- `anAccount({ provider, ageDays, activeDays })` — `display_name: "Test User"`, `email: user-<id>@example.test`.
- `aListing({ origin, maker, pricingModel, plans })` — `product_key: <id>.example.test`.
- `aLaunch({ listing, day, state })` and `aLaunchDay({ day, state })`.
- `aVote({ voter, launch, turnstileOk, isSelf })` — for the Day votes store.
- `aCase({ kind, reason })`, `aBan({ evidence })`, `aClaim({ state })`.
- `aResult({ launch, score, notCounted })`.
