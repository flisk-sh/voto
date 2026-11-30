---
status: draft
feature_size: "L"
updated_at: "2026-11-29"
---

# UX flows — voto

> User flows for every UI-touching §4 user story, produced by `ux-flows` (after `clarify`, before
> `design`) and read by `design` (evidence for the target-surface + UI-architecture decisions),
> `sequences` (UI-driven flows align on SCR ids), `screens` (details every inventory row) and
> `plan-tests` (the e2e-through-UI paths). **Always markdown + mermaid `flowchart`**, whatever the
> design tool — this artifact is flow-altitude, not visual design.

## Platform decisions

- **Posture:** responsive-both. No `docs/design-system.md` exists yet; Voto is a public web board reached as often from a phone (a shared launch link) as from a desktop, so every screen must work at phone width and desktop width.
- Navigation: one top-level board for today, a results view per past day, and a listing page per product. Maker and Moderator areas are separate sections reached after sign-in.
- Submitting is two steps on one route: paste a link, then review the filled-in form. Not a multi-page wizard.
- Reporting is a dialog over the listing, not a separate page.
- Sign-in always returns the person to the screen and action they started from (a vote, a submit, a claim).
- Sealed state is a property of the board, listing and badge screens, not a separate screen.

## Screen inventory

| ID | Screen | Purpose | Entry | Exit |
|---|---|---|---|---|
| SCR-01 | Today's board | Today's launches, sealed, in this person's shuffle | Home, nav, badge link | SCR-03, SCR-02, SCR-04, SCR-05 |
| SCR-02 | Day results | A revealed day's ranks and scores, correction note | Nav, SCR-01 day switch, badge link | SCR-03, SCR-08 |
| SCR-03 | Listing | One product: listing facts, price-check state, Ranker stars, mentions, vote, report | SCR-01, SCR-02, search, badge link | SCR-01, SCR-04, SCR-11, SCR-10 |
| SCR-04 | Sign-in | GitHub or Google via the shared Flisk login | Any action that needs an account | Back to the screen and action it came from; SCR-14 if banned |
| SCR-05 | Submit: paste link | Paste one link to start a listing | Nav, SCR-07 | SCR-06 |
| SCR-06 | Submit: listing form | Check imported fields, fill the rest, pick launch day | SCR-05 | SCR-07, SCR-06 with errors |
| SCR-07 | My launches | Maker's listings and their state: scheduled, flagged, rejected, live, revealed; price-check asks | After submit, nav, email link | SCR-06, SCR-08, SCR-09, SCR-03 |
| SCR-08 | My launch results | Private: votes received, not-counted votes' worth by reason, rank, awards | SCR-07, SCR-02 own row | SCR-09, SCR-07 |
| SCR-09 | Launch badge | Badge code to copy, preview sealed and revealed, verify on site | SCR-07, SCR-08 | SCR-07 |
| SCR-10 | Claim listing | Instructions and check for the claim code (meta tag or well-known file) on the product's site | SCR-03 on an unclaimed listing | SCR-06 after claim, SCR-10 with failure |
| SCR-11 | Report dialog | Report a listing or suspected organized votes with a reason | SCR-03 | SCR-03 |
| SCR-12 | Moderator queue | Flagged submissions, reports, appeals, correction-window launches | Moderator nav | SCR-13 |
| SCR-13 | Moderator case | One case: decide approve, reject, dismiss, fix, re-score or ban; per-vote detail after reveal only | SCR-12 | SCR-12 |
| SCR-14 | Account notice | Ban notice with reason and appeal form | SCR-04 for a banned account, email link | SCR-14 after appeal sent |
| EXT-01 | Maker's own website | Shows the launch badge (outside Voto) | Visitors of the product's site | SCR-03 |

## Flows

### Flow: US-01 — Browse today's sealed board

```mermaid
flowchart TD
    A["SCR-01 Today's board"] --> B{"Day sealed?"}
    B -->|"yes"| C["SCR-01 shuffled list, no counts, no ranks"]
    B -->|"before first launch day"| D["SCR-01 empty state with next launch day"]
    C -->|"open a launch"| E["SCR-03 Listing, sealed"]
    C -->|"switch to a past day"| F["SCR-02 Day results"]
    C -->|"reload or next page"| C
```

A Visitor lands on today's board. While the day is sealed they see every launch with its facts in their own shuffled order, which stays the same when they reload or page; no counts or ranks appear (AC-01), and a Maker sees exactly the same (AC-02). If there are no launches yet, the board says when the next launch day is. From the list they open a listing or switch to a past day's results.

### Flow: US-02 — Cast and take back a vote

```mermaid
flowchart TD
    A["SCR-03 Listing or SCR-01 row"] -->|"vote"| B{"Signed in?"}
    B -->|"no"| C["SCR-04 Sign-in"]
    C -->|"signed in"| D{"Before vote lock?"}
    B -->|"yes"| D
    D -->|"yes"| E{"Already voted?"}
    D -->|"no, after 22:00 PT"| F["SCR-03 locked notice"]
    E -->|"no"| G["SCR-03 voted, sealed until reveal"]
    E -->|"yes"| H["SCR-03 already voted, offer take back"]
    H -->|"take back"| I["SCR-03 vote removed"]
    G -->|"own launch"| J["SCR-03 voted, counts zero, no notice"]
```

A Voter votes from a listing or a board row. A Visitor who is not signed in is sent to sign in and comes back to finish the vote (AC-06). Before 22:00 PT the vote is recorded and the button shows it is sealed until the reveal (AC-03); voting again only offers to take it back (AC-04); after the vote lock the button explains that today's votes are locked (AC-05). A Maker voting for their own launch sees the normal voted state though it adds nothing (AC-03b).

### Flow: US-03 — Launch any product

```mermaid
flowchart TD
    A["SCR-05 Paste link"] --> B["SCR-06 Listing form"]
    B -->|"submit"| C{"Fields valid?"}
    C -->|"no"| D["SCR-06 field errors named"]
    D --> B
    C -->|"yes"| E{"Same product already listed?"}
    E -->|"launched or waiting"| F["SCR-06 blocked, ask for relaunch"]
    E -->|"unclaimed listing"| G["SCR-10 Claim listing"]
    E -->|"no"| H{"Spam check flags it?"}
    H -->|"no"| I["SCR-07 scheduled for launch day 00:01 PT"]
    H -->|"yes"| J["SCR-07 waiting for a Moderator"]
    J -->|"approved"| I
    J -->|"rejected"| K["SCR-07 rejected with reason, resubmit once"]
    K --> B
    I -->|"edit before launch day"| B
    I -->|"launch live, try edit"| L["SCR-07 locked, only listing facts"]
```

A Maker starts from one link and lands on the listing form. Invalid or missing fields, or a launch day outside 2 to 60 days ahead, are named on the form (AC-08). If the same website or store page is already launched or waiting, submitting is blocked with the relaunch route (AC-09); if Voto already has an unclaimed listing for it, the Maker is sent to claim it. A clean submission is scheduled for 00:01 PT on its day (AC-07). A flagged one waits for a Moderator (AC-11); a rejected one shows the reason and can be fixed and resent once (AC-11b). Before the day the Maker can edit and move the day until 2 days before; once live only listing facts can change (AC-23). A listing with a source repo shows frozen Ranker stars (AC-10). Ranker sends repo-less products here with the link already filled (AC-31).

### Flow: US-04 — See the revealed results

```mermaid
flowchart TD
    A["SCR-02 Day results"] --> B{"Day revealed?"}
    B -->|"yes, within 3 days"| C["SCR-02 ranks and whole-number scores, may still be corrected"]
    B -->|"yes, final"| D["SCR-02 final ranks and awards"]
    B -->|"no, still sealed"| E["SCR-01 Today's board"]
    C -->|"corrected by Moderator"| F["SCR-02 corrected notice with date"]
    C -->|"open a launch"| G["SCR-03 Listing with result"]
    D -->|"open a launch"| G
```

A Visitor opens a past day. A revealed day shows ranks and whole-number scores and never raw or not-counted counts (AC-12); scores reflect vote trust (AC-13, AC-14). For 3 days the day says it may still be corrected, and if a Moderator corrects it the page says so and when (AC-22); after that it is final and awards appear. Asking for today sends them to the sealed board.

### Flow: US-05 — Understand my not-counted votes

```mermaid
flowchart TD
    A["SCR-07 My launches"] -->|"open revealed launch"| B["SCR-08 My launch results"]
    B --> C["SCR-08 votes received, votes' worth not counted, by reason"]
    C -->|"get badge"| D["SCR-09 Launch badge"]
    E["SCR-02 own row"] -->|"is Maker"| B
    E -->|"not Maker"| F["SCR-02 public rank and score only"]
```

After the reveal a Maker opens their launch from My launches or their own row in the results. They see votes received and how many votes' worth did not count, grouped by broad reason, never per vote (AC-15). Anyone else opening the same results sees only rank and score (AC-16).

### Flow: US-06 — Keep the board clean

```mermaid
flowchart TD
    A["SCR-12 Moderator queue"] -->|"open case"| B["SCR-13 Moderator case"]
    B -->|"flagged submission"| C{"Approve?"}
    C -->|"yes"| D["SCR-12 approved, Maker told"]
    C -->|"no"| E["SCR-12 rejected with reason, Maker told"]
    B -->|"report"| F{"Outcome"}
    F -->|"dismiss, fix or remove listing"| G["SCR-12 reporter told outcome"]
    F -->|"open ban review"| H{"Day revealed?"}
    H -->|"no"| I["SCR-13 vote detail hidden until reveal"]
    H -->|"yes"| J["SCR-13 per-vote detail"]
    J -->|"evidence recorded, ban"| K["SCR-12 banned, launch pulled, Maker told"]
    K -->|"Maker signs in"| R["SCR-14 Account notice with reason"]
    R -->|"appeal sent"| A
    J -->|"within 3 days, re-score"| L["SCR-12 day re-scored"]
    B -->|"appeal"| M{"Upheld?"}
    M -->|"yes"| N["SCR-12 everything restored"]
    M -->|"no"| O["SCR-12 appeal closed, Maker told"]
    P["SCR-04 Sign-in as non-Moderator"] -->|"tries queue"| Q["SCR-01 denied, queue not shown"]
```

A Moderator works a queue of flagged submissions, reports and appeals. Non-Moderators trying to reach the queue are refused without seeing anything in it (AC-17). A flagged submission is approved or rejected with a reason. A report ends in dismiss, fix, remove or a ban review. During a sealed day vote detail stays hidden even to Moderators (AC-21); after the reveal they see per-vote detail, can re-score within 3 days (AC-22), and can ban only with recorded evidence, which pulls that launch (AC-18). Appeals are upheld, restoring everything, or closed.

### Flow: US-07 — Trust the listing facts

```mermaid
flowchart TD
    A["SCR-03 Listing"] --> B{"Price check state"}
    B -->|"matches"| C["SCR-03 price with last-checked date"]
    B -->|"changed"| D["SCR-03 marked changed, price found and date"]
    B -->|"2 failed reads"| E["SCR-03 price not checked"]
    A --> F{"Launch offer ended?"}
    F -->|"yes"| G["SCR-03 offer hidden"]
    F -->|"no"| H["SCR-03 offer with end date"]
    D -->|"Maker told"| I["SCR-07 asked to update price"]
    I -->|"update"| J["SCR-06 Listing form, price facts only"]
```

A Visitor reading a listing sees the price with when it was last checked. If the pricing page now differs, the listing is marked changed with the price found and the date, and the Maker is asked to update it from My launches (AC-19). After two failed reads it says the price was not checked. An expired launch offer is no longer shown (AC-20).

### Flow: US-08 — Import a product from one link

```mermaid
flowchart TD
    A["SCR-05 Paste link"] -->|"paste"| B{"Page readable?"}
    B -->|"yes"| C["SCR-06 fields filled and marked imported"]
    B -->|"no"| D["SCR-06 could not read, link kept as website, fill by hand"]
    C -->|"check and change"| E["SCR-06 ready to submit"]
    D --> E
```

A Maker pastes one link: website, app store page, package page, repo or Product Hunt page. If Voto can read it, the form fills with name, tagline, logo, platforms and, when the pricing page can be read, the price, each marked as imported (AC-25). If not, Voto says so, keeps the link as the website, and the Maker fills the form by hand (AC-26).

### Flow: US-09 — Show my launch on my own site

```mermaid
flowchart TD
    A["SCR-07 My launches"] -->|"get badge"| B["SCR-09 Launch badge"]
    B -->|"copy code to site"| C["EXT-01 Maker's own website"]
    B -->|"verify"| D{"Badge found on site?"}
    D -->|"yes"| E["SCR-07 listing verified"]
    D -->|"no"| F["SCR-09 not found yet, try again"]
    C -->|"sealed day"| G["EXT-01 badge: launching on Voto today"]
    C -->|"after reveal"| H["EXT-01 badge: rank, date, award"]
    G -->|"click"| I["SCR-03 Listing"]
    H -->|"click"| I
```

A Maker copies the badge from the badge screen onto their site and asks Voto to verify it; once found the listing is verified. On the site the badge says the product is launching on Voto today with no count while sealed, then shows rank, date and later an award (AC-27, AC-28). Clicking it opens the listing.

### Flow: US-10 — See who is talking about a product

```mermaid
flowchart TD
    A["SCR-03 Listing"] --> B{"Any recent mentions?"}
    B -->|"yes"| C["SCR-03 mentions with source, author, date"]
    B -->|"no"| D["SCR-03 no mentions yet"]
    C -->|"open one"| E["Original post on its site"]
```

On a listing a Visitor sees the latest public posts that mention the product, with source, author and date, and can open the original; none of it changes the rank (AC-29). With none, the section says so.

### Flow: US-11 — Claim a listing Voto already has

```mermaid
flowchart TD
    A["SCR-03 Unclaimed listing"] -->|"claim"| B{"Signed in?"}
    B -->|"no"| C["SCR-04 Sign-in"]
    C --> D["SCR-10 Claim listing"]
    B -->|"yes"| D
    D -->|"place the claim code in a meta tag or the well-known file, check"| E{"Found on product site?"}
    E -->|"yes"| F["SCR-06 Listing form, now Maker"]
    E -->|"no"| G["SCR-10 not found, how to fix"]
    A -->|"vote or launch without claim"| H["SCR-03 blocked, explains claim"]
```

An unclaimed listing can be read but not launched or voted on (AC-30). A Voter who runs the product signs in, places a claim code on the product's site (in a meta tag or in /.well-known/voto.txt) and asks Voto to check. When found they become its Maker and continue to the listing form; when not, the claim screen says what to fix.

### Flow: US-12 — Report a problem

```mermaid
flowchart TD
    A["SCR-03 Listing"] -->|"report"| B{"Signed in?"}
    B -->|"no"| C["SCR-04 Sign-in"]
    C --> D["SCR-11 Report dialog"]
    B -->|"yes"| D
    D -->|"send with reason"| E["SCR-03 thanks, outcome to follow"]
    E -->|"Moderator decides"| F["Voter told the outcome"]
```

A Voter reports a listing as spam or wrong, or a launch as getting organized votes, from a dialog on the listing; a Visitor is asked to sign in first. They are thanked and later told the outcome (AC-24).

### Out of scope here

None. Every §4 user story has a human-facing screen. The reveal, scoring, price check and mention fetching run without a screen; their visible results are shown in the flows above.

## AC coverage

| AC | Shown by | Notes |
|---|---|---|
| AC-01 | Flow US-01 → shuffled list | |
| AC-02 | Flow US-01 → shuffled list | Maker sees the same view |
| AC-03 | Flow US-02 → voted, sealed | |
| AC-03b | Flow US-02 → own launch | |
| AC-04 | Flow US-02 → already voted | |
| AC-05 | Flow US-02 → locked notice | |
| AC-06 | Flow US-02 → SCR-04 sign-in | |
| AC-07 | Flow US-03 → scheduled | |
| AC-08 | Flow US-03 → field errors | Includes launch day window |
| AC-09 | Flow US-03 → blocked, ask for relaunch | |
| AC-10 | Flow US-03 prose; SCR-03 listing | Frozen stars on the listing |
| AC-11 | Flow US-03 → waiting for a Moderator | |
| AC-11b | Flow US-03 → rejected with reason | |
| AC-12 | Flow US-04 → ranks and scores | |
| AC-13 | Flow US-04 prose | Scoring rule; visible only through scores |
| AC-14 | Flow US-04 prose | Scoring rule; visible only through scores |
| AC-15 | Flow US-05 → not counted by reason | |
| AC-16 | Flow US-05 → public rank only | |
| AC-17 | Flow US-06 → denied | |
| AC-18 | Flow US-06 → banned, launch pulled | |
| AC-19 | Flow US-07 → marked changed, asked to update | |
| AC-20 | Flow US-07 → offer hidden | |
| AC-21 | Flow US-06 → vote detail hidden until reveal | |
| AC-22 | Flow US-04 → corrected notice; Flow US-06 → re-score | |
| AC-23 | Flow US-03 → locked, only listing facts | |
| AC-24 | Flow US-12 → thanks, outcome | |
| AC-25 | Flow US-08 → fields filled | |
| AC-26 | Flow US-08 → could not read | |
| AC-27 | Flow US-09 → sealed and revealed badge | |
| AC-28 | Flow US-09 → badge with award | Award rules run without a screen |
| AC-29 | Flow US-10 → mentions | |
| AC-30 | Flow US-11 → blocked, explains claim | |
| AC-31 | Flow US-03 prose | Entry from Ranker lands on SCR-05 with link filled |
