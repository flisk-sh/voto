---
status: Draft
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
---

# Test plan — voto

Voto is a daily sealed-vote launch board. Before a day is revealed, no count, rank or moving signal may reach any surface. Votes are one per Voter per launch and are scored by trust at the reveal. The plan maps every acceptance criterion in spec.md §5 (33 criteria, AC-01 to AC-31 plus AC-03b and AC-11b) to at least one named test.

Time-dependent rules (the 00:01 launch start, the 22:00 vote lock, the 24:00 reveal, the 3-day correction window, the 7-day price check) are tested with a controllable clock. No test waits on real time.

## Levels

`sad.md` declares `target_surfaces: [web-frontend, backend-service, worker]`, so the three UI levels apply.

| Level | Scope | Strategy (generic, no tool names) |
|---|---|---|
| Unit | Domain rules: launch calendar, listing rules, vote rules, trust scoring, not-counted grouping, ranking, award rules, moderation rules. No I/O. | In memory, with a controllable clock. |
| Integration | The catalog store, the per-day vote store, the reveal job, the timed jobs, and the endpoints against them. | An ephemeral real dependency: a throwaway catalog database and a throwaway per-day vote store, created per suite from the staged migrations. No mocked datastore. |
| Contract | The API shape in `contracts/openapi.yaml` and the event shapes in `contracts/events.md`, plus the outside boundaries (login, challenge check, mail, price source, mentions source, guarded fetcher). | Validate real responses against the agreed contract. Outside boundaries use recorded real-shaped responses served by a local fake server, never a stub of the module's own code. |
| E2E | One full flow per critical user story, through the real entry point (the Worker's HTTP surface) against the ephemeral dependencies. | Drive the flow end to end, including the reveal, then assert what every surface shows. |
| Load | The numeric NFRs in spec.md §6. | The load tool already in the repo, or e.g. k6 or Locust. |
| Component | A UI component or screen state exercised in isolation. The state rows come from `screens.md`. | Render in a component harness; assert output and behaviour, no full app boot. |
| Visual-regression | The rendered sealed surfaces diffed against an approved baseline. | Snapshot SCR-01, SCR-03 sealed, SCR-02 and the badge; fail on an unintended diff, update the baseline deliberately. |
| E2E-through-UI | The flows in `ux-flows.md` driven through the rendered UI. | Run the real UI against the ephemeral dependencies and a fake outside login. |

## AC coverage

Each row is one test. An acceptance criterion with several tests has several rows. Error and authorization criteria have their own rows.

| AC (spec.md §5) | Test name (intent-based) | Level | Expected outcome |
|---|---|---|---|
| AC-01 | board order is shuffled per Visitor from the same day's launches | unit | Two Visitors get different orders of the same set; one Visitor gets a stable order within a visit |
| AC-01 | sealed board response carries no count and no rank | integration | Every launch shows name, tagline, price summary, platforms, category; no count or rank field is present |
| AC-01 | Visitor browses the sealed board and opens a launch | e2e-through-UI | Board and listing show no count and no rank, in a shuffled order |
| AC-01 | sealed board default and empty states render | component | Default shows launches with no counts and no ranks; empty shows the next launch day |
| AC-01 | sealed board looks the same as its baseline | visual-regression | No rendered diff; nothing resembling a count or rank appears |
| AC-02 | Maker sees no count and no rank for their own launch while sealed | integration | The Maker's board and listing responses equal what any other Voter gets |
| AC-02 | Maker opens own listing and the board while sealed | e2e-through-UI | No count and no rank on either screen |
| AC-03 | signed-in Voter votes before the lock | unit | Vote accepted; launch marked as voted by this Voter |
| AC-03 | cast vote is stored in the day's vote store and confirmed as sealed | integration | One vote stored; response says the vote opens with all others after the day ends |
| AC-03 | Voter votes from the board and sees "vote sealed" | e2e-through-UI | Button shows sealed; notice appears; no count shown |
| AC-03 | voted state renders on a board row | component | Button on, "Vote sealed" notice |
| AC-03b | Maker's own vote is accepted but adds nothing to the score | unit | Vote accepted; contributes zero; carries no not-counted reason |
| AC-03b | Maker's own vote at reveal is neither scored nor listed as not counted | integration | Score unchanged by the vote; the not-counted totals do not include it |
| AC-04 | second vote for the same launch leaves one vote | unit | Still one vote; result says already voted and offers take back |
| AC-04 | repeated and concurrent casts by one Voter store one vote | integration | One stored vote after parallel casts; take back removes it fully |
| AC-04 | already-voted state offers take back | e2e-through-UI | Take back removes the vote and the button returns to Vote |
| AC-05 | cast or take back after 22:00 PT is refused | unit | Both refused with the lock reason, at the second before and the second after the lock |
| AC-05 | late cast and late take back are refused by the endpoint | integration | No stored change; the response names 22:00 Pacific Time |
| AC-05 | locked board shows disabled vote buttons and a banner | component | Buttons disabled; banner says votes locked |
| AC-05 | Voter tries to vote after the lock | e2e-through-UI | Vote blocked; message names 22:00 Pacific Time |
| AC-06 | signed-out Visitor cannot vote | integration | No vote stored; the response asks for sign-in |
| AC-06 | signed-out Visitor taps Vote and is sent to sign in, then back | e2e-through-UI | Sign-in offers GitHub and Google; after sign-in the Visitor returns to the same launch |
| AC-06 | signed-out board state renders | component | Signed-out nav and Vote button lead to sign-in |
| AC-07 | valid submission passes the launch rules | unit | Accepted for any launch day from 2 to 60 days ahead |
| AC-07 | accepted submission creates the listing and makes the submitter its Maker | integration | Listing stored; submitter is Maker; response confirms the day and 00:01 PT start |
| AC-07 | Voter submits a product and sees it scheduled | e2e-through-UI | My launches shows it scheduled for the chosen day at 00:01 PT |
| AC-08 | paid pricing model with no price is blocked | unit | Blocked; the price field is named with the reason |
| AC-08 | tagline over seventy characters is blocked | unit | Blocked; the tagline field is named; seventy exactly is accepted |
| AC-08 | launch offer without an end date is blocked | unit | Blocked; the offer end date field is named |
| AC-08 | launch day sooner than 2 or later than 60 days is blocked | unit | Blocked at day 1 and day 61; accepted at day 2 and day 60 |
| AC-08 | submission with several bad fields names every one | integration | Nothing stored; response lists each field and reason |
| AC-08 | form shows field errors | component | Each failing field shows its reason |
| AC-09 | same website or app store page as a launched or waiting product is blocked | unit | Blocked, whoever the Maker is; matches ignore case, trailing slash and tracking parameters |
| AC-09 | duplicate product is refused and offers relaunch or claim | integration | Nothing stored; response explains a product launches once; offers relaunch, or claim when unclaimed |
| AC-09 | Voter submits a duplicate and sees the relaunch offer | e2e-through-UI | Blocked screen explains and offers the next step |
| AC-10 | Ranker stars are fixed at 00:01 PT on the launch day | integration | The listing shows the stars as at 00:01 PT, unchanged until the reveal even when Ranker changes |
| AC-10 | naming a source repo does not change score or rank | integration | Same score and rank with and without the repo |
| AC-10 | listing shows the Ranker stars figure | component | Stars shown with the date they were taken |
| AC-11 | spam-flagged submission waits for a Moderator and never goes live | integration | State is waiting; absent from every launch day's board until approved |
| AC-11 | Maker sees a flagged submission as waiting for a Moderator | e2e-through-UI | My launches shows the waiting state |
| AC-11b | Moderator rejects a flagged submission with a reason | integration | Maker is told the reason; listing stays visible to the Maker as rejected |
| AC-11b | Maker fixes a rejected listing and sends it for review again | e2e-through-UI | The listing returns to waiting for a Moderator |
| AC-11b | a rejected listing cannot be sent for review twice without a fix | unit | Resubmit allowed only after a change |
| AC-12 | revealed day shows every launch in score order with whole-number scores | integration | Ranks and scores present; no raw count and no not-counted count for any product |
| AC-12 | Visitor opens a revealed day's results | e2e-through-UI | Ranks and whole-number scores only |
| AC-12 | results render with a correction note | component | Note shows the correction and its date |
| AC-12 | results page looks the same as its baseline | visual-regression | No rendered diff |
| AC-13 | long-standing account's vote outweighs a new account's vote | unit | Older account adds more; the new account's vote still adds something |
| AC-13 | trust weighting holds after a real reveal | integration | Same ordering of contributions in the stored result |
| AC-14 | proven-automation votes add nothing | unit | Zero contribution from those votes |
| AC-14 | automation never lowers a launch below what its other votes earn | unit | Score equals the score of the other votes alone |
| AC-14 | reveal of a launch with automated votes keeps its legitimate score | integration | Stored score equals the legitimate votes' score |
| AC-15 | not-counted votes' worth is rounded and grouped by reason, in order | unit | Each vote sits under one main reason in the order automated, coordinated groups, low-trust accounts; total rounded to whole votes |
| AC-15 | Maker's results show received votes and not-counted groups only | integration | No Voter identity and no rule detail in the response |
| AC-15 | Maker reads private launch results | e2e-through-UI | Votes received, not-counted worth by group, rank and awards shown |
| AC-15 | private results states render | component | Groups and totals shown; no per-vote data |
| AC-16 | non-Maker Voter sees only public rank and score | integration | Not-counted data absent from the response |
| AC-16 | non-Maker opens a launch's results | e2e-through-UI | Only rank and score are visible |
| AC-17 | non-Moderator is denied the queue, approval and ban | integration | Denied on each; the response does not reveal queue contents or whether a case exists |
| AC-17 | non-Moderator opens the queue address | e2e-through-UI | Denied screen with no queue content |
| AC-18 | ban needs recorded evidence that the Maker organized the votes | unit | Ban without evidence is refused |
| AC-18 | ban stops sign-in, voting and submitting and removes the launch from results | integration | Account blocked; that launch removed from its day's results; other listings stay |
| AC-18 | banned Maker is told by email and on next visit, and can appeal | integration | Email sent with the reason; account notice shows it; appeal accepted |
| AC-18 | upheld appeal restores everything | integration | Account, launch and results restored as before the ban |
| AC-18 | Moderator bans a Maker and the Maker sees the notice | e2e-through-UI | Notice with reason and appeal form on next visit |
| AC-19 | changed price on the pricing page marks the listing as changed | integration | Listing shows the price found, the change date and the last check date; the Maker is asked to update |
| AC-19 | changed-price listing renders its state | component | Price, change date, last check date and the Maker's ask shown |
| AC-20 | expired launch offer is not shown as available | unit | Offer hidden once the end date has passed |
| AC-20 | Visitor views a listing with an expired offer | e2e-through-UI | No offer shown as available |
| AC-21 | Moderator sees no vote detail while the day is sealed | integration | The response shows nothing about the votes |
| AC-21 | per-vote detail opens to Moderators after the reveal only | integration | Detail available after the reveal; not before |
| AC-21 | sealed case screen shows no vote detail | component | Vote-detail area absent while sealed |
| AC-22 | re-score within 3 days updates ranks and shows a correction | integration | New ranks stored; results show that and when they were corrected |
| AC-22 | after 3 days the day is final and awards are issued | integration | Re-score refused; awards issued |
| AC-22 | re-score changes only the votes proven bad | unit | Other votes keep their contribution |
| AC-23 | live launch refuses edits other than listing facts, and refuses moving its day | unit | Refused with the "locked when live" reason |
| AC-23 | launch day can move until 2 days before | unit | Allowed at 2 days before, refused after |
| AC-23 | edit of a live launch is refused by the endpoint | integration | Nothing stored; response explains the lock |
| AC-23 | Maker edits a live launch and sees the lock explanation | e2e-through-UI | Locked message; listing facts remain editable |
| AC-24 | report goes to the Moderator queue and the Voter is thanked | integration | Case created; Voter thanked |
| AC-24 | Voter is told the outcome when a Moderator decides | integration | Outcome (dismissed, fixed or removed, or ban review opened) reaches the Voter |
| AC-24 | Voter reports a listing from the listing page | e2e-through-UI | Dialog submits; thanks shown |
| AC-24 | report dialog states render | component | Reasons, validation and thanks shown |
| AC-25 | pasted link fills name, tagline, logo, platforms and price, each marked imported | integration | Fields filled from a local fake of the page; each marked as imported |
| AC-25 | each accepted link type is read (website, app store, package, source repo, Product Hunt) | contract | Each recorded page shape yields the expected fields |
| AC-25 | Voter pastes a link and edits an imported field | e2e-through-UI | Form shows imported marks and accepts changes |
| AC-26 | unreadable link keeps the link as the website and says so | integration | Message says the page could not be read; the website field holds the link; the rest is empty |
| AC-26 | link to a private or internal address is not fetched | integration | Nothing fetched; treated as unreadable |
| AC-26 | Voter pastes an unreadable link and fills the form by hand | e2e-through-UI | Form opens with the link as website |
| AC-27 | sealed badge says launching today and links to the listing, with no count and no rank | integration | Badge response carries no count and no rank |
| AC-27 | revealed badge shows final rank and date, then any award | integration | Rank, date and award present after the reveal |
| AC-27 | badge on the product's own site marks the listing verified | integration | Verified after the re-check finds the badge |
| AC-27 | sealed badge looks the same as its baseline | visual-regression | No rendered diff |
| AC-27 | Maker copies the badge code and verifies it | e2e-through-UI | Verified state shown after the check |
| AC-28 | awards go by score after the correction window only | unit | No award before the window ends |
| AC-28 | a period with fewer than 10 launches issues no award | unit | No award at 9 launches; awards at 10 |
| AC-28 | each award carries the date it was earned | integration | Stored award has a date |
| AC-29 | listing shows recent mentions with source, author, date and link | integration | Mentions shown from a local fake source |
| AC-29 | mentions have no effect on score or rank | integration | Score and rank identical with and without mentions |
| AC-29 | mention list renders | component | Source, author, date and link shown |
| AC-30 | claim-less launch or edit of an unclaimed listing is blocked | unit | Blocked with the claim explanation |
| AC-30 | unclaimed listing can be viewed but never launches and never takes votes | integration | Viewable; absent from any board; a vote is refused |
| AC-30 | claim with the claim code in a meta tag or in the well-known file on the product's site (the badge image alone does not prove a claim) | integration | Listing claimed after the check finds proof; claim fails without proof |
| AC-30 | Voter tries to launch an unclaimed listing and is shown how to claim | e2e-through-UI | Claim screen explains the claim code and where it goes (a meta tag or /.well-known/voto.txt); failure state shown when the check fails |
| AC-31 | submission to Ranker without a repo is not listed and points to Voto with the link | contract | Ranker side rejects the listing and returns a Voto link carrying the submitted link |

## Edge cases / error paths

- Vote cast at the exact lock second, one second before, one second after → expected: before accepted, at and after refused with the lock reason.
- Cast or take back a vote for a day already revealed → expected: refused; stored result unchanged.
- Same Voter casts the same vote twice in parallel → expected: one stored vote.
- Take back after a cast → expected: the vote is removed fully, including from the reveal inputs.
- Sealed-day probe over every surface (board, listing, results page, badge, feeds, exports, every API response, caches) → expected: no count, rank or moving signal; this is the daily seal probe and also runs per release.
- Vote cast with a failed or missing challenge token → expected: the vote is still stored and the Voter sees the normal sealed message (ADR-0006); at the reveal it carries lowered trust, so the seal stays silent.
- Login provider unavailable at sign-in → expected: the sign-in screen's error state shows; no session created.
- Pricing page cannot be read twice in a row → expected: the listing shows "price not checked".
- Pricing page cannot be read once → expected: previous price kept and the next check retried.
- Mentions source unavailable → expected: the previous mentions stay shown; no error on the listing.
- Import fetch of a private, internal or local address, or a redirect to one → expected: not fetched; treated as unreadable.
- Import page returns a huge body or never finishes → expected: cut off; treated as unreadable.
- Listing text with markup or script → expected: shown as plain text; links show their real destination.
- Fourth submission by one Maker in one launch day → expected: blocked by the rate limit; the response shape is an open gap in the contract (see handoff), so the test asserts only that nothing is stored.
- Flagged submission approved after 00:01 PT on its launch day → expected: follows the spec's stated default (moves to the next launch day the Maker picks); the test pins that default and is revisited if the open question changes.
- Tied launches at the reveal → expected: share a rank, ordered by the earlier submission (spec's stated default).
- Reveal alarm fires late or twice → expected: the day is revealed once; a second run changes nothing; the retry at 01:00 PT and the alert after 1 hour are asserted.
- Reveal job fails in the middle → expected: no partial results are shown; the day stays sealed until the job completes.
- Banned account tries to vote, submit or claim → expected: refused with the ban reason. The contract has responses for this but no flow (OQ-API-1, still open), so these tests build from the contract responses and the ACs.
- Relaunch request and resubmit after rejection → expected: tests build from the contract responses and the ACs (OQ-API-1, still open).
- Case already decided when a second Moderator decides → expected: refused with the already-decided response.
- Vote detail after its 30-day keep → expected: gone response.
- Appeal on a ban that is not the account's → expected: refused.

## Test data

- Seed strategy: builders for accounts, listings, launches, launch days, votes, cases, bans, claims and results, as listed in `data-model.md` "Test fixtures". All rows use fixed ids and the reserved `example.test` domain. The builders set account age and activity so trust tests use known weights. No fixtures go in the migrations.
- Integration dependency: an ephemeral real catalog database built from the promoted migrations, and an ephemeral real per-day vote store. Never a mocked store. Outside services (login, challenge check, mail, price source, mentions source, imported pages) are local fake servers that return real-shaped recorded responses.
- Clock: every test that touches a day boundary sets the controllable clock; none reads real time.
- Cleanup boundary: per-test for the per-day vote store (a fresh store per test), per-suite for the catalog database with table reset between tests. The e2e and UI suites reset both before each flow.

## NFR validation (load)

Only the numeric NFRs from spec.md §6 get a scenario. The rates, durations and sizes below are the plan's choice, derived from the spec's numbers.

- Latency p95 board and listing ≤ 400 ms → scenario: 50 requests per second against the cached board and listing for 5 minutes, assert p95 ≤ 400 ms and no errors.
- Latency p95 cast or take back a vote ≤ 300 ms → scenario: 50 casts and take backs per second for 5 minutes from distinct signed-in Voters, assert p95 ≤ 300 ms.
- Throughput ≥ 50 votes per second in a burst of up to 5 minutes → scenario: sustain 50 votes per second for 5 minutes (about 15,000 votes), assert an error rate of 0 and exactly one stored vote per Voter per launch afterwards.
- Reveal finished ≤ 15 min after 24:00 PT → scenario: reveal a day holding the 15,000 votes from the burst scenario, assert the job finishes within 15 minutes, with the logged start and finish.
- Import speed ≤ 5 s p95 → scenario: 1 import per second for 60 seconds against local fake pages, assert p95 ≤ 5 s.
- Seal integrity (0 counts or ranks exposed) → scenario: the sealed-day probe runs against every surface while the throughput scenario is running, assert zero hits.
- Availability 99.9% per month, price check cadence every 7 days, mentions freshness within 1 hour → these are operating measures, not load tests. The cadence and freshness are covered by the timed-job integration tests above with a controllable clock; availability is watched by the uptime check in production.

## CI placement

- On every PR: unit, contract, component, and the integration suite (the ephemeral stores start quickly). The seal-integrity check on every response and the contract lint also run here.
- On a schedule, nightly: e2e and e2e-through-UI, visual-regression.
- Pre-release: load, plus the sealed-day probe against the deployed preview.
- Daily in production: the sealed-day probe, as spec §6 asks.
