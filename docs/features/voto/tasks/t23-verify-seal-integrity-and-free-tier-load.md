---
id: T23
title: "Verify the seal end to end, the daily seal probe, and the load and CPU budget"
layer: "tests"
deps: ["T16", "T17", "T18", "T19", "T20", "T21", "T22"]
blocks: ["T24"]
acs: ["AC-01", "AC-02", "AC-13", "AC-14", "AC-21"]
files_hint: ["test/e2e/", "test/load/", "src/jobs/seal-probe.ts", "scripts/seal-probe.ts"]
owner: "odykyi"
estimate: "8h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T23 — Verify the seal end to end, the daily seal probe, and the load and CPU budget

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T16 — Build the price check, mentions and badge re-check jobs, T17 — Build the board, day results and sign-in screens (SCR-01, SCR-02, SCR-04), T18 — Build the listing page and the report dialog (SCR-03, SCR-11), T19 — Build the paste-link and listing form screens (SCR-05, SCR-06), T20 — Build My launches, My launch results and the account notice (SCR-07, SCR-08, SCR-14), T21 — Build the launch badge and claim screens (SCR-09, SCR-10), T22 — Build the Moderator queue and case screens (SCR-12, SCR-13) · **Blocks:** T24 — Document the Ranker hand-over, the rollout order and the operator runbook · **Wave:** 8 (earliest wave this task can start in).
- **Lane:** own lane; last test task — it only reads the code of the others.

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

Proves across all surfaces that a sealed day leaks nothing, that a full 20,000-vote day reveals on time, and that the free-tier numbers hold.

## Inlined context

> | Seal | Before the reveal no route, loader, job or badge may read a tally; the Day votes object exposes no such operation | ADR-0003, ADR-0004 |
>
> — `sad.md §8, Seal, verbatim` · full text: [sad.md](../sad.md)

> | Seal integrity | 0 counts or ranks of a sealed day exposed through any page, feed, badge, export or response | automated test on every release plus a daily probe |
>
> — `spec.md §6, NFR Seal integrity, verbatim` · full text: [spec.md](../spec.md)

> - **How verify:** automated test on every release plus a daily probe (spec §6); a unit test that the Day votes object has no tally operation before close.
>
> — `sad.md §10, QG-1, verbatim` · full text: [sad.md](../sad.md)

> - Live counts or live ranks during a launch day for anyone, including Voto staff in the product's interface; seeing them would bring back the snowball.
>
> — `spec.md §3, non-goal, live counts, verbatim` · full text: [spec.md](../spec.md)

> | Throughput, votes | ≥ 50 votes per second in a burst of up to 5 minutes | load test before launch |
> | Reveal finished after a launch day ends | ≤ 15 min after 24:00 PT | reveal job start/finish log |
> | Latency p95, board and listing page load | ≤ 400 ms at the edge | real-user timing, weekly |
> | Latency p95, cast or take back a vote | ≤ 300 ms | server timing per request |
>
> — `spec.md §6, NFR Throughput, votes, Reveal finished after a launch day ends, Latency p95, board and listing page load, Latency p95, cast or take back a vote, verbatim` · full text: [spec.md](../spec.md)

> | 10 ms CPU per request is tight for React server rendering | High | Render once per snapshot and serve from cache; keep pages small; measure CPU p95 in the first week; fall back to static snapshots for the board | Tech Lead |
>
> — `sad.md §11, RISK 10 ms CPU, verbatim` · full text: [sad.md](../sad.md)

> | Free plan daily request limit (100,000) caps growth; a viral launch could exhaust it and take voting down for the rest of the PT day | High | Accepted by owner (spec §6 targets lowered to fit). Static Assets for everything static, cached snapshots, alerts at 80,000, shed non-essential requests first | odykyi |
>
> — `sad.md §11, RISK daily request limit, verbatim` · full text: [sad.md](../sad.md)

> | Reveal scoring of a busy day may exceed the Durable Object's allowance on the free plan | Medium | Score in chunks across alarm runs; reveal deadline 15 min leaves room for several runs; load test with 20,000 votes | Tech Lead |
>
> — `sad.md §11, RISK reveal allowance, verbatim` · full text: [sad.md](../sad.md)

> **Daily seal probe:** a job fetches every public page and badge of the sealed day and fails if any count or rank appears.
>
> — `sad.md §7, Monitoring, verbatim` · full text: [sad.md](../sad.md)

> | Trust rules are new and untested on real traffic; false positives punish honest newcomers | High | Trust-weighting instead of removal; correction window; appeals KPI in spec §7; tune thresholds without redeploying code | odykyi |
>
> — `sad.md §11, RISK false positives, verbatim` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. The seal probe is a dispatcher job; `job_run.job` has no `seal_probe` value, so the probe alerts the owner by email on failure and does not write a job row (gap noted for the next `data-model` reconcile).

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

### AC-13 — domain invariant

> **Given** two Voters cast votes for the same launch, one from a long-standing active account and one from an account created today with no other activity
> **When** the day is revealed
> **Then** the long-standing account's vote adds more to the score than the new account's vote, and the new account's vote still adds something
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

### AC-14 — domain invariant

> **Given** a launch received votes from proven automation
> **When** the day is revealed
> **Then** those votes add nothing to the score, and the launch's score is never lowered below what its other votes earn
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

### AC-21 — authorization

> **Given** a launch day is sealed
> **When** a Moderator tries to see the votes of any launch that day
> **Then** the system shows nothing about them; per-vote detail (which accounts voted, when, and how they cluster) opens to Moderators only after the reveal
>
> — `spec.md §5, AC-21, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] End-to-end suite: sign in, submit, go live, vote, take back, lock, reveal, results, Maker totals, badge — one run per route listed in the screens; the sealed phase fetches every page, API response, snapshot and badge and fails on any count, rank, score or star change — `test/e2e/`
- [x] Seal probe job: fetch each public page and the badge of every launch of the sealed day, scan for counts and ranks, alert the owner on failure — `src/jobs/seal-probe.ts`
- [x] Load test: 50 votes per second for 5 minutes against the Day votes object harness; reveal scoring of 20,000 sample votes with timing; board and listing render CPU measured against the 10 ms budget — `test/load/`
- [x] Two-voter test (established and brand-new account) and an automation test through the full path (AC-13, AC-14)
- [x] AC coverage report: every spec §5 AC id appears in at least one test name — `test/e2e/ac-coverage.test.ts`
- [x] Run `spectral lint` on the contract and compare route table and operations one last time

## Edge cases

| Case | Behaviour |
|---|---|
| A Moderator opens vote detail on the sealed day | nothing about votes is shown (AC-21) |
| Board, listing and badge requested for the sealed day by a Maker | no count and no rank (AC-02) |
| A test double of a new page adds a count field | the seal test fails the build |
| Reveal harness exceeds 15 minutes | the load test fails; the chunk size in T9 is tuned before launch |
| Render CPU p95 over 10 ms | the page moves to a static snapshot per `sad.md` §11 |

## Definition of Done

- [x] the end-to-end suite passes, including the seal phase over every surface
- [x] the AC coverage report lists all 33 spec §5 ACs
- [x] load and CPU numbers are recorded in the task's PR description against the targets
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
