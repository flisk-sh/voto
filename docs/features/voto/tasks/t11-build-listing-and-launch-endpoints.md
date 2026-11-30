---
id: T11
title: "Build the submit, edit, move-day, review and relaunch endpoints"
layer: "ports"
deps: ["T3", "T6"]
blocks: ["T18", "T19", "T20"]
acs: ["AC-07", "AC-08", "AC-09", "AC-11", "AC-11b", "AC-23", "AC-30"]
files_hint: ["src/api/listings.ts", "src/api/spam-check.ts", "test/api/listings.test.ts"]
owner: "odykyi"
estimate: "8h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T11 — Build the submit, edit, move-day, review and relaunch endpoints

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T3 — Build the launch calendar, launch rules and listing rules in the domain, T6 — Build the D1 repositories, snapshot cache and test fixtures · **Blocks:** T18 — Build the listing page and the report dialog (SCR-03, SCR-11), T19 — Build the paste-link and listing form screens (SCR-05, SCR-06), T20 — Build My launches, My launch results and the account notice (SCR-07, SCR-08, SCR-14) · **Wave:** 4 (earliest wave this task can start in).
- **Lane:** own lane (`src/api/listings.ts`, `src/api/spam-check.ts`).

## Why (user story)

> **As a** Maker
> **I want** to submit my product with its listing facts and pick a launch day
> **So that** it launches with honest buying information even if it has no source repo
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

A signed-in Voter submits a product with a launch day, edits it while allowed, moves the day, resubmits after a rejection, and asks for a relaunch.

## Inlined context

> ```text
> # M=user Maker, UI=ui, S=service, D=data-store catalog
>     S->>S: validates fields and launch day 2 to 60 days ahead
>     alt invalid fields or launch day out of range
>         S-->>UI: names each field to fix and why
>     else valid
>         S->>D: looks up the product by website host or app store page
>         alt already launched or waiting
>             S-->>UI: blocked, a product launches once, offer relaunch request
>         else unclaimed listing exists
>             S-->>UI: send the Maker to claim it
>         else new product
>             S->>S: runs the automatic spam check
>             S->>D: saves listing and launch, Maker as owner
>             alt flagged by spam check
>                 S-->>UI: waiting for a Moderator, will not go live until approved
>             else clean
>                 S-->>UI: scheduled, goes live at 00:01 PT on the day
>             end
>         end
>     end
>     opt Maker edits later
>         S->>D: reads launch state and day
>         alt launch is live today
>             S-->>UI: listing locked, only listing facts can change
>         else moving the launch day less than 2 days before
>             S-->>UI: blocked, the day can move until 2 days before
>         else allowed
>             S->>D: saves the change
>             S-->>UI: saved
>         end
>     end
> ```
>
> — `sad.md §6, «US-03: Launch any product», abridged` · full text: [sad.md](../sad.md)

> - Spam submissions and resubmissions: automatic spam check, one launch per product identified by its website or app store page across all Makers, rate limit of 3 submissions per Maker per launch day.
>
> — `spec.md §6.1, abuse case, spam, verbatim` · full text: [spec.md](../spec.md)

> - Injection through listing text or links: all Maker text shown as plain text; links shown with their real destination.
>
> — `spec.md §6.1, abuse case, injection, verbatim` · full text: [spec.md](../spec.md)

> - [x] Does a relaunch need only a Moderator's approval, or also a minimum time since the first launch? Default now: a material change plus Moderator approval; a minimum of 6 months is the option being asked. — owner: odykyi, due: before sdd:clarify
>
> — `spec.md §8, OQ relaunch, verbatim` · full text: [spec.md](../spec.md)

**OQ-API-1 (open, not resolved here):** `requestReview` (resubmit after a rejection, AC-11b) and `requestRelaunch` (AC-09) have no `sad.md` §6 flow, and the ban check (`account.banned`) is not drawn on submit. Build all three from `openapi.yaml`; draw the flows later.
>
> — `contracts/api-sync-report.md §B, drift finding 4, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

> **Gap, not decided here:** spec §6.1 limits a Maker to 3 submissions per launch day, but `openapi.yaml` defines no response code for the 4th. Enforce the limit and answer it as `422 validation.failed` with the field `day` named, then record the gap for the next `api` reconcile. The automatic spam check has no written rules beyond the screens' examples (a link shortener host, the same site as a rejected launch); ship those two and keep the check a list that can grow.
>
> — `spec.md §6.1, Abuse cases, rate limit, abridged` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Writes a listing with its plans and a launch (state `scheduled` or `flagged`); a flagged launch opens a `flagged_submission` case; `requestRelaunch` opens a `relaunch_request` case.

- `listing` — `id` TEXT PK; `product_key` TEXT NOT NULL, UNIQUE; `maker_id` TEXT FK → `account(id)`; `origin` TEXT NOT NULL, CHECK in (`maker`, `seed`); `name` TEXT NOT NULL, 1–60 chars; `tagline` TEXT NOT NULL, 1–70 chars; `website_url`, `app_store_url` TEXT at least one NOT NULL; `logo_url` TEXT; `category` TEXT NOT NULL; `kind` TEXT NOT NULL, CHECK in (`software`, `app`, `hardware`, `service`); `platforms` TEXT NOT NULL DEFAULT `'[]'`; `pricing_model` TEXT NOT NULL, CHECK in (`free`, `freemium`, `subscription`, `one_time`, `quote`); `free_trial_days` INTEGER NULL or > 0; `offer_text`, `offer_ends_on` TEXT an offer needs an end day; `pricing_url`, `refunds`, `source_repo` TEXT; `badge_verified_at` INTEGER; `price_status` TEXT NOT NULL DEFAULT `unchecked`, CHECK in (`unchecked`, `ok`, `changed`, `not_checked`); `price_changed_on` TEXT; `last_price_check_at` INTEGER; `failed_price_reads` INTEGER NOT NULL DEFAULT 0; `created_at`, `updated_at` INTEGER NOT NULL.
- `listing_plan` — `id` TEXT PK; `listing_id` TEXT NOT NULL, FK → `listing(id)`; `name` TEXT NOT NULL, 1–40 chars; `amount_minor` INTEGER NOT NULL, ≥ 0; `currency` TEXT NOT NULL, 3 chars; `billing_period` TEXT NOT NULL, CHECK in (`once`, `month`, `year`); `position` INTEGER NOT NULL DEFAULT 0; `created_at`, `updated_at` INTEGER NOT NULL.
- `launch` — `id` TEXT PK; `listing_id` TEXT NOT NULL, FK → `listing(id)`; `maker_id` TEXT NOT NULL, FK → `account(id)`; `day` TEXT NOT NULL, FK → `launch_day(day)`; `state` TEXT NOT NULL, CHECK in (`flagged`, `scheduled`, `rejected`, `live`, `revealed`, `pulled`); `is_relaunch` INTEGER NOT NULL DEFAULT 0, 0 or 1; `spam_reason`, `reject_reason` TEXT; `stars_frozen` INTEGER NULL or ≥ 0; `created_at`, `updated_at` INTEGER NOT NULL.
- `mod_case` — `id` TEXT PK; `kind` TEXT NOT NULL, CHECK in (`flagged_submission`, `report`, `appeal`, `relaunch_request`, `ban_review`); `state` TEXT NOT NULL DEFAULT `open`, CHECK in (`open`, `decided`); `listing_id` TEXT FK → `listing(id)`; `launch_id` TEXT FK → `launch(id)`; `opened_by` TEXT FK → `account(id)`; `report_reason` TEXT CHECK in (`spam`, `wrong`, `organized_votes`); `note` TEXT; `decision` TEXT CHECK in (`approved`, `rejected`, `banned`, `upheld`, `dismissed`); `decision_reason` TEXT; `decided_by` TEXT FK → `account(id)`; `decided_at` INTEGER; `created_at`, `updated_at` INTEGER NOT NULL.

— `data-model.md §Entities and Indexes, listing, listing_plan, launch, mod_case, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `GET /api/v1/me/launches` (`listMyLaunches`) → `200` `MyLaunchPage` · errors: `401 auth.required`.
- `POST /api/v1/listings` (`submitListing`) → `201` `SubmitResult` · request `ListingSubmit`: `listing`, `day` · errors: `401 auth.required`, `403 account.banned`, `409 product.already_launched`, `409 listing.unclaimed`, `422 validation.failed`.
- `PATCH /api/v1/listings/{listing_id}` (`updateListing`) → `200` `Listing` · request `ListingUpdate` · errors: `401 auth.required`, `403 listing.not_owner`, `403 listing.unclaimed`, `404 resource.not_found`, `409 listing.locked`, `422 validation.failed`.
- `PATCH /api/v1/launches/{launch_id}` (`moveLaunchDay`) → `200` `Launch` · request `LaunchMove`: `day` · errors: `401 auth.required`, `403 launch.not_owner`, `404 resource.not_found`, `409 launch.day_move_closed`, `422 validation.failed`.
- `POST /api/v1/launches/{launch_id}/review-requests` (`requestReview`) → `201` `Launch` · errors: `401 auth.required`, `403 launch.not_owner`, `409 launch.invalid_state`.
- `POST /api/v1/listings/{listing_id}/relaunch-requests` (`requestRelaunch`) → `201` `ModCase` · request `RelaunchRequest`: `note` · errors: `401 auth.required`, `403 listing.not_owner`, `422 validation.failed`.

— `contracts/openapi.yaml, operationId listMyLaunches, submitListing, updateListing, moveLaunchDay, requestReview, requestRelaunch, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-07 — happy path

> **Given** a Voter is signed in
> **When** the Voter submits a product with a name, tagline, website, category, kind, platforms, pricing model and a launch day from 2 to 60 days ahead
> **Then** the system creates the listing, makes the Voter its Maker, confirms the launch day, and says the launch goes live at 00:01 Pacific Time that day
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — error

> **Given** a Voter is submitting a product
> **When** the Voter picks a paid pricing model but leaves the price empty, or gives a tagline longer than seventy characters, or gives a launch offer without an end date, or picks a launch day sooner than 2 days or later than 60 days ahead
> **Then** the system blocks the submission and names each field that needs fixing and why
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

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

### AC-23 — domain invariant

> **Given** a Maker's launch is live today
> **When** the Maker tries to change anything other than its listing facts, or to move its launch day
> **Then** the system blocks it and explains that the listing locked when the launch went live; the launch day itself could be moved until 2 days before
>
> — `spec.md §5, AC-23, verbatim` · full text: [spec.md](../spec.md)

### AC-30 — authorization

> **Given** Voto made an unclaimed listing for a product
> **When** a Voter tries to launch it or edit it without proving they run the product's website
> **Then** the system blocks it and explains how to claim it by placing the Voto badge or a claim code on that website; until claimed the listing can be viewed but never launches and never takes votes
>
> — `spec.md §5, AC-30, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] `submitListing`: session → banned check → `validateListing` and `validLaunchDay` (T3) → product-key lookup → spam check → save listing, plans, launch and `launch_day` (insert or ignore) in one D1 batch → `201` with `scheduled` or `flagged` — `src/api/listings.ts`
- [x] Spam check as a list of small rules returning a reason; a flagged launch stores `spam_reason` and opens a case — `src/api/spam-check.ts`
- [x] `updateListing`: owner only (`listing.not_owner`), unclaimed listing blocked (`listing.unclaimed`, AC-30), live launch only allows listing facts (`listing.locked`), drop the listing's snapshot after a save
- [x] `moveLaunchDay`: owner only; refuse less than 2 days before (`launch.day_move_closed`)
- [x] `requestReview`: only a `rejected` launch of the caller; moves it back to `flagged` (`launch.invalid_state` otherwise); `requestRelaunch`: opens a case for a Moderator, the day is picked after approval
- [x] `listMyLaunches`: the caller's launches with state, the reject reason and the goes-live time — `src/api/listings.ts`
- [x] Contract tests for each status; one integration test for the 4th submission in a day

## Edge cases

| Case | Behaviour |
|---|---|
| Paid model with no price; tagline over 70 characters; offer with no end date; day outside 2 to 60 days | `422 validation.failed` naming every failing field and why (AC-08) |
| Same website or app store page as a launched or waiting product | `409 product.already_launched` with an offer to ask for a relaunch (AC-09) |
| Same product exists as an unclaimed listing | `409 listing.unclaimed`; the UI sends the Maker to claim it |
| Flagged by the spam check | `201`, launch `flagged`; the launch never goes live until a Moderator approves (AC-11) |
| Edit of anything other than listing facts while live | `409 listing.locked` (AC-23) |
| Someone else's listing | `403 listing.not_owner` |
| Resubmit a launch that is not rejected | `409 launch.invalid_state` |

## Definition of Done

- [x] contract tests pass for all six operations and every status in the table above
- [x] tests for AC-07, AC-08, AC-09, AC-11, AC-11b, AC-23, AC-30 pass at the endpoint
- [x] Maker text is stored as plain text and never as markup (injection abuse case)
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
