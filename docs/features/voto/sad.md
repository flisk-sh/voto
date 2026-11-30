---
status: Draft
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
target_surfaces: [web-frontend, backend-service, worker]
---

# Software Architecture Document — voto

## 1. Introduction and goals

**Intent.** Voto is a daily launch board for any product (software, apps, hardware, services) at voto.flisk.si. Voters and Makers must be able to trust that the revealed rank reflects real people's votes, not who bought or rallied the earliest push; any product can launch from one link with buying facts a Visitor can rely on; and gaming does not pay, because bought or automated votes add nothing and fake votes sent to a rival do not hurt the rival. It runs entirely on free hosting tiers.

**Top-3 quality goals (1-liners; full scenarios in §10):**

1. **Seal integrity** — no count, rank or moving signal of a sealed day reaches any surface before the reveal.
2. **Vote integrity and fair scoring** — one vote per Voter per launch, the vote lock holds, and the reveal is finished on time with trust-weighted scores.
3. **Fits the free tier** — the board stays fast and up at the spec's targets inside the free hosting limits.

**Stakeholders.**

| Role | Interest | Sign-off owner? |
|---|---|---|
| Visitor | Browses the sealed board and revealed results | No |
| Voter | Casts and takes back votes; reports problems | No |
| Maker | Launches and claims listings; reads private results; places the badge | No |
| Moderator | Reviews flagged submissions, reports, appeals; bans with evidence | No |
| Tech Lead (odykyi) | SAD approval, free-tier budget | Yes |
| Security Lead | Seal, trust rules, sign-in, outside fetching | Yes |

## 2. Constraints

**Technical.**
- Cloudflare Workers, **free plan only** (owner decision 2026-11-29). Limits to design for, to be re-checked against Cloudflare's current published limits before `tasks`: 100,000 Worker requests per day, 10 ms CPU per request, 50 outside calls per request, a small number of cron triggers per account (shared with Ranker and other Flisk Workers).
- D1 (free): 5 million rows read and 100,000 rows written per day, 5 GB.
- Re-checked against Cloudflare's published limits on 2026-11-29 (T1): 100,000 requests per day, 10 ms CPU per request, 50 outside calls per request, 5 cron triggers per account, D1 5 million rows read, 100,000 rows written, 5 GB. No number moved; §7 thresholds stay.
- Durable Objects with SQLite storage (available on the free plan); their free daily request, duration and storage limits must be re-checked with the Worker limits before `tasks`. Scoring runs inside a Durable Object alarm, which has a much larger CPU allowance than a Worker request.
- Workers AI free daily allowance; Cloudflare Turnstile (free); Workers Static Assets for scripts, styles and fonts.
- No paid queues; timed work runs from cron triggers.
- TypeScript, React 19, React Router 7 (framework mode) on the Workers runtime; Astryx `@astryxdesign/core` with the theme-voto theme on theme-neutral (see `docs/design-system.md`).
- Bun for local scripts and tests, as in Ranker.

**Organisational.**
- Solo maintainer plus agents; no fixed deadline. Size L.
- Zero hosting spend. Any free email service tier is the only outside account added.

**Conventions.**
- Same house style as Flisk Ranker: one Worker per product, `wrangler.toml`, `schema.sql` plus `migrations/`, `bun test`, GEL guards in CI.
- Plain-English UI copy; Pacific Time with the reader's local time beside it.

**Regulatory / external.**
- Personal data limited to what GitHub or Google sign-in gives (spec §6.1). A Voter can delete their account; their votes on revealed days stay as anonymous weight in final scores.
- Outside pages are fetched only from public web addresses (ADR-0014).

## 3. Context and scope

Voto is one public website plus its background jobs. People sign in through the shared Flisk login, vote and submit; Voto reads product pages, app store pages, Product Hunt pages and pricing pages, shows mentions from outside discussion sites, shows Ranker stars, and emails Makers about the few events that matter.

<!-- brownfield: N/A — greenfield repo. Sibling Flisk Ranker (Cloudflare Worker + D1) read for conventions and lessons: catalog caching to stay under D1 free reads, one-link import, mentions, badges. -->

**External systems (in / out):**

| Actor or system | Type | Interaction |
|---|---|---|
| Visitor, Voter, Maker, Moderator | Person | Use voto.flisk.si in a browser |
| Flisk Login (login.flisk.si) | System (internal, other repo) | GitHub and Google sign-in; returns a short-lived signed token that must include the provider account's creation date (needed for vote trust) |
| Flisk Ranker (ranker.flisk.si) | System (internal, other repo) | Supplies stars for a repo; sends repo-less products to Voto; source of seeded listings |
| Cloudflare Turnstile | System (external) | Checks each vote comes from a real browser |
| Cloudflare Workers AI | System (external) | Reads a price off a pricing page when no structured data exists |
| Product websites, app stores, Product Hunt | System (external) | Read for import, price checks, badge and claim checks |
| Hacker News, Bluesky search | System (external) | Read for mentions |
| Email service (free tier) | System (external) | Sends ban, rejection, price-change and appeal-outcome emails to Makers, and operational alerts to the owner |

**C4 Context (L1):**

```mermaid
C4Context
    title voto — System Context

    Person(visitor, "Visitor", "browses the sealed board and results")
    Person(voter, "Voter or Maker", "votes, launches, claims, reports")
    Person(moderator, "Moderator", "reviews, corrects, bans with evidence")

    System(voto, "Voto", "daily launch board with sealed, trust-weighted votes")

    System_Ext(login, "Flisk Login", "GitHub and Google sign-in")
    System_Ext(ranker, "Flisk Ranker", "repo stars, seeded listings, redirects")
    System_Ext(turnstile, "Cloudflare Turnstile", "per-vote browser check")
    System_Ext(ai, "Cloudflare Workers AI", "price reading fallback")
    System_Ext(web, "Product sites and stores", "import, price, badge, claim")
    System_Ext(talk, "Hacker News and Bluesky", "mentions")
    System_Ext(mail, "Email service", "transactional email")

    Rel(visitor, voto, "Browses", "HTTPS")
    Rel(voter, voto, "Votes and submits", "HTTPS")
    Rel(moderator, voto, "Moderates", "HTTPS")
    Rel(voto, login, "Signs people in", "HTTPS redirect")
    Rel(voto, ranker, "Reads stars, gets seeds", "HTTPS")
    Rel(voto, turnstile, "Verifies vote tokens", "HTTPS")
    Rel(voto, ai, "Reads prices", "Workers binding")
    Rel(voto, web, "Fetches public pages", "HTTPS")
    Rel(voto, talk, "Searches mentions", "HTTPS")
    Rel(voto, mail, "Sends notices", "HTTPS")
```

The trust boundary is the Voto Worker: every outside page, token and form value is checked before use; nothing outside reads votes.

## 4. Solution strategy

**Target surfaces.** `web-frontend` (the server-rendered site), `backend-service` (the vote, submit and moderation API inside the same Worker), `worker` (timed jobs: freeze Ranker stars at the day's start, reveal hand-off, issue awards after the correction window, price checks, mentions, seeding, scheduled badge re-checks). All three ship as **one Cloudflare Worker** (ADR-0001). **UI architecture:** server-rendered React 19 with hydration via React Router 7 framework mode, Astryx components (ADR-0002).

**Top strategic choices:**

1. **Free tier as a design force** — one Worker, one cron dispatcher, small batches of outside calls, and cached page snapshots so most requests cost almost no CPU and no database reads (ADR-0001, ADR-0008, ADR-0009).
2. **The seal is structural, not a promise** — each launch day's votes live in their own Durable Object, the single authoritative store of votes and the place the vote lock is enforced. Before the reveal its only operations are cast, take back, and "did I vote"; no code path can read a sealed tally. It scores the day itself in an alarm after 24:00 PT and keeps votes and signals for 30 days (correction window plus Moderator review), then deletes them; only scores, ranks and Maker totals go to D1 (ADR-0003). The board is one cached page shuffled in the browser, so nothing per person or per count is ever rendered on the server (ADR-0004).
3. **Collect at vote, judge at reveal** — each vote stores a few signals and a Turnstile result; trust is computed once after 24:00 PT with rules whose thresholds are kept out of the public code, so rules can change without touching live voting and cheaters cannot read them (ADR-0005, ADR-0006, ADR-0011).
4. **Shared Flisk pieces, clean split from Ranker** — sign-in through login.flisk.si with Google added (ADR-0007); Ranker becomes repo-only and its website-only products seed Voto as unclaimed listings (ADR-0013).

## 5. Building block view

One Worker, modular inside: a thin routes layer (pages and API), domain modules with no Cloudflare imports, and adapters for storage and outside calls. Domain logic stays testable with `bun test` and fake adapters, as in Ranker.

**Internal decomposition:**

```
src/
├── app/            React Router 7 routes, loaders, actions; Astryx UI with theme-voto
├── api/            vote, submit, claim, report, moderation actions (server side)
├── domain/
│   ├── launch/     launch day, PT calendar, listing lock, one-launch rule
│   ├── vote/       cast, take back, vote lock, self-vote
│   ├── trust/      signals, trust scoring, not-counted grouping (rules injected)
│   ├── listing/    listing facts, price check state, claims
│   └── moderation/ queue, cases, bans, appeals, corrections
├── adapters/
│   ├── d1/         catalog, results, moderation tables
│   ├── dayvotes/   the per-day Durable Object
│   ├── fetcher/    guarded outside fetch (import, price, badge, claim, mentions)
│   ├── ai/         Workers AI price reader
│   ├── login/      Flisk Login token check
│   ├── turnstile/  vote token check
│   └── mail/       email service client
├── jobs/           cron dispatcher and each job (stars freeze, awards, price, mentions, seed, badge re-check)
└── worker.ts       entry: fetch, scheduled, Durable Object export
```

**C4 Container (L2):**

```mermaid
C4Container
    title voto — Containers

    Person(person, "Visitor, Voter, Maker, Moderator")

    Container_Boundary(voto, "Voto Worker") {
        Container(webapp, "Web frontend", "React 19, React Router 7, Astryx", "server-rendered pages, browser shuffle")
        Container(api, "Backend service", "TypeScript on Workers", "vote, submit, claim, report, moderation")
        Container(jobs, "Timed jobs", "Workers cron", "stars freeze, awards, price checks, mentions, seeding, badge re-checks")
        ContainerDb(catalog, "Catalog", "D1", "listings, launches, results, moderation, accounts")
        ContainerDb(dayvotes, "Day votes", "Durable Object per launch day", "sealed votes, vote lock, reveal scoring alarm")
        Container(cache, "Page snapshots", "Cache API and Static Assets", "cached board, listing and badge renders")
    }

    System_Ext(login, "Flisk Login", "sign-in")
    System_Ext(turnstile, "Cloudflare Turnstile", "vote check")
    System_Ext(ai, "Workers AI", "price reading")
    System_Ext(outside, "Outside sites", "products, stores, mentions, Ranker")
    System_Ext(mail, "Email service", "notices")

    Rel(person, webapp, "Uses", "HTTPS")
    Rel(webapp, cache, "Reads snapshots")
    Rel(webapp, api, "Calls actions")
    Rel(api, dayvotes, "Cast, take back, did I vote")
    Rel(api, catalog, "Reads and writes")
    Rel(api, login, "Checks sign-in token")
    Rel(api, turnstile, "Verifies vote token")
    Rel(api, outside, "Import, badge verify, claim check on demand", "HTTPS")
    Rel(api, ai, "Reads price during import")
    Rel(dayvotes, catalog, "Writes scores, ranks, maker totals at reveal")
    Rel(jobs, dayvotes, "Checks the reveal finished")
    Rel(jobs, catalog, "Writes results and facts")
    Rel(jobs, outside, "Fetches pages", "HTTPS")
    Rel(jobs, ai, "Reads prices")
    Rel(jobs, mail, "Sends notices")
```

## 6. Runtime view

**Critical flow 1: cast a vote on a sealed day**

```mermaid
sequenceDiagram
    actor Voter
    participant Web as Web frontend
    participant API as Backend service
    participant TS as Turnstile
    participant Day as Day votes
    Voter->>Web: taps Vote on a launch
    Web->>API: cast vote with Turnstile token
    API->>API: check sign-in
    API->>TS: verify token
    TS-->>API: passed or failed, recorded as a signal
    API->>Day: cast vote with signals
    Day-->>API: recorded, already voted, or locked after 22:00 PT
    API-->>Web: your vote is sealed
    Web-->>Voter: button shows Sealed
```

**Critical flow 2: reveal after the day ends**

```mermaid
sequenceDiagram
    participant Day as Day votes
    participant Trust as Trust scoring
    participant DB as Catalog
    participant Cron as Timed jobs
    participant Cache as Page snapshots
    Day->>Day: alarm after 24:00 PT closes the day
    Day->>Trust: score each vote with current rules
    Trust-->>Day: trust per vote and not-counted groups
    Day->>DB: write scores, ranks, maker totals
    Day->>DB: mark day revealed with correction window end
    Cron->>DB: next tick sees the reveal
    Cron->>Cache: drop sealed snapshots
```

Votes and signals stay in the Day votes object for 30 days so Moderators can review per-vote detail and re-score within the correction window; then they are deleted.

### Runtime flows by user story

Participants below are generic: `user`, `ui`, `service`, `data-store` (catalog or day votes, named in the label), `external-system`, and `scheduler` for timed starts. Persist notes mark every write for `data-model`.

### US-01: Browse today's sealed board

```mermaid
sequenceDiagram
    autonumber
    actor U as user
    participant UI as ui
    participant S as service
    participant D as data-store catalog
    Note over U,S: Precondition: today is a sealed launch day (SCR-01)
    U->>UI: opens today's board
    UI->>S: asks for today's board snapshot
    alt snapshot cached for today and sealed state
        S-->>UI: cached board, same for everyone, no counts or ranks
    else no snapshot yet
        S->>D: reads today's launches with listing facts
        D-->>S: launches
        S->>S: renders the board and caches it keyed by day and seal state
        S-->>UI: board, no counts or ranks
    end
    UI->>UI: orders launches with a seed from the person and the day
    UI-->>U: shows the shuffled board, a Maker sees the same view
    alt no launches yet
        UI-->>U: shows when the next launch day starts
    end
    Note over U,S: Postcondition: nothing per person or per count was rendered on the server
```

### US-02: Cast and take back a vote

```mermaid
sequenceDiagram
    autonumber
    actor U as user
    participant UI as ui
    participant S as service
    participant X as external-system browser check
    participant V as data-store day votes
    Note over U,S: Precondition: a launch is live today (SCR-03 or SCR-01)
    U->>UI: taps Vote
    alt not signed in
        UI-->>U: sends to sign-in, then back to finish the vote
    else signed in
        UI->>S: cast vote with browser check token
        S->>X: verify browser check token
        X-->>S: passed or failed, kept as a signal
        S->>V: cast vote with signals
        alt after the 22:00 PT vote lock
            V-->>S: locked
            S-->>UI: votes for today locked at 22:00 PT
        else already voted for this launch
            V-->>S: already voted
            S-->>UI: already voted, offer take back
        else first vote
            Note over S,V: persists vote with signals for this voter and launch
            V-->>S: recorded
            S-->>UI: your vote is sealed until the reveal
        end
    end
    opt Voter takes the vote back before the lock
        U->>UI: taps take back
        UI->>S: take back vote
        S->>V: remove vote
        Note over S,V: persists removal, the vote is gone fully
        V-->>S: removed
        S-->>UI: vote removed
    end
    Note over S,V: A Maker voting for their own launch is recorded like any vote and scored zero at reveal
    Note over U,S: Postcondition: at most one vote per voter per launch, no count returned
```

### US-03: Launch any product

```mermaid
sequenceDiagram
    autonumber
    actor M as user Maker
    participant UI as ui
    participant S as service
    participant D as data-store catalog
    Note over M,S: Precondition: signed in, on the listing form (SCR-06), possibly prefilled from import or from a Ranker redirect
    M->>UI: submits the listing with a launch day
    UI->>S: submit listing
    S->>S: validates fields and launch day 2 to 60 days ahead
    alt invalid fields or launch day out of range
        S-->>UI: names each field to fix and why
    else valid
        S->>D: looks up the product by website host or app store page
        D-->>S: existing listing or none
        alt already launched or waiting
            S-->>UI: blocked, a product launches once, offer relaunch request
        else unclaimed listing exists
            S-->>UI: send the Maker to claim it
        else new product
            S->>S: runs the automatic spam check
            S->>D: saves listing and launch, Maker as owner
            Note over S,D: persists listing, launch with day and state scheduled or flagged
            alt flagged by spam check
                S-->>UI: waiting for a Moderator, will not go live until approved
            else clean
                S-->>UI: scheduled, goes live at 00:01 PT on the day
            end
        end
    end
    opt Maker edits later
        M->>UI: changes the listing
        UI->>S: save changes
        S->>D: reads launch state and day
        alt launch is live today
            S-->>UI: listing locked, only listing facts can change
        else moving the launch day less than 2 days before
            S-->>UI: blocked, the day can move until 2 days before
        else allowed
            S->>D: saves the change
            Note over S,D: persists listing change and drops its cached snapshot
            S-->>UI: saved
        end
    end
    Note over M,S: Postcondition: one launch per product across all Makers
```

### US-04: See the revealed results

```mermaid
sequenceDiagram
    autonumber
    actor U as user
    participant UI as ui
    participant S as service
    participant D as data-store catalog
    Note over U,S: Precondition: the day was revealed by its day votes alarm (critical flow 2)
    U->>UI: opens a past day's results (SCR-02)
    UI->>S: asks for that day's results
    S->>D: reads ranks, whole-number scores, correction state
    D-->>S: results
    alt day still sealed
        S-->>UI: redirect to today's board
    else within the 3-day correction window
        S-->>UI: ranks and scores, may still be corrected, corrected date if any
    else final
        S-->>UI: final ranks, scores and awards
    end
    UI-->>U: shows ranks and scores, no raw counts, no not-counted numbers
    Note over U,S: Postcondition: scores already reflect vote trust, automation added nothing
```

### US-05: Understand my not-counted votes

```mermaid
sequenceDiagram
    autonumber
    actor U as user
    participant UI as ui
    participant S as service
    participant D as data-store catalog
    Note over U,S: Precondition: the launch's day was revealed
    U->>UI: opens a launch's results (SCR-08 or own row in SCR-02)
    UI->>S: asks for this launch's results
    S->>D: reads launch owner and results
    D-->>S: owner, rank, score, maker totals
    alt the person is the launch's Maker or a Moderator
        S-->>UI: votes received, votes' worth not counted by broad reason
    else anyone else
        S-->>UI: public rank and score only
    end
    UI-->>U: shows the allowed view
    Note over U,S: Postcondition: no per-vote detail and no exact rule reached a Maker
```

### US-06: Keep the board clean

```mermaid
sequenceDiagram
    autonumber
    actor Mod as user Moderator
    participant UI as ui
    participant S as service
    participant D as data-store catalog
    participant V as data-store day votes
    participant X as external-system email
    Note over Mod,S: Precondition: signed in
    Mod->>UI: opens the review queue (SCR-12)
    UI->>S: asks for the queue
    alt not a Moderator
        S-->>UI: denied, nothing about the queue shown
    else Moderator
        S->>D: reads flagged submissions, reports, appeals
        D-->>S: cases
        S-->>UI: queue
        Mod->>UI: opens a case (SCR-13)
        alt flagged submission
            Mod->>UI: approves or rejects with a reason
            UI->>S: decision
            S->>D: saves decision, launch scheduled or rejected
            Note over S,D: persists moderation decision and launch state
            S->>X: tells the Maker the rejection reason
        else ban review on a launch
            UI->>S: asks for per-vote detail
            S->>D: reads the day's reveal state
            alt day still sealed
                S-->>UI: vote detail hidden until the reveal
            else revealed
                S->>V: reads votes with signals for this launch
                V-->>S: per-vote detail
                S-->>UI: who voted, when, clusters
                Mod->>UI: records evidence and bans
                UI->>S: ban with evidence
                S->>D: saves ban, removes the launch from its day's results
                Note over S,D: persists ban with evidence, launch pulled, results updated
                S->>X: tells the Maker the ban and reason
            end
        else appeal
            Mod->>UI: upholds or closes the appeal
            UI->>S: decision
            S->>D: restores everything if upheld
            Note over S,D: persists appeal outcome
            S->>X: tells the Maker the outcome
        end
    end
    Note over Mod,S: Postcondition: a ban always has recorded evidence
```

### US-06: Correct a revealed day

```mermaid
sequenceDiagram
    autonumber
    actor Mod as user Moderator
    participant UI as ui
    participant S as service
    participant V as data-store day votes
    participant D as data-store catalog
    Note over Mod,S: Precondition: Moderator proved automation or organized voting on a revealed day
    Mod->>UI: re-scores the day
    UI->>S: re-score request
    S->>D: reads the day's correction window end
    alt more than 3 days after the reveal
        S-->>UI: day is final, cannot be re-scored
    else within the window
        S->>V: re-score with the proven votes set to zero
        V->>V: runs the same scoring with current rules
        V->>D: writes new scores and ranks, corrected date
        Note over V,D: persists corrected results and correction note
        S-->>UI: day corrected, Visitors see when
    end
    Note over Mod,S: Postcondition: awards are issued only after the window closes
```

### US-07: Weekly price check

```mermaid
sequenceDiagram
    autonumber
    participant T as scheduler
    participant S as service
    participant X as external-system pricing page
    participant AI as external-system price reader
    participant D as data-store catalog
    participant E as external-system email
    Note over T,S: Trigger: dispatcher tick picks listings not checked for 7 days, at most 40 outside calls per tick
    T->>S: run price checks
    S->>S: check idempotency key per listing and week, skip if already checked
    S->>X: fetch pricing page through the guarded fetcher
    Note over S,X: retry 2 times with backoff on the next ticks
    alt page read
        S->>S: reads price per plan and currency from structured data
        opt no structured data
            S->>AI: read the price from the page text
            AI-->>S: price or nothing
        end
        S->>D: compares with the listing and saves the check
        Note over S,D: persists price check result and date
        alt price differs
            S->>D: marks the listing changed with the price found
            S->>E: asks the Maker to update the price
        end
    else 2 failed reads
        S->>D: marks the listing price not checked
        Note over S,D: dead letter, listing shows price not checked until the next good read
    end
    Note over T,S: Expired launch offers are hidden when a listing renders, no job needed
```

### US-08: Import a product from one link

```mermaid
sequenceDiagram
    autonumber
    actor M as user Maker
    participant UI as ui
    participant S as service
    participant X as external-system product page
    participant AI as external-system price reader
    Note over M,S: Precondition: signed in, on the paste-link screen (SCR-05)
    M->>UI: pastes one link
    UI->>S: import this link
    S->>X: fetch the page through the guarded fetcher
    alt page cannot be read or is not public
        S-->>UI: could not read it, link kept as the website
    else page read
        S->>S: reads name, tagline, logo, platforms from page or store data
        opt a pricing page is found
            S->>X: fetch the pricing page
            S->>S: reads price from structured data
            opt no structured price
                S->>AI: read the price from the page text
                AI-->>S: price or nothing
            end
        end
        S-->>UI: filled fields, each marked imported
    end
    UI-->>M: listing form to check and finish (SCR-06)
    Note over M,S: Postcondition: nothing is saved until the Maker submits
```

### US-09: Launch badge and awards

```mermaid
sequenceDiagram
    autonumber
    actor M as user Maker
    participant UI as ui
    participant S as service
    participant X as external-system maker site
    participant D as data-store catalog
    participant T as scheduler
    M->>UI: asks to verify the badge (SCR-09)
    UI->>S: verify badge
    S->>X: fetch the product site through the guarded fetcher
    alt badge found
        S->>D: marks the listing verified
        Note over S,D: persists verified state
        S-->>UI: verified
    else not found
        S-->>UI: not found yet, try again
    end
    X->>S: a visitor's browser loads the badge image
    alt day sealed
        S-->>X: cached badge, launching on Voto today, no count or rank
    else revealed
        S-->>X: cached badge with rank, date and any award
    end
    T->>S: tick after a correction window closes
    S->>S: check idempotency key per period, skip if issued
    S->>D: issues day, week, month awards by final score, only periods with 10 or more launches
    Note over S,D: persists awards with the date earned
    Note over T,S: retry on the next tick if it fails, awards are never issued twice
```

### US-10: Mentions

```mermaid
sequenceDiagram
    autonumber
    participant T as scheduler
    participant S as service
    participant X as external-system discussion sites
    participant D as data-store catalog
    Note over T,S: Trigger: dispatcher tick, hourly for launches live today or in the past 7 days, weekly for the rest
    T->>S: fetch mentions
    S->>S: check idempotency key per listing and time slot
    S->>X: search for the product's name and website
    Note over S,X: retry on the next tick with backoff, mentions are shed first under load
    alt results
        S->>D: saves new mentions, skips ones already saved
        Note over S,D: persists mention with source, author, date and link
    else source unavailable 3 times in a row
        S->>D: records the failure in the job log
        Note over S,D: dead letter, the listing keeps its older mentions
    end
    Note over T,S: Mentions never change score or rank
```

### US-11: Claim a listing

```mermaid
sequenceDiagram
    autonumber
    actor U as user
    participant UI as ui
    participant S as service
    participant X as external-system product site
    participant D as data-store catalog
    Note over U,S: Precondition: an unclaimed listing (SCR-03)
    alt tries to vote on or launch it unclaimed
        U->>UI: taps vote or launch
        UI-->>U: blocked, explains how to claim
    else claims it
        U->>UI: starts a claim (SCR-10), signs in if needed
        UI->>S: give me a claim code
        S->>D: saves a claim code for this person and listing
        Note over S,D: persists pending claim
        U->>UI: places the claim code in a meta tag or the well-known file and asks to check
        UI->>S: check claim
        S->>X: fetch the product site through the guarded fetcher
        alt code found in the meta tag or the well-known file
            S->>D: makes the person the listing's Maker
            Note over S,D: persists claimed listing and Maker
            S-->>UI: claimed, continue to the listing form
        else not found
            S-->>UI: not found, how to fix
        end
    end
```

### US-12: Report a problem

```mermaid
sequenceDiagram
    autonumber
    actor U as user
    participant UI as ui
    participant S as service
    participant D as data-store catalog
    U->>UI: opens the report dialog on a listing (SCR-11)
    alt not signed in
        UI-->>U: asks to sign in first
    else signed in
        U->>UI: picks spam, wrong, or organized votes, and a reason
        UI->>S: send report
        S->>D: saves the report in the Moderator queue
        Note over S,D: persists report with reporter, target and reason
        S-->>UI: thanks, outcome to follow
    end
    Note over U,S: The reporter is told the outcome when a Moderator decides (US-06)
```

### Cross-cutting: day start and seeding

```mermaid
sequenceDiagram
    autonumber
    participant T as scheduler
    participant S as service
    participant R as external-system Ranker
    participant D as data-store catalog
    Note over T,S: Trigger: first dispatcher tick after 00:00 PT
    T->>S: start the launch day
    S->>S: check idempotency key per day, skip if done
    S->>R: read total stars for today's launches that name a repo
    Note over S,R: retry on the next ticks, at most 40 calls per tick
    alt stars read
        S->>D: freezes stars for the day
        Note over S,D: persists frozen stars per launch and day
    else Ranker unavailable after 3 tries
        S->>D: keeps the last known stars, logs the failure
    end
    S->>D: marks today's launches live, locks their listings
    Note over S,D: persists launch state live, drops yesterday's sealed snapshots
    opt seeding not finished
        S->>R: read a batch of website-only products
        S->>D: saves them as unclaimed listings, skipping known products
        Note over S,D: persists unclaimed listings
    end
```

**Coverage (use cases and acceptance criteria).**

| AC | Shown in |
|---|---|
| AC-01, AC-02 | US-01 flow |
| AC-03, AC-03b, AC-04, AC-05, AC-06 | US-02 flow; critical flow 1 |
| AC-07, AC-08, AC-09, AC-11, AC-23 | US-03 flow |
| AC-10 | Day start flow (stars frozen) |
| AC-11b | US-06 flow, flagged submission branch |
| AC-12 | US-04 flow |
| AC-13, AC-14 | Critical flow 2 (trust scoring at reveal) |
| AC-15, AC-16 | US-05 flow |
| AC-17, AC-18, AC-21 | US-06 flow |
| AC-19 | US-07 flow |
| AC-20 | Non-runtime: an expired offer is hidden when the listing renders (note in US-07 flow) |
| AC-22 | US-06 correction flow; US-04 flow (corrected notice) |
| AC-24 | US-12 flow; outcome in US-06 flow |
| AC-25, AC-26 | US-08 flow |
| AC-27, AC-28 | US-09 flow |
| AC-29 | US-10 flow |
| AC-30 | US-11 flow |
| AC-31 | US-03 flow precondition (Ranker redirect prefills the form); the Ranker side is a change in the Ranker repo (ADR-0013) |

**Flags for design and data-model.**
- New participant `scheduler` (the cron dispatcher, already in §5 as Timed jobs).
- Day votes is read after the reveal by Moderators (US-06) and by re-scoring, matching ADR-0003's 30-day keep.
- Indexes implied: listings by website host and by app store page; launches by day and state; results by day; mentions by listing and date; price checks by listing and week; claims by listing; reports and cases by state.

## 7. Deployment view

One Worker on the free plan at voto.flisk.si, one D1 database, one Durable Object class (one instance per launch day), Static Assets for scripts, styles and fonts. A single cron trigger every 5 minutes runs the dispatcher, which picks due jobs by Pacific Time and works in batches of at most 40 outside calls per run (ADR-0009). The reveal itself runs in each Day votes object's alarm, not in the cron. Mentions refresh hourly only for launches live today or in the past 7 days. Turnstile and Workers AI are free bindings or keys; one email service key is a secret.

**Monitoring:**
- Workers analytics: requests per day against the 100,000 limit, CPU time p95 against 10 ms, errors.
- D1 rows read and written per day against the free limits.
- Job log rows: reveal start and finish per day, price checks done, mentions fetched, failures.
- Alerts (email to the owner from the dispatcher): reveal not finished 15 minutes after 24:00 PT; requests over 80,000 by 18:00 PT; D1 reads over 4 million in a day.
- Daily seal probe: a job fetches every public page and badge of the sealed day and fails if any count or rank appears.

**Scaling thresholds:**
- Estimate, not a requirement: roughly 2,000 daily voters and 40 launches a day fit within 100,000 requests.
- Above 80,000 requests a day on 3 days in a row, or CPU over 10 ms p95: move more pages to static snapshots, cut client polling, and shed non-essential requests (mentions, badge re-checks) first. Paid hosting is out of scope by owner decision.
- A day's Durable Object comfortably holds tens of thousands of votes; no partitioning planned.

## 8. Crosscutting concepts

| Concept | Convention | Where defined |
|---|---|---|
| Time | Every rule uses the Pacific Time calendar day (America/Los_Angeles, daylight saving included); shown with the reader's local time beside it | `domain/launch` |
| Seal | Before the reveal no route, loader, job or badge may read a tally; the Day votes object exposes no such operation | ADR-0003, ADR-0004 |
| Authentication | Flisk Login token checked once, then a signed session cookie; GitHub and Google | ADR-0007 |
| Authorization | Roles Visitor, Voter, Maker (owns listing), Moderator (allow-list of accounts in config); checked in `api/` before any domain call | here |
| Trust rules | Code in `domain/trust`, thresholds and weights from a deploy-time secret, never in the repo or any response | ADR-0011 |
| Outside fetching | One guarded fetcher: public addresses only, size and time limits, no cookies, identifies as Voto. Platform limit: a public name that resolves to a private address (such as `127.0.0.1.nip.io`) cannot be seen from a Worker, so it is not caught | ADR-0014 |
| Caching | Rendered board, listing and badge snapshots in the Cache API, keyed by day and state; dropped on reveal, correction, edit | ADR-0008 |
| Errors | Domain returns named outcomes; routes turn them into plain-language messages per `docs/design-system.md` conventions | here |
| IDs | Sortable time-based ids made in the app; product identity is the normalized website host, or the app store page when there is no website | here |
| Notifications | In-app notice always; email to Makers only for ban, rejection, price change, appeal outcome; email to the owner for operational alerts | ADR-0012 |
| Observability | Structured job log rows in D1; Workers analytics for traffic and CPU | §7 |
| Internationalisation | English only in v1; dates and times formatted for the reader's locale | — |

## 9. Architecture decisions

| # | Title | Status | Section |
|---|---|---|---|
| 0001 | Run Voto as one Cloudflare Worker on the free plan | Accepted | §4 |
| 0002 | Render pages on the server with React 19, React Router 7 and Astryx | Accepted | §4 |
| 0003 | Keep each launch day's votes in its own Durable Object until the reveal | Accepted | §4 |
| 0004 | Serve one cached board page and shuffle it in the browser | Accepted | §4 |
| 0005 | Capture vote signals at cast time and score trust once at reveal | Accepted | §4 |
| 0006 | Check every vote with an invisible Turnstile challenge | Accepted | §8 |
| 0007 | Sign in through login.flisk.si with Google added | Accepted | §4 |
| 0008 | Keep the catalog in D1 and serve reads from cached snapshots | Accepted | §5 |
| 0009 | Run all timed work from one cron dispatcher in small batches | Accepted | §7 |
| 0010 | Read prices from structured data first, then Workers AI | Accepted | §5 |
| 0011 | Keep trust-rule thresholds in a deploy-time secret, code open | Accepted | §8 |
| 0012 | Send the few important notices through a free email service tier | Accepted | §8 |
| 0013 | Seed Voto from Ranker's website-only products and make Ranker repo-only | Accepted | §4 |
| 0014 | Fetch every outside page through one guarded fetcher | Accepted | §8 |

ADR files live under `docs/features/voto/adr/`, one file per row above.

## 10. Quality requirements

**QG-1. Seal integrity**
- **When:** any page, feed, badge, export or response is requested for a sealed day, by anyone, Moderators included.
- **Then:** 0 counts or ranks of a sealed day exposed through any page, feed, badge, export or response (spec §6).
- **How verify:** automated test on every release plus a daily probe (spec §6); a unit test that the Day votes object has no tally operation before close.

**QG-2. Vote integrity and fair scoring**
- **When:** a Voter casts, repeats or takes back votes, and when the day ends.
- **Then:** each Voter has at most one vote per launch; taking back a vote removes it fully (spec §6). Reveal finished ≤ 15 min after 24:00 PT (spec §6). Latency p95, cast or take back a vote ≤ 300 ms (spec §6).
- **How verify:** invariant check at reveal (spec §6); reveal job start/finish log (spec §6); server timing per request (spec §6).

**QG-3. Fits the free tier**
- **When:** normal and peak traffic on the board and listings.
- **Then:** Latency p95, board and listing page load ≤ 400 ms at the edge (spec §6); Availability, board and voting 99.9% per month while under the hosting plan's daily request limit (spec §6); Throughput, votes ≥ 50 votes per second in a burst of up to 5 minutes (spec §6).
- **How verify:** real-user timing, weekly (spec §6); uptime check every minute (spec §6); load test before launch (spec §6); daily check of requests, CPU and D1 rows against the §7 alerts.

Also from spec §6, verbatim: every listing with a pricing page checked at least every 7 days, per plan and currency; after 2 failed reads the listing shows "price not checked" (price-check log). For launches live today or in the past 7 days, new mentions appear within 1 hour of being posted; for other listings within 7 days (mention fetch log). A pasted link fills the form within 5 s p95 (import timing).

## 11. Risks and technical debt

| Risk / debt | Severity | Mitigation | Owner |
|---|---|---|---|
| Free plan daily request limit (100,000) caps growth; a viral launch could exhaust it and take voting down for the rest of the PT day | High | Accepted by owner (spec §6 targets lowered to fit). Static Assets for everything static, cached snapshots, alerts at 80,000, shed non-essential requests first | odykyi |
| 10 ms CPU per request is tight for React server rendering | High | Render once per snapshot and serve from cache; keep pages small; measure CPU p95 in the first week; fall back to static snapshots for the board | Tech Lead |
| Per-person pages (My launches, My launch results, Moderator queue and case) cannot be cached | Medium | Small pages, few rows, data from D1 indexes; measure CPU on them first | Tech Lead |
| Reveal scoring of a busy day may exceed the Durable Object's allowance on the free plan | Medium | Score in chunks across alarm runs; reveal deadline 15 min leaves room for several runs; load test with 20,000 votes | Tech Lead |
| Mentions budget: 40 outside calls per 5 minutes shared with all jobs | Medium | Hourly only for recent launches, weekly for the rest; mentions are shed first under load | odykyi |
| Login token must carry provider account age, a change in the login repo | Medium | Ship together with the Google change; until then trust uses Voto activity only | odykyi |
| Losing the trust-rules secret loses the live thresholds | Medium | Keep an encrypted copy outside the repo; sample rules in tests let scoring run if it is lost | odykyi |
| Cron triggers are shared across Flisk Workers on one free account | Medium | One trigger for Voto, dispatcher picks due jobs (ADR-0009) | odykyi |
| Free-tier limits quoted in §2 may have changed | Medium | Re-check Cloudflare's published limits before `tasks`; adjust §7 thresholds | Tech Lead |
| Trust rules are new and untested on real traffic; false positives punish honest newcomers | High | Trust-weighting instead of removal; correction window; appeals KPI in spec §7; tune thresholds without redeploying code | odykyi |
| Workers AI may misread prices | Medium | Always marked imported, Maker confirms; weekly re-check flags changes | Tech Lead |
| Adding Google to login.flisk.si is work in another repo and blocks Google sign-in | Medium | Launch with GitHub only if needed; Google lands when login is ready | odykyi |
| Making Ranker repo-only before Voto is live strands website-only products | Medium | Order in ADR-0013: Voto live and seeded first, then Ranker change | odykyi |
| Email service free tier changes or ends | Low | In-app notices always exist; the mail adapter is one module | odykyi |

**Accepted debt (acceptable in v1, plan to fix later):**
- English only.
- No live per-vote fraud alerts during the sealed day; Moderators act after the reveal within the correction window.
- Mentions only from Hacker News and Bluesky.
- Deviation from spec AC-06, accepted by owner: Voto may launch with GitHub sign-in only until Google lands in login.flisk.si.
- Deviation from spec AC-01, accepted by owner: a browser that runs no scripts sees one fixed daily order, the same for everyone.

## 12. Glossary

| Term | Meaning |
|---|---|
| Launch day | One Pacific Time calendar day; all launches go live at its start (see `CONTEXT.md`) |
| Sealed | A launch day before its reveal; no counts or ranks anywhere |
| Day votes | The Durable Object holding one launch day's votes and signals; the only store of votes, kept 30 days and then deleted |
| Signals | Facts saved with each vote (account age, Voto activity, Turnstile result, arrival link, timing) used only by trust scoring |
| Trust rules | The scoring logic in `domain/trust` plus its private thresholds |
| Snapshot | A cached render of a page or badge for one day and state |
| Dispatcher | The one cron job that runs every 5 minutes and starts due jobs |
| Reveal | The job that closes a day, scores votes and writes results |
| Correction window | 3 days after a reveal when Moderators can re-score |
| Guarded fetcher | The only way Voto reads outside pages |
