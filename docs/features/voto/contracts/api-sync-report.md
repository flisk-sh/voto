---
status: Draft
owner: "odykyi"
updated_at: "2026-11-29"
feature_size: L
---

# API sync report — voto

**Inputs:**
- `data-model.md`, together with the staged migrations 01–14 and dayvotes/01.
- The `sad.md` §6 flows: the 2 critical flows and the 16 flows by user story.
- The 12 user stories and 33 ACs in `spec.md`.
- ADR-0007, which sets session cookie auth.

**Outputs:**
- `openapi.yaml`: OpenAPI 3.1 with 32 operations. Spectral `spectral:oas` reports 0 errors and 0 warnings.
- `events.md`: 7 timed-job events on 2 channels. There is no message bus.

**Deviations from the defaults:**
- **Auth (by ADR-0007):** a `SessionCookie` cookie (`voto_session`) replaces `BearerAuth`. Public operations declare `security: []`.
- **Results:** `getLaunchResults` declares `[{}, SessionCookie]`, which makes the session optional. It is public, and it adds `maker_view` for the launch's Maker or a Moderator.
- **Badge:** `getBadge` serves `image/svg+xml` at `/badge/{listing_id}.svg`, outside `/api/v1`, because Makers embed that URL on their own sites.

## A. Field origins

Confidence levels: **high** means the field maps to a column with a matching type and constraint. **medium** means it is derived or response-only. **low** means it is inferred.

| schema_path | origin | confidence |
|---|---|---|
| Account.id, provider, display_name, avatar_url, state | data-model.md → account.* | high |
| Me.unread_notices | derived: count of notice where read_at IS NULL | medium |
| Me.is_moderator | derived: config allow-list (SAD §8 Authorization) | medium |
| SessionCreate.login_token | ADR-0007 Flisk Login token, not stored | medium |
| Notice.* | data-model.md → notice.* (emailed_at not exposed) | high |
| Plan.name (≤40), amount_minor (≥0), currency (3 letters), billing_period (enum) | data-model.md → listing_plan.* | high |
| Offer.text, Offer.ends_on | data-model.md → listing.offer_text, offer_ends_on | high (maxLength 140 is contract-only, see C) |
| PriceCheck.status, last_checked_at, changed_on | data-model.md → listing.price_status, last_price_check_at, price_changed_on | high |
| PriceCheck.found | data-model.md → price_check.found (latest row) | high |
| ListingFields.name (≤60), tagline (≤70), website_url, app_store_url, logo_url, kind, pricing_model, free_trial_days, pricing_url, source_repo | data-model.md → listing.* | high |
| ListingFields.category (≤40), refunds (≤200), platforms (≤10 items) | data-model.md → listing.* | high (limits contract-only, see C) |
| ListingFields.plans (≤10) | data-model.md → listing_plan | high |
| ListingSubmit.day | data-model.md → launch.day | high |
| Listing.id, maker_id, origin, badge_verified_at, created_at, updated_at | data-model.md → listing.* | high |
| Listing.stars_frozen | data-model.md → launch.stars_frozen of the listing's launch | high |
| Listing.locked | derived: the launch state is live | medium |
| Launch.id, listing_id, day, state, is_relaunch, reject_reason, created_at | data-model.md → launch.* | high |
| Launch.live_at | derived: 00:01 PT on launch.day | medium |
| LaunchMove.day | data-model.md → launch.day | high |
| MyLaunch.listing_name | data-model.md → listing.name | high |
| RelaunchRequest.note | data-model.md → mod_case.note (kind relaunch_request) | high |
| LaunchCard.* (except price_summary) | data-model.md → launch.id, listing.* | high |
| LaunchCard.price_summary | derived: rendered from the lowest listing_plan | medium |
| Board.day, sealed | data-model.md → launch_day.day, state | high |
| Board.vote_lock_at, next_day_starts_at | derived: PT calendar (SAD §8 Time) | medium |
| Award.* | data-model.md → award.* | high |
| ResultRow.rank, score | data-model.md → launch_result.rank, score | high |
| DayResults.state, revealed_at, corrected_at, correction_note, final_at | data-model.md → launch_day.* | high |
| LaunchResults.maker_view.votes_received | data-model.md → launch_result.votes_received | high |
| NotCounted.automated, coordinated_groups, low_trust_accounts | data-model.md → launch_result.nc_automated, nc_coordinated, nc_low_trust | high |
| MyVotes.launch_ids | data-model.md → Day votes vote (voter_id = me) | high |
| VoteCast.turnstile_token | ADR-0006; only the verify result is stored, as vote.turnstile_ok | medium |
| VoteReceipt.opens_at | derived: 24:00 PT on the day | medium |
| VoteDetail.voter_id, cast_at, provider, provider_age_days, voto_active_days, turnstile_ok, is_self | data-model.md → Day votes vote.* | high |
| VoteDetail.trust, reason, cluster_id | data-model.md → Day votes vote_score.* | high |
| ImportRequest.url | spec AC-25; becomes listing.website_url or app_store_url | medium |
| ImportResult.fields, imported, price_source | derived from the fetched page, not stored (ADR-0010) | medium |
| Mention.* | data-model.md → mention.* | high |
| BadgeVerification.* | data-model.md → listing.id, badge_verified_at | high |
| Claim.* | data-model.md → claim.* | high |
| ReportCreate.listing_id, launch_id, reason, note (≤500) | data-model.md → mod_case.listing_id, launch_id, report_reason, note | high (limit contract-only) |
| AppealCreate.note (≤2000) | data-model.md → mod_case.note (kind appeal); the ban is the account's one active ban | high |
| ModCase.* | data-model.md → mod_case.* (opened_by and decided_by not exposed) | high |
| CaseDecision.decision, decision_reason (≤1000) | data-model.md → mod_case.decision, decision_reason | high |
| BanCreate.case_id, launch_id, evidence (≤5000, not blank) | data-model.md → ban.* | high |
| Ban.* | data-model.md → ban.* | high |
| DayCorrection.zeroed[].launch_id, voter_ids | data-model.md → Day votes vote_score (trust set to 0) | high |
| DayCorrection.correction_note (≤500) | data-model.md → launch_day.correction_note | high |
| *Page.next_cursor, has_next, has_prev | derived: cursor wrapper convention | high |

No field is **low**. Two fields that had no origin, `AppealCreate.ban_id` and `RelaunchRequest.day`, were dropped. Both were the owner's choice; see B.

## B. Drift findings

1. **Endpoint ↔ data-model** *(core)* — ✓. Every operation reads or writes at least one entity. `getBadge` reads listing, launch_result and award. `importFromLink` writes nothing, which is by design (AC-25, "nothing is saved until submit"). It maps to listing through its fields.
2. **Error code ↔ repo error definitions** *(core)* — ✓, with a note. The repo has no code and no error registry yet, so the 28 codes below are this contract's proposal. `implement` creates them as named domain outcomes (SAD §8 Errors).
   `account.banned`, `auth.invalid_token`, `auth.required`, `badge.not_found`, `ban.appeal_open`, `ban.evidence_required`, `ban.not_found`, `case.already_decided`, `claim.proof_missing`, `day.final`, `day.sealed`, `import.unreadable`, `launch.day_move_closed`, `launch.invalid_state`, `launch.not_live`, `launch.not_owner`, `listing.already_claimed`, `listing.locked`, `listing.not_owner`, `listing.unclaimed`, `mod.forbidden`, `product.already_launched`, `resource.not_found`, `validation.failed`, `vote.already_voted`, `vote.detail_expired`, `vote.locked`, `vote.not_found`.
3. **Validation ↔ constraint** *(core)* — ✓ after resolution. Every enum, the `≤70` tagline, the `≤60` name, the `≤40` plan name, the 3-letter currency, the `≥0` amounts and the non-blank evidence match the data model's CHECKs.
   The contract also carries limits that the model does not have:
   - offer 140, refunds 200, category 40;
   - report and correction notes 500, decision reason 1000, appeal 2000, evidence 5000;
   - up to 10 platforms and 10 plans.

   **Resolved, Accept (owner):** these are API validation enforced in `domain/`, and no SQL CHECK is added now.
4. **OpenAPI ↔ sequence** *(supporting)* — ✓ for every §6 `alt` branch, each of which has a response. Five contract responses have no §6 branch. **Resolved, Save as OQ** (OQ-API-1 below).
   - `account.banned` on castVote, submitListing and startClaim. The US-02, US-03 and US-11 flows do not show the ban check.
   - `requestReview`, which resubmits after a rejection (AC-11b). It has no flow.
   - `requestRelaunch` (AC-09). It has no flow.
   - `vote.detail_expired` (410) on listLaunchVotes, for the 30-day keep.
   - `case.already_decided` on decideCase.

**Resolved during the run:**
- **`AppealCreate.ban_id` had no column.** The owner chose to drop it. An appeal targets the account's one active ban, and `ban.not_found` covers the case of no active ban.
- **`RelaunchRequest.day` had no column.** The owner chose to drop it. The Maker picks the day after approval.

**Spec coverage (back-feed):**

| AC | Operation / response |
|---|---|
| AC-01, AC-02 | getBoard (`LaunchCard` has no count, rank or voted state) |
| AC-03 | castVote 200 |
| AC-03b | castVote 200 (scored zero at reveal; `NotCounted` has no self reason) |
| AC-04 | castVote 409 `vote.already_voted` |
| AC-05 | castVote and takeBackVote 409 `vote.locked` |
| AC-06 | castVote 401 `auth.required` |
| AC-07 | submitListing 201 |
| AC-08 | submitListing 422 `validation.failed` |
| AC-09 | submitListing 409 `product.already_launched` and `listing.unclaimed`; requestRelaunch |
| AC-10 | Listing.stars_frozen and LaunchCard.stars_frozen; day.started event |
| AC-11 | submitListing 201 with `launch.state = flagged`; listMyLaunches |
| AC-11b | decideCase `rejected`; requestReview |
| AC-12 | getDayResults |
| AC-13, AC-14 | day.revealed event (scoring); ResultRow.score |
| AC-15 | getLaunchResults `maker_view` |
| AC-16 | getLaunchResults without `maker_view` |
| AC-17 | listCases, getCase, decideCase, createBan 403 `mod.forbidden` |
| AC-18 | createBan 201 and 422 `ban.evidence_required`; createAppeal; decideCase `upheld` |
| AC-19 | Listing.price_check; listing.price_check_due event |
| AC-20 | getListing `offer: null` after the end day |
| AC-21 | listLaunchVotes 409 `day.sealed` |
| AC-22 | correctDay 200 and 409 `day.final`; DayResults.corrected_at |
| AC-23 | updateListing 409 `listing.locked`; moveLaunchDay 409 `launch.day_move_closed` |
| AC-24 | createReport 201; notice `report_outcome` |
| AC-25 | importFromLink 200 |
| AC-26 | importFromLink 422 `import.unreadable` |
| AC-27 | getBadge; verifyBadge; listing.badge_recheck_due event |
| AC-28 | day.finalized event |
| AC-29 | listMentions; listing.mentions_due event |
| AC-30 | updateListing 403 `listing.unclaimed`; startClaim; checkClaim |
| AC-31 | N/A in Voto's API. It is a change in the Ranker repo (ADR-0013), and it lands on the submit screen, which calls importFromLink |

Every operation maps to a user story. The session and notice operations serve the AC-06 sign-in and SCR-14 notices (AC-18, AC-24).

## Open questions

| ID | Question | Owner | Due |
|---|---|---|---|
| OQ-API-1 | Draw the missing §6 branches and flows: the ban check on vote, submit and claim; resubmit after rejection; the relaunch request; vote detail expiry; an already-decided case | sequences | before tasks |

## Notes for later stages

- `events.md` adds one retry rule that sad.md §6 does not state: the reveal hand-off re-arms the alarm at 01:00 PT and alerts the owner after 1 hour. This is included in OQ-API-1 so `sequences` can draw it.
- The contract was checked with Spectral `spectral:oas`, installed in the session scratchpad. `implement` should add `spectral lint docs/features/voto/contracts/openapi.yaml` to the repo's checks.
