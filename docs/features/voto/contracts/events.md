---
status: Draft
owner: "odykyi"
reviewers: ["Backend Lead"]
updated_at: "2026-11-29"
feature_size: L
---

# Events — voto

Voto has **no message bus** (ADR-0001, ADR-0009: one Worker on the free plan). Its async work is timed jobs started by the single 5-minute cron dispatcher, plus the Day votes object's alarm. This document is the contract for those jobs. Each job below is a published fact that its handler acts on. They are derived from the async flows in `sad.md` §6 (US-07, US-09, US-10, day start and seeding) and from critical flow 2 (the reveal).

## Channel: `dispatcher` (cron, every 5 minutes)

- **Producer:** the `scheduled` entry in `worker.ts`. Each tick builds the list of due jobs from D1 state: launch days, listings due for a check, and failed `job_run` rows.
- **Consumers:** the handlers in `jobs/`, which run one after another inside the tick.
- **Delivery:** at least once. A tick can die mid-run, and the next tick picks the same job up again.
- **Ordering:**
  - `day.started` runs before any other job of that day.
  - `day.revealed` runs before `day.finalized`.
  - The rest have no order.
- **Budget:** at most 40 outside calls per tick, shared by all handlers. When the budget runs out, mentions are dropped first, then price checks; day jobs are never dropped.

## Channel: `day-votes-alarm` (Durable Object alarm, one per launch day)

- **Producer:** the Day votes object, which arms its own alarms:
  - 22:00 PT, to lock the votes;
  - after 24:00 PT, to score the day;
  - 30 days after the day, to delete its votes.
- **Consumers:** the same object. It writes the results to D1, then raises `day.revealed`.
- **Delivery:** at least once. A failed alarm is retried by the platform with backoff.

## Envelope

Every job carries the same envelope. It is passed to the handler in memory, and its key is stored in `job_run`. It is never sent over the network.

```json
{
  "event_id": "<uuid v7>",
  "event_type": "<module>.<action>",
  "version": 1,
  "occurred_at": "<iso8601>",
  "run_key": "<job_run.run_key>",
  "data": { }
}
```

- **Required fields:** `event_id`, `event_type`, `version`, `occurred_at`, `run_key`, `data`.
- **Backwards-compat policy:** changes are additive only. Removing or renaming a field makes a new version, and handlers ignore unknown fields.

## Event: `day.started.v1`

```json
{ "event_type": "day.started", "version": 1, "run_key": "2026-12-10",
  "data": { "day": "2026-12-10" } }
```

- **Origin:** sad.md §6 "Cross-cutting: day start and seeding".
- **Handler:** `jobs/day-start`. It does these in order:
  1. Sets `launch.state = live` for the day's `scheduled` launches.
  2. Sets `launch_day.state = live`, which locks the listings.
  3. Reads Ranker stars into `launch.stars_frozen` and sets `launch_day.stars_frozen_at`.
  4. Drops the previous day's sealed snapshots.
- **Fields:**
  - `day` → `launch_day.day`
- **Idempotency key:** `job_run (day_start, <day>)`.
- **Retry:** if Ranker is unavailable, stars are retried on each next tick, up to 3 tries.
- **Dead letter:** after 3 tries the job keeps the last known stars and records `job_run.state = dead` with the error. Going live never waits on stars.

## Event: `day.revealed.v1`

```json
{ "event_type": "day.revealed", "version": 1, "run_key": "2026-12-10",
  "data": { "day": "2026-12-10", "rules_version": "<opaque id>", "launch_count": 42 } }
```

- **Origin:** sad.md §6 critical flow 2 (reveal), raised by the Day votes alarm after it writes `launch_result` rows.
- **Handler:** `jobs/reveal-handoff`. It sets `launch_day.state = revealed` and `revealed_at`, sets `launch.state = revealed`, and drops the sealed board, listing and badge snapshots for the day.
- **Fields:**
  - `rules_version` → `launch_result.rules_version`
  - `launch_count` → `launch_day.launch_count`
- **Idempotency key:** `job_run (reveal_handoff, <day>)`.
- **Retry:**
  - The dispatcher checks every tick until `day_state.state = scored` in the Day votes object.
  - If the alarm has not scored the day by 01:00 PT, the dispatcher re-arms it.
- **Dead letter:** if the day is still unscored after 12 ticks (1 hour), the job is marked `dead` and an owner alert is sent by email (ADR-0012). The board then stays sealed, and that is the safe failure.

## Event: `day.finalized.v1`

```json
{ "event_type": "day.finalized", "version": 1, "run_key": "2026-12-10",
  "data": { "day": "2026-12-10" } }
```

- **Origin:** sad.md §6 "US-09: Launch badge and awards". It fires on the first tick after `revealed_at` plus 3 days.
- **Handler:** `jobs/awards`. It does these in order:
  1. Sets `launch_day.state = final` and `final_at`.
  2. Issues the day award when `launch_count` is 10 or more.
  3. Issues the week and month awards once the last day of that period is final, and only if the period had 10 or more launches.
  4. Drops the badge snapshots of the winners.
- **Fields:**
  - `award.period_kind`, `award.period_key`, `award.place`, `award.launch_id`
- **Idempotency key:**
  - `job_run (awards, <day>)`;
  - UNIQUE (`period_kind`, `period_key`, `place`), so an award is never issued twice.
- **Retry:** on the next tick, with no limit. It is cheap and has no outside calls.
- **Dead letter:** none needed. A failed run is retried, and its row stays `failed` with `last_error`.

## Event: `listing.price_check_due.v1`

```json
{ "event_type": "listing.price_check_due", "version": 1, "run_key": "<listing_id>:2026-W50",
  "data": { "listing_id": "<uuid>", "pricing_url": "https://example.test/pricing", "week": "2026-W50" } }
```

- **Origin:** sad.md §6 "US-07: Weekly price check".
- **Handler:** `jobs/price-check`. It fetches the page through the guarded fetcher and reads it from structured data first, then Workers AI. It then:
  1. Writes a `price_check` row.
  2. Updates `listing.price_status`, `price_changed_on`, `last_price_check_at` and `failed_price_reads`.
  3. On `changed`, creates a `price_changed` notice and emails the Maker.
- **Fields:**
  - `listing_id`, `pricing_url` → `listing`
  - `week` → `price_check.week`
- **Idempotency key:** UNIQUE `price_check (listing_id, week)`.
- **Retry:** 2 reads, on later ticks with backoff.
- **Dead letter:** after 2 failed reads, `listing.price_status = not_checked` is shown on the listing until the next good read.

## Event: `listing.mentions_due.v1`

```json
{ "event_type": "listing.mentions_due", "version": 1, "run_key": "<listing_id>:2026-12-10T15",
  "data": { "listing_id": "<uuid>", "name": "Test Product", "website_url": "https://example.test", "slot": "2026-12-10T15" } }
```

- **Origin:** sad.md §6 "US-10: Mentions".
- **Schedule:**
  - The slot is hourly for launches live today or in the past 7 days.
  - It is weekly (`YYYY-Www`) for all other listings.
- **Handler:** `jobs/mentions`. It searches the discussion sites and inserts the new `mention` rows. Rows already saved are skipped by UNIQUE (`listing_id`, `url`).
- **Idempotency key:** `job_run (mentions, <listing_id>:<slot>)`.
- **Retry:** on the next tick with backoff. This job is dropped first when the budget is tight.
- **Dead letter:** a source that fails 3 times in a row is marked `dead` for that slot, and the listing keeps its older mentions.

## Event: `catalog.seed_batch.v1`

```json
{ "event_type": "catalog.seed_batch", "version": 1, "run_key": "seed",
  "data": { "cursor": "<Ranker cursor or null>", "batch_size": 20 } }
```

- **Origin:** sad.md §6 "Cross-cutting: day start and seeding", ADR-0013.
- **Handler:** `jobs/seed`. It reads a batch of Ranker's website-only products. Each new `product_key` is inserted as a `listing` with `origin = seed` and `maker_id = NULL`, and known keys are skipped. The handler then stores the next cursor in `job_run.cursor`.
- **Idempotency key:**
  - one `job_run (seed, seed)` row that holds the cursor;
  - UNIQUE `listing.product_key`.
- **Retry:** on the next tick, from the stored cursor.
- **Dead letter:** after 3 failures in a row the job is marked `dead` and an owner alert is sent. Seeding is optional, so nothing else waits on it.

## Event: `listing.badge_recheck_due.v1`

```json
{ "event_type": "listing.badge_recheck_due", "version": 1, "run_key": "<listing_id>:2026-W50",
  "data": { "listing_id": "<uuid>", "website_url": "https://example.test" } }
```

- **Origin:** SAD §5 timed jobs ("scheduled badge re-checks"). AC-27 says a listing is verified because the badge is on its site.
- **Handler:** `jobs/badge-recheck`. If the badge is gone, it sets `listing.badge_verified_at = NULL`.
- **Idempotency key:** `job_run (badge_recheck, <listing_id>:<week>)`.
- **Retry:** 2 tries on later ticks.
- **Dead letter:** after 2 failed reads the job leaves `badge_verified_at` unchanged. A site being down is not proof that the badge was removed.

## Idempotency and retry (summary)

- **Idempotency:** handlers dedupe on `job_run (job, run_key)` or on the natural UNIQUE key named above. A redelivery with the same `run_key` does nothing.
- **Retry:** each handler's own limit, applied on later ticks with backoff. No handler waits inside a tick.
- **Dead letter:** `job_run.state = dead`, with the error in `last_error`. The owner reads these in the job log, and alerts go out only for the day jobs and seeding.

## Schema registry

- **Registry:** this file plus the TypeScript types in `src/jobs/events.ts`, created by `implement`.
- **Validator:** none in the repo yet. `implement` picks one when it wires the jobs.
