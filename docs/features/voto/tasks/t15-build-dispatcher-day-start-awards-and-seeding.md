---
id: T15
title: "Build the cron dispatcher, day start, reveal hand-off, awards and seeding jobs"
layer: "app"
deps: ["T6", "T8", "T9"]
blocks: ["T16"]
acs: ["AC-10", "AC-28"]
files_hint: ["src/jobs/dispatcher.ts", "src/jobs/job-run.ts", "src/jobs/day-start.ts", "src/jobs/reveal-handoff.ts", "src/jobs/awards.ts", "src/jobs/seed.ts", "src/jobs/events.ts", "test/jobs/"]
owner: "odykyi"
estimate: "8h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T15 — Build the cron dispatcher, day start, reveal hand-off, awards and seeding jobs

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T6 — Build the D1 repositories, snapshot cache and test fixtures, T8 — Build the guarded fetcher, login, Turnstile, mail and price-reader adapters, T9 — Build the reveal alarm: score the day, write results, correct a day · **Blocks:** T16 — Build the price check, mentions and badge re-check jobs · **Wave:** 6 (earliest wave this task can start in).
- **Lane:** own lane (`src/jobs/` dispatcher and these four jobs); T16 adds three more job modules registered by the T1 stubs.

## Why (user story)

> **As a** Maker
> **I want** a launch badge that says I am launching today and later shows my result and any awards
> **So that** my visitors can find and vote for my launch, and my result keeps working for me afterwards
>
> — `spec.md §4, US-09, verbatim` · full text: [spec.md](../spec.md)

The one 5-minute cron that starts the launch day, freezes Ranker stars, hands the reveal to the catalog, issues awards once and seeds unclaimed listings.

## Inlined context

> **Chosen:** One dispatcher every 5 minutes. It fits the account's trigger budget and keeps every run under the outside-call limit. The reveal itself runs in each day's Durable Object alarm (ADR-0003); the dispatcher only checks it finished and drops sealed snapshots.
>
> — `adr/0009-run-all-timed-work-from-one-cron-dispatcher-in-small-batches.md §Decision outcome, ADR-0009, verbatim` · full text: [0009-run-all-timed-work-from-one-cron-dispatcher-in-small-batches.md](../adr/0009-run-all-timed-work-from-one-cron-dispatcher-in-small-batches.md)

> **Chosen:** Seed from Ranker only. Order: Voto live, seed imported and checked, then Ranker drops website-only products and links each to its Voto listing.
>
> — `adr/0013-seed-voto-from-rankers-website-only-products-and-make-ranker-repo-only.md §Decision outcome, ADR-0013, verbatim` · full text: [0013-seed-voto-from-rankers-website-only-products-and-make-ranker-repo-only.md](../adr/0013-seed-voto-from-rankers-website-only-products-and-make-ranker-repo-only.md)

> ```text
> # T=scheduler, S=service, R=external-system Ranker, D=data-store catalog
>     Note over T,S: Trigger: first dispatcher tick after 00:00 PT
>     S->>S: check idempotency key per day, skip if done
>     S->>R: read total stars for today's launches that name a repo
>     alt stars read
>         S->>D: freezes stars for the day
>         Note over S,D: persists frozen stars per launch and day
>     else Ranker unavailable after 3 tries
>         S->>D: keeps the last known stars, logs the failure
>     end
>     S->>D: marks today's launches live, locks their listings
>     Note over S,D: persists launch state live, drops yesterday's sealed snapshots
>     opt seeding not finished
>         S->>R: read a batch of website-only products
>         S->>D: saves them as unclaimed listings, skipping known products
>         Note over S,D: persists unclaimed listings
>     end
> ```
>
> — `sad.md §6, «Cross-cutting: day start and seeding», abridged` · full text: [sad.md](../sad.md)

> ```text
> # M=user Maker, UI=ui, S=service, X=external-system maker site, D=data-store catalog, T=scheduler
>     T->>S: tick after a correction window closes
>     S->>S: check idempotency key per period, skip if issued
>     S->>D: issues day, week, month awards by final score, only periods with 10 or more launches
>     Note over S,D: persists awards with the date earned
>     Note over T,S: retry on the next tick if it fails, awards are never issued twice
> ```
>
> — `sad.md §6, «US-09: Launch badge and awards, award steps», abridged` · full text: [sad.md](../sad.md)

> - **Ordering:**
>   - `day.started` runs before any other job of that day.
>   - `day.revealed` runs before `day.finalized`.
> - **Budget:** at most 40 outside calls per tick, shared by all handlers. When the budget runs out, mentions are dropped first, then price checks; day jobs are never dropped.
>
> — `contracts/events.md §Channel dispatcher, Ordering, Budget, abridged` · full text: [events.md](../contracts/events.md)

> **Events handled here:** `day.started.v1` (idempotency `job_run (day_start, <day>)`; Ranker unavailable → 3 tries then keep last known stars, going live never waits on stars), `day.revealed.v1` (`job_run (reveal_handoff, <day>)`; the dispatcher checks every tick until the day is scored, re-arms the alarm at 01:00 PT, dead after 12 ticks and alerts the owner), `day.finalized.v1` (`job_run (awards, <day>)` plus UNIQUE award keys; retried every tick without limit), `catalog.seed_batch.v1` (cursor in `job_run`; dead after 3 failures and an owner alert).
>
> — `contracts/events.md §Events, day.started, day.revealed, day.finalized, catalog.seed_batch, abridged` · full text: [events.md](../contracts/events.md)

> | Time | Every rule uses the Pacific Time calendar day (America/Los_Angeles, daylight saving included); shown with the reader's local time beside it | `domain/launch` |
>
> — `sad.md §8, Time, verbatim` · full text: [sad.md](../sad.md)

> | Free plan daily request limit (100,000) caps growth; a viral launch could exhaust it and take voting down for the rest of the PT day | High | Accepted by owner (spec §6 targets lowered to fit). Static Assets for everything static, cached snapshots, alerts at 80,000, shed non-essential requests first | odykyi |
>
> — `sad.md §11, RISK daily request limit, verbatim` · full text: [sad.md](../sad.md)

> **Alerts** sent to the owner by email from the dispatcher: reveal not finished 15 minutes after 24:00 PT; requests over 80,000 by 18:00 PT; D1 reads over 4 million in a day.
>
> — `sad.md §7, Monitoring, Alerts, abridged` · full text: [sad.md](../sad.md)

**OQ-API-1 (open, not resolved here):** the reveal hand-off retry (re-arm at 01:00 PT) is in `events.md` but not in `sad.md` §6. Build it from `events.md`.
>
> — `contracts/api-sync-report.md §Notes for later stages, OQ-API-1, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Also writes `launch.state`, `launch.stars_frozen`, `launch_day.stars_frozen_at`, `launch_day.revealed_at`, `launch_day.final_at`, and inserts seeded `listing` rows (`origin = seed`, `maker_id` NULL). Housekeeping deletes expired claim codes and `job_run` rows older than 90 days. No schema change.

- `launch_day` — `day` TEXT PK; `state` TEXT NOT NULL DEFAULT `scheduled`, CHECK in (`scheduled`, `live`, `revealed`, `final`); `launch_count` INTEGER NOT NULL DEFAULT 0; `stars_frozen_at` INTEGER; `revealed_at` INTEGER; `corrected_at`, `correction_note` INTEGER, TEXT; `final_at` INTEGER; `created_at`, `updated_at` INTEGER NOT NULL.
- `award` — `id` TEXT PK; `period_kind` TEXT NOT NULL, CHECK in (`day`, `week`, `month`); `period_key` TEXT NOT NULL; `place` INTEGER NOT NULL, 1–3; `launch_id` TEXT NOT NULL, FK → `launch(id)`; `issued_at` INTEGER NOT NULL.
- `job_run` — `id` TEXT PK; `job` TEXT NOT NULL, CHECK in (`day_start`, `stars_freeze`, `awards`, `price_check`, `mentions`, `seed`, `badge_recheck`, `reveal_handoff`); `run_key` TEXT NOT NULL, UNIQUE with `job`; `state` TEXT NOT NULL, CHECK in (`running`, `done`, `failed`, `dead`); `attempts` INTEGER NOT NULL DEFAULT 0; `cursor` TEXT; `last_error` TEXT; `created_at`, `updated_at` INTEGER NOT NULL.

— `data-model.md §Entities and Indexes, launch_day, award, job_run, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-10 — cross-context

> **Given** a Maker names a source repo that Flisk Ranker tracks
> **When** the listing is shown
> **Then** the listing shows the repo's total Ranker stars as they stood at 00:01 PT on the launch day, unchanged until the reveal, and the launch's score and rank are the same as they would be without the repo
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-28 — domain invariant

> **Given** a day, week or month of launches has ended
> **When** awards for it are issued
> **Then** awards go only by score after the correction window, only for a period that had at least 10 launches, and each award carries the date it was earned
>
> — `spec.md §5, AC-28, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] Dispatcher: on each tick build the due list from D1 state (days, listings due, failed `job_run` rows), run handlers one after another, share one outside-call budget of 40, drop mentions first then price checks when it runs out; day jobs never dropped — `src/jobs/dispatcher.ts`
- [x] `job_run` helper: claim a (`job`, `run_key`), mark `running`/`done`/`failed`/`dead`, count attempts, store `last_error` and `cursor` — `src/jobs/job-run.ts`
- [x] `day-start`: first tick after 00:00 PT; set `scheduled` launches live, set the day live (locks listings), read Ranker stars for launches that name a repo (3 tries, then keep the last known value), drop yesterday's sealed snapshots — `src/jobs/day-start.ts`
- [x] `reveal-handoff`: when the Day votes object reports `scored`, set `launch_day.state = revealed` and `revealed_at`, set launches `revealed`, drop sealed board, listing and badge snapshots; re-arm the alarm at 01:00 PT if still unscored; after 12 ticks mark `dead` and alert — `src/jobs/reveal-handoff.ts`
- [x] `awards`: on the first tick after `revealed_at` plus 3 days set the day `final`, issue day awards when the day had 10 or more launches, week and month awards when their last day is final and the period had 10 or more launches, drop winners' badge snapshots; insert is idempotent through the unique key — `src/jobs/awards.ts`
- [x] `seed`: read a batch of 20 Ranker website-only products, insert unknown product keys as unclaimed listings, store the next cursor — `src/jobs/seed.ts`
- [x] Housekeeping each tick: delete expired claim codes and old job rows; owner alert helper with the three alert rules above
- [x] Tests with a fake clock: a missed tick is repaired by the next one; every job rerun with the same key does nothing

## Edge cases

| Case | Behaviour |
|---|---|
| Tick dies mid-run | the next tick picks the same job up; idempotency keys make a rerun a no-op |
| Ranker down at day start | launch still goes live; stars keep their last value; retried up to 3 times on later ticks (AC-10) |
| Alarm has not scored by 01:00 PT | dispatcher re-arms it; after 12 ticks `dead` + owner email; the board stays sealed |
| Period with fewer than 10 launches | no award for that period (AC-28) |
| Award run twice | UNIQUE (`period_kind`, `period_key`, `place`) blocks the second; no duplicate |
| Outside-call budget empty | mentions are dropped first, then price checks; day jobs still run |
| Seeding fails 3 times | `dead` + owner alert; nothing else waits on seeding |

## Definition of Done

- [x] tests with a fake clock and fakes pass for each job, including reruns
- [x] frozen stars are written once at day start and read by the listing, never by scoring (AC-10)
- [x] awards are issued only after the correction window, only for periods with 10 or more launches, each with its date (AC-28)
- [x] the three alert rules fire in tests
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
