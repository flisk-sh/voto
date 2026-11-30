---
id: T22
title: "Build the Moderator queue and case screens (SCR-12, SCR-13)"
layer: "ui"
deps: ["T13"]
blocks: ["T23"]
acs: ["AC-09", "AC-11", "AC-11b", "AC-17", "AC-18", "AC-21", "AC-22", "AC-24"]
files_hint: ["src/app/routes/mod-queue.tsx", "src/app/routes/mod-case.tsx", "test/app/mod-queue.test.tsx", "test/app/mod-case.test.tsx"]
owner: "odykyi"
estimate: "8h"
context_budget: "L"   # justified: eight ACs quoted verbatim cover fourteen case and queue states; the Moderator area is one screen family
status: "done"
step: "COMMIT"
---

# T22 — Build the Moderator queue and case screens (SCR-12, SCR-13)

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T13 — Build the report, appeal, case, vote-detail, ban and correction endpoints · **Blocks:** T23 — Verify the seal end to end, the daily seal probe, and the load and CPU budget · **Wave:** 7 (earliest wave this task can start in).
- **Lane:** own lane (`src/app/routes/mod-queue.tsx`, `src/app/routes/mod-case.tsx`).

## Why (user story)

> **As a** Moderator
> **I want** to review flagged submissions, reports and ban appeals
> **So that** spam stays off the board and no innocent Maker is punished for votes they did not organize
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

A Moderator works the queue, decides every kind of case, sees per-vote detail only after the reveal, and bans only with recorded evidence.

## Inlined context

> **SCR-12 — Moderator queue**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Groups: flagged submissions, reports, appeals, relaunch requests, correction window | TabList, Badge, List / Item, Pagination |
> | empty | Nothing waiting | EmptyState |
> | loading | Request in flight | Skeleton |
> | denied | Not a Moderator: nothing about the queue shown (AC-17, `mod.forbidden`) | Card, Heading, Button |
>
> — `screens.md §SCR-12, states, components, abridged` · full text: [screens.md](../screens.md)

> **SCR-13 — Moderator case**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | flagged_submission | Approve or reject with a reason (AC-11, AC-11b) | Layout, Card, MetadataList, TextArea, Button ×2 |
> | report (default) | Dismiss, fix listing or remove; reporter told (AC-24) | Card, RadioList, TextArea, Button |
> | appeal | Uphold (restore all) or close (AC-18) | Card, TextArea, Button ×2 |
> | relaunch_request | Allow a relaunch after a material change, or refuse (AC-09) | Card, Text, Button ×2 |
> | votes_sealed | Day sealed: vote detail hidden (AC-21, `day.sealed`) | Banner (info) |
> | votes_table | After reveal: per-vote accounts, times, clusters (AC-21) | Table, Badge, Pagination, Tooltip / InfoTip |
> | votes_expired | Vote detail past its 30-day keep (`vote.detail_expired`) | Banner (warning) |
> | ban_needs_evidence | Ban without recorded evidence blocked (AC-18, `ban.evidence_required`) | FieldStatus (error), TextArea (error), Button |
> | rescore_final | Re-score after 3 days blocked (AC-22, `day.final`) | Banner (warning), Button (disabled) |
> | already_decided | Another Moderator decided first (`case.already_decided`) | Banner (info), Link (back to queue) |
>
> — `screens.md §SCR-13, states, components, abridged` · full text: [screens.md](../screens.md)

**Reuse, do not invent:** build only from the Astryx components named in the tables above (`docs/design-system.md` inventory); register no new component.

> ```text
> # Mod=user Moderator, UI=ui, S=service, D=data-store catalog, V=data-store day votes, X=external-system email
>     Mod->>UI: opens the review queue (SCR-12)
>     UI->>S: asks for the queue
>     alt not a Moderator
>         S-->>UI: denied, nothing about the queue shown
>     else Moderator
>         S-->>UI: queue
>         Mod->>UI: opens a case (SCR-13)
>         alt flagged submission
>             Mod->>UI: approves or rejects with a reason
>             UI->>S: decision
>         else ban review on a launch
>             UI->>S: asks for per-vote detail
>             alt day still sealed
>                 S-->>UI: vote detail hidden until the reveal
>             else revealed
>                 S-->>UI: who voted, when, clusters
>                 Mod->>UI: records evidence and bans
>                 UI->>S: ban with evidence
>             end
>         else appeal
>             Mod->>UI: upholds or closes the appeal
>             UI->>S: decision
>         end
>     end
> ```
>
> — `sad.md §6, «US-06: Keep the board clean, screen steps», abridged` · full text: [sad.md](../sad.md)

> | Authorization | Roles Visitor, Voter, Maker (owns listing), Moderator (allow-list of accounts in config); checked in `api/` before any domain call | here |
>
> — `sad.md §8, Authorization, verbatim` · full text: [sad.md](../sad.md)

> | Seal | Before the reveal no route, loader, job or badge may read a tally; the Day votes object exposes no such operation | ADR-0003, ADR-0004 |
>
> — `sad.md §8, Seal, verbatim` · full text: [sad.md](../sad.md)

> - [x] Does a relaunch need only a Moderator's approval, or also a minimum time since the first launch? Default now: a material change plus Moderator approval; a minimum of 6 months is the option being asked. — owner: odykyi, due: before sdd:clarify
>
> — `spec.md §8, OQ relaunch, verbatim` · full text: [spec.md](../spec.md)

**OQ-API-1 (open, not resolved here):** `case.already_decided` and `vote.detail_expired` have no `sad.md` §6 branch; the states `already_decided` and `votes_expired` in SCR-13 come from the contract, so build them as drawn in the manifest.
>
> — `contracts/api-sync-report.md §B, drift finding 4, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. The screen calls its loaders and actions into the API modules named in "Blocked by"; it adds no endpoint.

## Acceptance criteria

### AC-09 — domain invariant

> **Given** a product has already launched or is waiting to launch
> **When** any Maker, the same or another, submits a product with the same website or the same app store page
> **Then** the system blocks it, explains that a product launches once, and offers to ask a Moderator for a relaunch after a material change, or to claim the listing if it is unclaimed
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — error

> **Given** a submission is flagged by the automatic spam check
> **When** the Maker views their submission
> **Then** the Maker sees that it is waiting for a Moderator, and the launch does not go live on any launch day until a Moderator approves it
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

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

- [x] SCR-12: groups Flagged, Reports, Appeals, Relaunch, Window as tabs with counts; default, empty, loading, denied (nothing about the queue shown to a non-Moderator) — `src/app/routes/mod-queue.tsx`
- [x] SCR-13 states: flagged_submission, report, appeal, relaunch_request, votes_sealed, votes_table, votes_expired, ban_needs_evidence, rescore_final, already_decided — `src/app/routes/mod-case.tsx`
- [x] Votes table (accounts, times, clusters) rendered only when the day is revealed; the Ban button stays disabled until evidence is typed
- [x] Component tests for every state in both tables

## Edge cases

| Case | Behaviour |
|---|---|
| Non-Moderator opens the queue | denied card; no queue data requested (AC-17) |
| Sealed day case | votes_sealed Banner; no table (AC-21) |
| Ban with empty evidence | evidence field error; nothing sent (AC-18) |
| Re-score after the window | warning Banner, button disabled (AC-22) |
| Another Moderator decided first | info Banner with a link back to the queue |
| Vote detail past 30 days | warning Banner; no table |

## Definition of Done

- [x] component tests pass for every state of SCR-12 and SCR-13
- [x] a test proves the votes table never renders for an unrevealed day (AC-21)
- [x] only inventory components used; no inline design values
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
