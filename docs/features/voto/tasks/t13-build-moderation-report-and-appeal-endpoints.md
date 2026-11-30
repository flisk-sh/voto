---
id: T13
title: "Build the report, appeal, case, vote-detail, ban and correction endpoints"
layer: "ports"
deps: ["T5", "T6", "T7", "T8", "T9"]
blocks: ["T18", "T20", "T22"]
acs: ["AC-11b", "AC-17", "AC-18", "AC-21", "AC-22", "AC-24"]
files_hint: ["src/api/reports.ts", "src/api/moderation.ts", "test/api/reports.test.ts", "test/api/moderation.test.ts"]
owner: "odykyi"
estimate: "8h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T13 — Build the report, appeal, case, vote-detail, ban and correction endpoints

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T5 — Build the vote rules and the moderation rules in the domain, T6 — Build the D1 repositories, snapshot cache and test fixtures, T7 — Build the Day votes Durable Object: cast, take back, lock, seal, T8 — Build the guarded fetcher, login, Turnstile, mail and price-reader adapters, T9 — Build the reveal alarm: score the day, write results, correct a day · **Blocks:** T18 — Build the listing page and the report dialog (SCR-03, SCR-11), T20 — Build My launches, My launch results and the account notice (SCR-07, SCR-08, SCR-14), T22 — Build the Moderator queue and case screens (SCR-12, SCR-13) · **Wave:** 6 (earliest wave this task can start in).
- **Lane:** own lane (`src/api/reports.ts`, `src/api/moderation.ts`).

## Why (user story)

> **As a** Moderator
> **I want** to review flagged submissions, reports and ban appeals
> **So that** spam stays off the board and no innocent Maker is punished for votes they did not organize
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

> **As a** Voter
> **I want** to report a listing that is spam or wrong, or a launch I believe is getting organized votes
> **So that** Moderators can act on it
>
> — `spec.md §4, US-12, verbatim` · full text: [spec.md](../spec.md)

Voters report problems and appeal bans; Moderators open cases, decide them, see vote detail after the reveal, ban with evidence and correct a revealed day.

## Inlined context

> ```text
> # Mod=user Moderator, UI=ui, S=service, D=data-store catalog, V=data-store day votes, X=external-system email
>     alt not a Moderator
>         S-->>UI: denied, nothing about the queue shown
>     else Moderator
>         S-->>UI: queue
>         alt flagged submission
>             S->>D: saves decision, launch scheduled or rejected
>             S->>X: tells the Maker the rejection reason
>         else ban review on a launch
>             S->>D: reads the day's reveal state
>             alt day still sealed
>                 S-->>UI: vote detail hidden until the reveal
>             else revealed
>                 S->>V: reads votes with signals for this launch
>                 S-->>UI: who voted, when, clusters
>                 S->>D: saves ban, removes the launch from its day's results
>                 S->>X: tells the Maker the ban and reason
>             end
>         else appeal
>             S->>D: restores everything if upheld
>             S->>X: tells the Maker the outcome
>         end
>     end
> ```
>
> — `sad.md §6, «US-06: Keep the board clean», abridged` · full text: [sad.md](../sad.md)

> ```text
> # U=user, UI=ui, S=service, D=data-store catalog
>     alt not signed in
>     else signed in
>         S->>D: saves the report in the Moderator queue
>         S-->>UI: thanks, outcome to follow
>     end
> ```
>
> — `sad.md §6, «US-12: Report a problem», abridged` · full text: [sad.md](../sad.md)

> ```text
> # Mod=user Moderator, UI=ui, S=service, V=data-store day votes, D=data-store catalog
>     alt more than 3 days after the reveal
>         S-->>UI: day is final, cannot be re-scored
>     else within the window
>         S->>V: re-score with the proven votes set to zero
>         S-->>UI: day corrected, Visitors see when
>     end
> ```
>
> — `sad.md §6, «US-06: Correct a revealed day», abridged` · full text: [sad.md](../sad.md)

> | Authorization | Roles Visitor, Voter, Maker (owns listing), Moderator (allow-list of accounts in config); checked in `api/` before any domain call | here |
>
> — `sad.md §8, Authorization, verbatim` · full text: [sad.md](../sad.md)

**OQ-API-1 (open, not resolved here):** the `case.already_decided` response, the `vote.detail_expired` response (30-day keep), and the Maker-facing resubmit after a rejection have no `sad.md` §6 branch. Build them from `openapi.yaml`; the flows are still to be drawn.
>
> — `contracts/api-sync-report.md §B, drift finding 4, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Also writes `notice` rows for the Maker or reporter, sets `account.state = banned`, sets `launch.state = pulled` (restored to `revealed` by an upheld appeal) and calls T9 `rewriteRanks`.

- `mod_case` — `id` TEXT PK; `kind` TEXT NOT NULL, CHECK in (`flagged_submission`, `report`, `appeal`, `relaunch_request`, `ban_review`); `state` TEXT NOT NULL DEFAULT `open`, CHECK in (`open`, `decided`); `listing_id` TEXT FK → `listing(id)`; `launch_id` TEXT FK → `launch(id)`; `opened_by` TEXT FK → `account(id)`; `report_reason` TEXT CHECK in (`spam`, `wrong`, `organized_votes`); `note` TEXT; `decision` TEXT CHECK in (`approved`, `rejected`, `banned`, `upheld`, `dismissed`); `decision_reason` TEXT; `decided_by` TEXT FK → `account(id)`; `decided_at` INTEGER; `created_at`, `updated_at` INTEGER NOT NULL.
- `ban` — `id` TEXT PK; `account_id` TEXT NOT NULL, FK → `account(id)`; `case_id` TEXT NOT NULL, FK → `mod_case(id)`; `launch_id` TEXT NOT NULL, FK → `launch(id)`; `evidence` TEXT NOT NULL, not blank; `state` TEXT NOT NULL DEFAULT `active`, CHECK in (`active`, `lifted`); `lifted_at` INTEGER; `created_at`, `updated_at` INTEGER NOT NULL.

— `data-model.md §Entities and Indexes, mod_case, ban, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST /api/v1/me/appeals` (`createAppeal`) → `201` `ModCase` · request `AppealCreate`: `note` · errors: `401 auth.required`, `404 ban.not_found`, `409 ban.appeal_open`.
- `POST /api/v1/reports` (`createReport`) → `201` `ModCase` · request `ReportCreate`: `listing_id`, `launch_id`, `reason`, `note` · errors: `401 auth.required`, `404 resource.not_found`, `422 validation.failed`.
- `GET /api/v1/mod/cases` (`listCases`) → `200` `ModCasePage` · errors: `401 auth.required`, `403 mod.forbidden`.
- `GET /api/v1/mod/cases/{case_id}` (`getCase`) → `200` `ModCase` · errors: `401 auth.required`, `403 mod.forbidden`, `404 resource.not_found`.
- `POST /api/v1/mod/cases/{case_id}/decision` (`decideCase`) → `200` `ModCase` · request `CaseDecision`: `decision`, `decision_reason` · errors: `401 auth.required`, `403 mod.forbidden`, `404 resource.not_found`, `409 case.already_decided`, `422 validation.failed`.
- `GET /api/v1/mod/launches/{launch_id}/votes` (`listLaunchVotes`) → `200` `VoteDetailPage` · errors: `401 auth.required`, `403 mod.forbidden`, `404 resource.not_found`, `409 day.sealed`, `410 vote.detail_expired`.
- `POST /api/v1/mod/bans` (`createBan`) → `201` `Ban` · request `BanCreate`: `case_id`, `launch_id`, `evidence` · errors: `401 auth.required`, `403 mod.forbidden`, `409 day.sealed`, `422 ban.evidence_required`.
- `POST /api/v1/mod/days/{day}/corrections` (`correctDay`) → `200` `DayResults` · request `DayCorrection`: `zeroed`, `correction_note` · errors: `401 auth.required`, `403 mod.forbidden`, `404 resource.not_found`, `409 day.final`, `409 day.sealed`.

— `contracts/openapi.yaml, operationId createAppeal, createReport, listCases, getCase, decideCase, listLaunchVotes, createBan, correctDay, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-11b — error

> **Given** a flagged submission is waiting for a Moderator
> **When** the Moderator rejects it
> **Then** the Maker is told the reason, the listing stays visible to the Maker as rejected, and the Maker can fix it and send it for review once more
>
> — `spec.md §5, AC-11b, verbatim` · full text: [spec.md](../spec.md)

### AC-17 — authorization

> **Given** a Voter or Maker is not a Moderator
> **When** they try to open the review queue, approve a flagged submission or ban an account
> **Then** the system denies it and does not reveal what is in the queue
>
> — `spec.md §5, AC-17, verbatim` · full text: [spec.md](../spec.md)

### AC-18 — domain invariant

> **Given** a launch received many votes from automation or a coordinated group
> **When** a Moderator considers banning its Maker
> **Then** the system allows a ban only when the Moderator records evidence that the Maker organized the votes; the ban stops the account from signing in, voting and submitting, removes that launch from its day's results, and leaves the Maker's other listings in place; the Maker is told the ban and the reason by email and on their next visit and can appeal; an upheld appeal restores everything
>
> — `spec.md §5, AC-18, verbatim` · full text: [spec.md](../spec.md)

### AC-21 — authorization

> **Given** a launch day is sealed
> **When** a Moderator tries to see the votes of any launch that day
> **Then** the system shows nothing about them; per-vote detail (which accounts voted, when, and how they cluster) opens to Moderators only after the reveal
>
> — `spec.md §5, AC-21, verbatim` · full text: [spec.md](../spec.md)

### AC-22 — domain invariant

> **Given** a launch day was revealed less than 3 days ago
> **When** a Moderator proves that votes on it came from automation or organized voting
> **Then** the system re-scores the day, updates its ranks, and shows Visitors that the results were corrected and when; after 3 days the day is final and its awards are issued
>
> — `spec.md §5, AC-22, verbatim` · full text: [spec.md](../spec.md)

### AC-24 — happy path

> **Given** a Voter is signed in
> **When** the Voter reports a listing as spam or wrong, or reports a launch as getting organized votes, with a short reason
> **Then** the report goes to the Moderators' queue, the Voter is thanked, and the Voter is told the outcome once a Moderator decides (dismissed, listing fixed or removed, or a ban review opened)
>
> — `spec.md §5, AC-24, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] Moderator check from the config allow-list before any domain call; non-moderators get `403 mod.forbidden` and no hint of what is queued — `src/api/moderation.ts`
- [x] `listCases`, `getCase` (listing facts, report, prior cases); `decideCase`: approve → launch `scheduled`, reject needs a reason and sends a notice and an email, report outcomes notify the reporter, appeal upheld lifts the ban, a second decision → `409 case.already_decided`
- [x] `listLaunchVotes`: `409 day.sealed` before the reveal, `410 vote.detail_expired` after 30 days, otherwise the Day votes detail — `src/api/moderation.ts`
- [x] `createBan`: evidence non-blank (`422 ban.evidence_required`), revealed day only; ban the account, pull the launch, rewrite ranks, notice plus email to the Maker; other listings stay
- [x] `correctDay`: within the window call T9 `rescoreDay` with the proven voters set to zero; `409 day.final` after; set the correction note; drop day snapshots
- [x] `createReport` (spam, wrong, organized votes plus a note ≤500) and `createAppeal` (one active ban, note ≤2000; `409 ban.appeal_open`, `404 ban.not_found`) — `src/api/reports.ts`
- [x] Contract tests for each status and an authorization test per Moderator operation

## Edge cases

| Case | Behaviour |
|---|---|
| Voter or Maker calls any Moderator operation | `403 mod.forbidden`; the queue is not revealed (AC-17) |
| Moderator asks for vote detail on a sealed day | `409 day.sealed`; nothing about votes (AC-21) |
| Ban request with empty evidence | `422 ban.evidence_required` (AC-18) |
| Re-score on day 4 after the reveal | `409 day.final` (AC-22) |
| Rejected flagged submission | Maker gets the reason by notice and email; the listing stays visible to them as rejected (AC-11b) |
| Report by a signed-out Visitor | `401 auth.required` |
| Email service down | notice exists; `emailed_at` empty; retried later |

## Definition of Done

- [x] contract tests pass for all eight operations
- [x] tests for AC-11b, AC-17, AC-18, AC-21, AC-22, AC-24 pass at the endpoint
- [x] an upheld appeal restores the account, the launch and its rank (test)
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
