---
status: Draft
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
---

# Spec — voto

> **Glossary:** [CONTEXT](./CONTEXT.md)
> **Reference module / docs / channels used:** Flisk Ranker repo (README, schema), the Voto design mockup (home, product page, submit screens), and the owner interview.

## 1. Context

Makers of small products have one big public moment, launch day, and the best-known launch board for it rewards whoever brings the most votes early. Live counts make early leaders snowball, buying a top slot is a market, and when votes are removed nobody is told how many or why. Voters cannot trust the rank, and honest makers without a bought push lose to those with one. Flisk already ranks GitHub repos by stars gained (Flisk Ranker), but that only covers open source; most products people launch have no repo and need price and buying facts instead.

Now: the existing Ranker proved the audience and the daily-ranking habit, and the mockup for a board that covers any product is done. Competitor boards sell placement or tie-breaks, and none we found hides counts from makers or tells makers how many of their votes did not count.

Committed approach: a separate daily launch board, Voto, for any product. Every launch day is sealed: no counts, no ranks, a fresh shuffle for each person viewing the board. Each vote counts by the trust of the account that cast it, so automation counts nothing and new accounts count a little rather than being thrown out. After the day ends the rank is revealed; each Maker privately sees how many of their votes did not count, grouped into broad reasons, without the exact rules that would teach cheaters what to change. Bad votes never count against the product that received them.

Traceability:
- Owner decisions (2026-11-29): sign-in with GitHub or Google; submissions go live automatically unless a spam check flags them; free in the first version; listings with a source repo show Ranker stars with no rank effect; makers see totals by broad reason only; bad votes are dropped, never subtracted or shown publicly; trust-weighted votes; all launches go live at 00:01 PT; vote lock at 22:00 PT; comments out of v1; §7 KPI targets are owner guesses kept as placeholders.
- Clarify decisions (2026-11-29): Moderators see per-vote detail only after the reveal; a Maker's not-counted total is the missing trust in whole votes; trust comes from the sign-in provider's account age plus activity on Voto; a revealed day can be corrected for 3 days, then it is final; a ban blocks the account and pulls the launch the organized votes went to; a Maker's vote for their own launch counts zero; launch days are picked 2 to 60 days ahead and listings lock when live; Ranker stars freeze at the start of the launch day.
- Scope added at the owner's request during clarify (2026-11-29), carried over from Flisk Ranker and made Voto's own: one-link import (including a Product Hunt or app store page), launch badge and dated awards, live mentions, seeded unclaimed listings. Flisk Ranker becomes GitHub-repo-only; every other product belongs to Voto.
- Design decisions (2026-11-29): free hosting only; throughput and availability targets lowered to fit it; mentions refresh hourly only for recent launches.
- Decision override: the mockup's per-vote removal reasons and public "removed" counts are replaced by private totals by broad reason. Rationale: the failure-mode review rated per-vote reasons and public removed counts critical (they teach cheaters and let rivals shame competitors).

## 2. Goals

- Voters and makers trust that the revealed rank reflects real people's votes, not who bought or rallied the earliest push.
- Any product can launch, with buying facts (price, trial, offer, platforms) a visitor can rely on.
- Launching takes one link: Voto fills in the listing from what the product already publishes, and the Maker only checks it.
- Gaming does not pay: bought or automated votes add nothing to a score, and sending fake votes to a rival does not hurt the rival.

## 3. Non-goals

- Paid placement, paid launch days or sponsored slots in the first version; the board must first prove the fair rank is worth visiting. Not changed by the one free partner card under the board, which nobody can pay for (ADR-0015, 2026-12-26).
- Live counts or live ranks during a launch day for anyone, including Voto staff in the product's interface; seeing them would bring back the snowball.
- Publishing the exact anti-cheat rules or per-vote reasons; that disclosure is what lets cheaters adapt.
- Ranking open source repos by stars; that stays in Flisk Ranker, which keeps only GitHub repos and points every other product to Voto. Voto only shows Ranker stars on listings.
- Comments, discussions and maker Q&A threads in the first version; voting and listings come first.

## 4. User stories

### US-01: Browse today's sealed board
**As a** Visitor
**I want** to see today's launches with their listing facts but without counts or ranks
**So that** I judge products on what they are, not on who is winning

### US-02: Cast and take back a vote
**As a** Voter
**I want** to vote for any of today's launches and take a vote back until the vote lock
**So that** I can support products I like and change my mind

### US-03: Launch any product
**As a** Maker
**I want** to submit my product with its listing facts and pick a launch day
**So that** it launches with honest buying information even if it has no source repo

### US-04: See the revealed results
**As a** Visitor
**I want** to see each past launch day's final rank and scores after the reveal
**So that** I can find the products real people liked most

### US-05: Understand my not-counted votes
**As a** Maker
**I want** to see, after the reveal, how many of my launch's votes did not count, grouped by broad reason
**So that** I understand my result without being able to see or game the exact rules

### US-06: Keep the board clean
**As a** Moderator
**I want** to review flagged submissions, reports and ban appeals
**So that** spam stays off the board and no innocent Maker is punished for votes they did not organize

### US-07: Trust the listing facts
**As a** Visitor
**I want** a listing to tell me when its price was last checked and when it changed
**So that** I don't act on a stale price or an expired launch offer

### US-08: Import a product from one link
**As a** Maker
**I want** to paste one link (my website, an app store page, a package page, a source repo or a Product Hunt page) and get a filled-in listing
**So that** launching takes minutes and the listing facts start from what my product already publishes

### US-09: Show my launch on my own site
**As a** Maker
**I want** a launch badge that says I am launching today and later shows my result and any awards
**So that** my visitors can find and vote for my launch, and my result keeps working for me afterwards

### US-10: See who is talking about a product
**As a** Visitor
**I want** to see recent public posts that mention a product on its listing
**So that** I get real outside opinions while counts are sealed

### US-11: Claim a listing Voto already has
**As a** Maker
**I want** to claim the unclaimed listing Voto made for my product
**So that** I can correct it and launch it without starting over

### US-12: Report a problem
**As a** Voter
**I want** to report a listing that is spam or wrong, or a launch I believe is getting organized votes
**So that** Moderators can act on it

## 5. Acceptance criteria

### AC-01 (US-01) — happy path
**Given** a launch day is sealed and has several launches
**When** a Visitor opens the board
**Then** the Visitor sees every launch with its name, tagline, price summary, platforms and category, sees no vote count and no rank anywhere, and sees the launches in an order shuffled for that Visitor

### AC-02 (US-01) — domain invariant
**Given** a Maker is signed in and their product is launching today
**When** the Maker opens their own listing or the board while the day is sealed
**Then** the Maker sees no vote count and no rank for their launch or any other, exactly as other Voters do

### AC-03 (US-02) — happy path
**Given** a Voter is signed in and a launch is live today before the vote lock
**When** the Voter votes for it
**Then** the system records the vote, marks the launch as voted by this Voter, and tells the Voter that the vote opens with all others after the day ends

### AC-04 (US-02) — domain invariant
**Given** a Voter voted for a launch earlier today
**When** the Voter tries to vote for the same launch again
**Then** the system keeps one vote only and shows the Voter they already voted, with the option to take it back

### AC-05 (US-02) — domain invariant
**Given** the vote lock for today has passed
**When** a Voter tries to cast or take back a vote for today's launch
**Then** the system blocks it and tells the Voter that votes for today locked at 22:00 Pacific Time

### AC-06 (US-02) — authorization
**Given** a Visitor is not signed in
**When** the Visitor tries to vote
**Then** the system does not record a vote and asks the Visitor to sign in with a GitHub or Google account first

> Accepted gap (user-delegated decision): until login.flisk.si supports Google, the sign-in screen offers GitHub only (`LOGIN_PROVIDERS` defaults to `github`, configurable). Follow-up: add Google to login.flisk.si, then set `LOGIN_PROVIDERS = "github,google"`.

### AC-07 (US-03) — happy path
**Given** a Voter is signed in
**When** the Voter submits a product with a name, an optional tagline, website, category, kind, platforms, pricing model and a launch day from 2 to 60 days ahead
**Then** the system creates the listing, makes the Voter its Maker, confirms the launch day, and says the launch goes live at 00:01 Pacific Time that day

### AC-08 (US-03) — error
**Given** a Voter is submitting a product
**When** the Voter picks a paid pricing model but leaves the price empty, or gives a tagline longer than seventy characters, or gives a launch offer without an end date, or picks a launch day sooner than 2 days or later than 60 days ahead
**Then** the system blocks the submission and names each field that needs fixing and why

### AC-09 (US-03) — domain invariant
**Given** a product has already launched or is waiting to launch
**When** any Maker, the same or another, submits a product with the same website or the same app store page
**Then** the system blocks it, explains that a product launches once, and offers to ask a Moderator for a relaunch after a material change, or to claim the listing if it is unclaimed

### AC-10 (US-03) — cross-context
**Given** a Maker names a source repo that Flisk Ranker tracks
**When** the listing is shown
**Then** the listing shows the repo's total Ranker stars as they stood at 00:01 PT on the launch day, unchanged until the reveal, and the launch's score and rank are the same as they would be without the repo

### AC-11 (US-03) — error
**Given** a submission is flagged by the automatic spam check
**When** the Maker views their submission
**Then** the Maker sees that it is waiting for a Moderator, and the launch does not go live on any launch day until a Moderator approves it

### AC-12 (US-04) — happy path
**Given** a launch day has ended and its reveal has run
**When** a Visitor opens that day's results
**Then** the Visitor sees every launch in order of score with its rank and its score as a whole number, and sees no raw vote count and no count of not-counted votes for any product

### AC-13 (US-04) — domain invariant
**Given** two Voters cast votes for the same launch, one from a long-standing active account and one from an account created today with no other activity
**When** the day is revealed
**Then** the long-standing account's vote adds more to the score than the new account's vote, and the new account's vote still adds something

### AC-14 (US-04) — domain invariant
**Given** a launch received votes from proven automation
**When** the day is revealed
**Then** those votes add nothing to the score, and the launch's score is never lowered below what its other votes earn

### AC-15 (US-05) — happy path
**Given** a Maker's launch day has been revealed and some of the launch's votes did not count fully
**When** the Maker opens the results for their launch
**Then** the Maker sees how many votes they received, how many votes' worth did not count (the missing trust, rounded to whole votes), split into broad reason groups (automated, coordinated groups, low-trust accounts, each vote under one main reason in that order), and never sees which Voter cast which vote or the exact rule that applied

### AC-16 (US-05) — authorization
**Given** a Voter is not the Maker of a launch
**When** the Voter opens that launch's results
**Then** the Voter sees only the public rank and score, and nothing about that launch's not-counted votes

### AC-17 (US-06) — authorization
**Given** a Voter or Maker is not a Moderator
**When** they try to open the review queue, approve a flagged submission or ban an account
**Then** the system denies it and does not reveal what is in the queue

### AC-18 (US-06) — domain invariant
**Given** a launch received many votes from automation or a coordinated group
**When** a Moderator considers banning its Maker
**Then** the system allows a ban only when the Moderator records evidence that the Maker organized the votes; the ban stops the account from signing in, voting and submitting, removes that launch from its day's results, and leaves the Maker's other listings in place; the Maker is told the ban and the reason by email and on their next visit and can appeal; an upheld appeal restores everything

### AC-19 (US-07) — cross-context
**Given** a listing's pricing page now shows a different price than the listing
**When** the scheduled price check runs
**Then** the listing is marked as changed, showing the price found, the date it changed and the date of the last check, and the Maker is asked to update the listing

### AC-20 (US-07) — domain invariant
**Given** a listing has a launch offer whose end date has passed
**When** a Visitor views the listing
**Then** the launch offer is no longer shown as available

### AC-03b (US-02) — domain invariant
**Given** a Maker's own product is launching today
**When** the Maker votes for it
**Then** the vote is accepted like any other but adds nothing to the score, and is not listed under any not-counted reason

### AC-11b (US-03) — error
**Given** a flagged submission is waiting for a Moderator
**When** the Moderator rejects it
**Then** the Maker is told the reason, the listing stays visible to the Maker as rejected, and the Maker can fix it and send it for review once more

### AC-21 (US-06) — authorization
**Given** a launch day is sealed
**When** a Moderator tries to see the votes of any launch that day
**Then** the system shows nothing about them; per-vote detail (which accounts voted, when, and how they cluster) opens to Moderators only after the reveal

### AC-22 (US-04) — domain invariant
**Given** a launch day was revealed less than 3 days ago
**When** a Moderator proves that votes on it came from automation or organized voting
**Then** the system re-scores the day, updates its ranks, and shows Visitors that the results were corrected and when; after 3 days the day is final and its awards are issued

### AC-23 (US-03) — domain invariant
**Given** a Maker's launch is live today
**When** the Maker tries to change anything other than its listing facts, or to move its launch day
**Then** the system blocks it and explains that the listing locked when the launch went live; the launch day itself could be moved until 2 days before

### AC-24 (US-12) — happy path
**Given** a Voter is signed in
**When** the Voter reports a listing as spam or wrong, or reports a launch as getting organized votes, with a short reason
**Then** the report goes to the Moderators' queue, the Voter is thanked, and the Voter is told the outcome once a Moderator decides (dismissed, listing fixed or removed, or a ban review opened)

### AC-25 (US-08) — happy path
**Given** a Voter has a link to their product (a website, an app store page, a package page, a source repo or a Product Hunt page)
**When** the Voter pastes it on the submit screen
**Then** the form is filled with the name, tagline, logo, platforms and, where a pricing page can be read, the pricing model and price, each field marked as imported so the Maker can check and change it before submitting

> Clarification (AC-07, AC-25, user-delegated decision): a website on a host that holds many products (GitHub, GitLab, a package index, Product Hunt, an app store) is refused as a product's website; the form tells the Maker to give the product's own site or its store page. A link to such a page still fills the facts.
>
> Clarification (AC-25, AC-09, user-delegated decision, review lap 3): the hosts refused as a product's website are exactly these, as the host itself or any page on it: `github.com`, `gitlab.com`, `bitbucket.org`, `codeberg.org`, `npmjs.com`, `pypi.org`, `crates.io`, `rubygems.org`, `pkg.go.dev`, `producthunt.com`, `apps.apple.com`, `itunes.apple.com`, `play.google.com` (and their subdomains), and, as the bare host only, `github.io`, `gitlab.io`, `bitbucket.io`, `codeberg.page`, `sites.google.com`, `docs.google.com`, `drive.google.com`, `chromewebstore.google.com`, `chrome.google.com`, `addons.mozilla.org`, `marketplace.visualstudio.com`, `gumroad.com`, `linktr.ee`, `notion.so`, `medium.com`, `itch.io`, `youtube.com`, `x.com`, `twitter.com`, `facebook.com`, `linkedin.com`, `instagram.com`, `t.me`. A Maker's own subdomain on a host that gives every owner one (`alice.github.io`, `alice.gitlab.io`, `alice.gumroad.com`, `alice.itch.io`) is fine, and one product there is told apart from another by the first path segment (`alice.github.io/one` and `alice.github.io/two` are two products; Gumroad's `/l/<name>` counts both segments). The list is in `src/domain/launch/product-key.ts`.

### AC-26 (US-08) — error
**Given** a Voter pastes a link Voto cannot read
**When** the import runs
**Then** the system says it could not read that page, keeps the link as the website, and lets the Voter fill the fields in by hand

### AC-27 (US-09) — cross-context
**Given** a Maker placed the Voto launch badge on their website
**When** someone views that website on the launch day and after the reveal
**Then** while sealed the badge says the product is launching on Voto today and links to the listing, without any count or rank; after the reveal it shows the final rank and date, and later any award earned; the listing is marked verified because the badge is on the product's own site

### AC-28 (US-09) — domain invariant
**Given** a day, week or month of launches has ended
**When** awards for it are issued
**Then** awards go only by score after the correction window, only for a period that had at least 10 launches, and each award carries the date it was earned

### AC-29 (US-10) — cross-context
**Given** public posts on outside discussion sites mention a product's name or website
**When** a Visitor opens the product's listing
**Then** the listing shows the most recent mentions with their source, author, date and a link to the original post, and they have no effect on score or rank

### AC-30 (US-11) — authorization
**Given** Voto made an unclaimed listing for a product
**When** a Voter tries to launch it or edit it without proving they run the product's website
**Then** the system blocks it and explains how to claim it by placing a claim code on that website, in a `<meta name="voto-claim">` tag or in `/.well-known/voto.txt` (the badge image alone does not prove a claim, because anyone can print its link in a comment: review lap 2, R28); until claimed the listing can be viewed but never launches and never takes votes

**AC-31 (US-03) moved to the Ranker hand-over (user decision, 2026-11-29).** This behaviour happens on Flisk Ranker, in another repository, so Voto cannot test it. It is no longer an acceptance criterion of this spec. It lives as hand-over acceptance in [docs/ranker-handoff.md](../../ranker-handoff.md), "Acceptance for the Ranker repo (AC-31)". Voto's receiving side (a Ranker redirect arrives with the link filled in) stays tested under US-03.

## 6. Non-functional requirements

| Aspect | Target | Measurement |
|---|---|---|
| Latency p95, board and listing page load | ≤ 400 ms at the edge | real-user timing, weekly |
| Latency p95, cast or take back a vote | ≤ 300 ms | server timing per request |
| Reveal finished after a launch day ends | ≤ 15 min after 24:00 PT | reveal job start/finish log |
| Availability, board and voting | 99.9% per month while under the hosting plan's daily request limit | uptime check every minute |
| Seal integrity | 0 counts or ranks of a sealed day exposed through any page, feed, badge, export or response | automated test on every release plus a daily probe |
| Vote integrity | each Voter has at most one vote per launch; taking back a vote removes it fully | invariant check at reveal |
| Price check cadence | every listing with a pricing page checked at least every 7 days, per plan and currency; after 2 failed reads the listing shows "price not checked" | price-check log |
| Mentions freshness | for launches live today or in the past 7 days, new mentions appear within 1 hour of being posted; for other listings within 7 days | mention fetch log |
| Import speed | a pasted link fills the form within 5 s p95 | import timing |
| Import limits | at most 20 imports an hour per person and 300 imports a day for the whole site; one more is refused with "rate limited" before any outside page is read (user decision, review lap 2, ASK 11) | import hit counts in D1 |
| Per-person import cap | at most 40 imports a day for one person, so one account cannot use up the site's 300 for everybody (user-delegated, ASK 15; the code was already `IMPORTS_PER_ACCOUNT_PER_DAY`) | import hit counts in D1 |
| Usage query failed | when the usage query itself fails (a wrong or expired token), the owner gets one "usage query failed" email a day instead of silence (user-delegated, ASK 15) | daily alert row `usage-failed:<day>` in `job_run` |
| Usage alerts off | while no analytics token is set, the owner gets one "usage alerts are off" email a week that says to read the request and D1 numbers by hand (user decision, ASK 11) | weekly alert row in `job_run` |
| Vote trust, failed browser check | a vote whose Turnstile check failed or could not run keeps half of its trust (`unverified_factor` 0.5), never zero (ADR-0006; accepted, user-delegated) | unit test of the score; reveal log |
| Vote signals thresholds | a headless or webdriver user agent counts as proven automation; one network is the /24 of an IPv4 address or the /48 of an IPv6 address; in the sample rules 3 votes from one network within 60 seconds are one coordinated group. The live thresholds are the deploy-time secret of ADR-0011 (accepted, user-delegated) | `test/fixtures/trust-rules.sample.ts`, rules secret `version` |
| Throughput, votes | ≥ 50 votes per second in a burst of up to 5 minutes | load test before launch |

## 6.1 Security / privacy

- **Data classification:** internal. Votes and trust signals are not public and must never be tied to a Voter outside Voto's own scoring.
- **Personal data touched:** Voter account id, display name and avatar from GitHub or Google (low); email if the provider gives it (medium, never shown); account age and activity signals used for vote trust (medium, never shown); Maker name shown on listings (public by the Maker's choice).
- **AuthZ/AuthN impact:** sign-in required to vote or submit; a Maker can edit only their own listing; only Moderators can see the review queue, approve flagged submissions, ban or decide appeals; not-counted totals are visible only to the launch's Maker and Moderators; per-vote detail is visible only to Moderators and only after the reveal; claiming a listing needs proof of control of the product's website.
- **Abuse cases:**
  - Leak of sealed counts (any surface): deny; sealed-day votes and signals are stored, but shown on no surface to anyone, Moderators included, until the reveal.
  - Rival sends fake votes to a competitor: those votes add nothing, are never shown publicly, and cannot trigger a ban without Moderator evidence.
  - Cheater probes the filter by reading reasons: only broad totals after the reveal, never per vote or per rule.
  - Spam submissions and resubmissions: automatic spam check, one launch per product identified by its website or app store page across all Makers, rate limit of 3 submissions per Maker per launch day.
  - Hijacking a seeded listing: claim needs a claim code in a meta tag or in /.well-known/voto.txt on the product's own website.
  - Import used to fetch internal or private addresses: only public web pages are fetched.
  - Injection through listing text or links: all Maker text shown as plain text; links shown with their real destination.
- **Ban reason shown to the Maker (user-delegated decision):** the Maker sees a generic reason (votes on the launch were organized), never the Moderator's evidence; the evidence is read only with the Maker's appeal by a Moderator.
- **Security review:** Required (new public service, new sign-in boundary, new personal data, anti-cheat logic).

## 7. Metrics / KPIs

- **Launches per week** — baseline: 0, target: 50 within 60 days of opening (placeholder, owner guess).
- **Voters casting at least one vote per launch day** — baseline: 0, target: 300 daily within 90 days (placeholder, owner guess).
- **Share of score from established accounts** — baseline: TBD (measured from the first 14 launch days), target: at least 70% of total score from accounts trusted fully, within 90 days (placeholder, owner guess).
- **Makers who launch again or refer another Maker** — baseline: 0, target: 25% of Makers within 90 days (placeholder, owner guess).
- **Appeals upheld** (a ban reversed) — baseline: 0, target: under 1 per month; a higher rate means the trust rules punish innocent Makers.
- **Listings with a stale price** (pricing page differs and Maker has not answered in 7 days) — baseline: 0, target: under 5% of live listings.

## 8. Open questions

- [ ] How many launches can one launch day hold before the shuffle hides good products? Default now: no cap; revisit when a day passes 40 launches. — owner: odykyi, due: before sdd:design
- [ ] Should a Voter see their own vote trust? Default now: no, it would teach the trust rules. — owner: odykyi, due: before sdd:screens
- [ ] What rank do tied launches get at the reveal? Default now: tied launches share a rank, ordered by the earlier submission. — owner: Tech Lead, due: before sdd:tasks
- [ ] What happens to a flagged launch a Moderator approves after 00:01 PT on its launch day? Default now: it moves to the next launch day the Maker picks. — owner: odykyi, due: before sdd:clarify
- [ ] Are the §7 KPI targets right? They are owner guesses, not measured. Default now: keep as written. — owner: odykyi, due: before sdd:clarify
- [ ] Does a relaunch need only a Moderator's approval, or also a minimum time since the first launch? Default now: a material change plus Moderator approval; a minimum of 6 months is the option being asked. — owner: odykyi, due: before sdd:clarify
