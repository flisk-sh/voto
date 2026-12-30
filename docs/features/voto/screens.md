---
status: draft
feature_size: "L"
tool: "artifact"
updated_at: "2026-11-29"
---

# Screens — voto

> The canonical **screen manifest** — every screen in every state — produced by `screens` (between
> `api` and `tasks`) and read by `tasks` (each `ui` task cites SCR ids + states), `implement`
> (builds the screen to the declared states) and `review` (the built screen must match this).
> Downstream stages reference **only this manifest** — never the raw design canvas.

## Source

- **Tool:** artifact (from `docs/design-system.md`)
- **File:** Claude Artifact Design canvas — https://claude.ai/artifact/EaZDvEUhRcJ5YtoTHwMWCJ, page
  **Screens (spec)**. One artboard per screen, `project/scr01-board.dc.html` …
  `project/scr14-notice.dc.html` and `project/ext01-badge.dc.html`. The page **Early mock (stale)**
  holds the first Main / Product / Submit mock and is not part of this spec.
- **How to see a state:** select an artboard, then **Tweaks → State**. Every source-ref below reads
  `<artboard> · State=<value>` and names that switch value.
- **Widths:** artboards SCR-01 … SCR-14 are fluid pages (`expand: fill`, drawn at 1280). Phone
  layout is checked by narrowing the artboard. Rows wrap and the side column stacks under the main
  column, per the canon's responsive posture. EXT-01 is a fixed 1280 × 900 frame, because it shows
  someone else's website.
- **Tokens:** theme-voto over Astryx Neutral — ink `#0F1B2D`, accent `#C93A12`, page `#EEF1F4`,
  Figtree. The artboards are drawn in plain HTML with classes named after the Astryx component they
  stand for (`.Card`, `.Button`, `.Banner`, `.Badge`, `.Skeleton`, `.TextInput`, `.FieldStatus`).
  `implement` uses the real `@astryxdesign/core` components named in the tables, not the artboard
  markup.
- **Not a screen:** AC-31 (Ranker sends non-GitHub products to Voto) happens on Flisk Ranker, so
  no Voto screen covers it. AC-13 and AC-14 (trust weighting) have no screen of their own. They show
  only as the scores on SCR-02 and the not-counted reasons on SCR-08.

Sources of the states: spec §5 ACs, `sad.md` §6 branches, and the error codes in
`contracts/openapi.yaml`. Each row names the one it comes from.

## Screens

### SCR-01 — Today's board

| State | Trigger / condition | Components (from the inventory) | Source-ref |
|---|---|---|---|
| default | Day sealed, launches live; shuffled per Visitor, no counts, no ranks (AC-01, AC-02) | AppShell, TopNav, SegmentedControl, List / Item, ClickableCard, Thumbnail, Badge, ToggleButton, Card | scr01-board · State=default |
| loading | Board request in flight | Skeleton | scr01-board · State=loading |
| light | The page the server sends first, and the only one a browser without script keeps: heading, switch, notes and the "next day starts" line, three Skeleton rows while the browser draws the rows, and a plain `<noscript>` list of every launch (name, tagline, price summary, category, platforms; no count, no rank) with a sign-in link. The browser then draws the rows (shuffled for the person) and the person's own votes. Its markup is the baseline in `test/app/board-page.test.tsx`. The browser bundle is 1.59 MB (521 KB gzipped) as built on 2026-11-29: that is what a first visit downloads before the rows appear (ADR-0004) | Skeleton, Text, `<noscript>` list | scr01-board · State=loading |
| empty | Before the first launch day, or no launches today (ux-flows US-01) | EmptyState, Button | scr01-board · State=empty |
| listed products | Unclaimed listings exist: "Products to discover" under the launches, 12 a day, with no vote button, count or rank (ADR-0016) | Card, Item, Avatar, Badge | — |
| voted | Voter has voted on some rows: button on = Sealed, Toast "Vote sealed" (AC-03) | ToggleButton, Toast | scr01-board · State=voted |
| locked | After 22:00 PT: vote buttons disabled, Banner says votes locked (AC-05, `vote.locked`) | Banner, ToggleButton (disabled) | scr01-board · State=locked |
| signed_out | Visitor taps Vote → goes to SCR-04 (AC-06, `auth.required`) | TopNav (signed out), Button | scr01-board · State=signed_out |
| error | Board failed to load | Banner (danger), Button (Try again) | scr01-board · State=error |

```text
+-----------------------------------------------------------+
| [lock] voto   Today  Results  My launches     [Submit]    |
+-----------------------------------------------------------+
| Today, Dec 9 · sealed until 00:00 PT    [Today|Past day]  |
| +-------------------------------------+ +--------------+  |
| | [logo] Inkwell  tagline  29 USD mac | | How ranking  |  |
| |        Writing · macOS, Windows  [Vote] | works (Card) |  |
| | [logo] Tallyroom ...             [Sealed]+--------------+  |
| +-------------------------------------+ | My votes: 2  |  |
|   order shuffled for you, no counts     +--------------+  |
+-----------------------------------------------------------+
```

### SCR-02 — Day results

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Revealed, still inside the 3-day correction window: ranks + whole-number scores, "may still be corrected" note (AC-12) | List / Item, Thumbnail, Badge, Banner (info), Button (Previous day / Today) | scr02-results · State=default |
| corrected | Moderator re-scored the day: Banner with the correction date (AC-22) | Banner (warning), Timestamp | scr02-results · State=corrected |
| final | Past the window: final ranks + award badges (AC-22, AC-28) | Badge, List / Item | scr02-results · State=final |
| loading | Results request in flight | Skeleton | scr02-results · State=loading |
| empty | Day had no launches | EmptyState | scr02-results · State=empty |
| error | `day.sealed` — the day is not revealed yet → redirect to SCR-01 | N/A on this screen: handled as the redirect to SCR-01 default | — |

```text
| Results · Dec 8  (may still be corrected until Dec 11)    |
| #1 [logo] Inkwell ............................. 412      |
| #2 [logo] Tallyroom ........................... 388      |
| #3 ...                                                 |
| [< Previous day]                        [Today, sealed]  |
```

### SCR-03 — Listing

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Sealed launch, signed-in Voter, not voted; price checked; Ranker stars frozen at 00:01 PT (AC-10, AC-19) | Layout, Heading, Thumbnail, MetadataList, Timestamp, Badge, ToggleButton, Card, Avatar, List / Item, Link, Button (Report) | scr03-listing · State=default |
| voted | Vote just cast: Sealed, "opens with all others after the day ends" (AC-03); own launch looks the same (AC-03b) | ToggleButton (on), Banner (info) | scr03-listing · State=voted |
| already_voted | Second vote attempt: shows already voted + Take back (AC-04, `vote.already_voted`) | Banner (info), Button (Take my vote back) | scr03-listing · State=already_voted |
| locked | After 22:00 PT (AC-05, `vote.locked`) | Banner (warning), ToggleButton (disabled) | scr03-listing · State=locked |
| revealed | Day revealed: rank + score shown | Badge, Text | scr03-listing · State=revealed |
| price_changed | Price check found a different price: price found, change date, last check (AC-19) | Badge (warning), MetadataList, Timestamp | scr03-listing · State=price_changed |
| price_not_checked | 2 failed reads of the pricing page | Badge (neutral), Tooltip / InfoTip | scr03-listing · State=price_not_checked |
| offer_ended | Launch offer end date passed: offer hidden (AC-20) | MetadataList | scr03-listing · State=offer_ended |
| no_mentions | No outside mentions yet (AC-29) | EmptyState | scr03-listing · State=no_mentions |
| unclaimed | Voto-made listing: no vote, Claim this listing (AC-30, `listing.unclaimed`) | Banner (info), Button | scr03-listing · State=unclaimed |
| loading | Listing request in flight | Skeleton | scr03-listing · State=loading |
| not_found | `resource.not_found` | EmptyState, Button | scr03-listing · State=not_found |

```text
| [logo] Inkwell                               [  Vote  ]  |
|        Hear your draft before anyone reads it            |
| Price  29 USD one-time · checked Dec 8                   |
| Platforms macOS, Windows · Trial 14 days · Refunds 30 d  |
| Source repo  1,204 Ranker stars (at 00:01 PT)            |
| Mentions: [avatar] source · author · date · link         |
|                                    [Report a problem]    |
```

### SCR-04 — Sign-in

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Action needed an account: GitHub or Google via the shared Flisk login (AC-06) | Card, Heading, Button ×2, Text | scr04-signin · State=default |
| redirecting | Sent to the provider | Spinner, Button (loading) | scr04-signin · State=redirecting |
| error | Sign-in failed or was cancelled (`auth.invalid_token`) | Banner (danger), Button | scr04-signin · State=error |
| banned | `account.banned` after sign-in | N/A on this screen: goes to SCR-14 default | — |

```text
|        Sign in to vote                |
|   [ Continue with GitHub ]            |
|   [ Continue with Google ]            |
|   You come back to what you were doing |
```

### SCR-05 — Submit: paste link

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Paste one link (website, app store, package, repo, Product Hunt) (AC-25) | FormLayout, Field / FieldStatus, TextInput, Button, Link (fill in by hand) | scr05-paste · State=default |
| importing | Reading the page | Spinner, Button (loading) | scr05-paste · State=importing |
| invalid | Not a link (`validation.failed`) | FieldStatus (error), TextInput (error) | scr05-paste · State=invalid |
| unreadable | `import.unreadable` | N/A on this screen: shown as SCR-06 import_failed (AC-26) | — |

```text
| Launch a product                                   |
| Link to your product  [https://...          ] [Go] |
| Website, app store page, package, repo or PH page  |
```

### SCR-06 — Submit: listing form

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Empty form, filled by hand | FormLayout, Field / FieldStatus, TextInput / TextArea, Selector, SegmentedControl, NumberInput, CheckboxList, DateInput, Button | scr06-form · State=default |
| import_ready | The link was just entered on SCR-05 and the form opens empty: nothing is read until the person asks. A "Read the page" button fills the fields from the link; the person can also fill them by hand (N11, AC-25) | Banner (info), Button | scr06-form · State=default |
| imported | Fields filled from the link, each marked "imported" as field help (AC-25) | FieldStatus, Thumbnail | scr06-form · State=imported |
| import_failed | Could not read the page; link kept as website (AC-26, `import.unreadable`) | Banner (warning) | scr06-form · State=import_failed |
| field_errors | Missing price on paid model, tagline > 70, offer without end date, day outside 2–60 days (AC-08, `validation.failed`) | FieldStatus (error), Banner (danger) | scr06-form · State=field_errors |
| already_launched | Same website / store page launched or waiting: offer relaunch request or claim (AC-09, `product.already_launched`) | Banner (danger), Button ×2 | scr06-form · State=already_launched |
| submitting | Submit in flight | Button (loading) | scr06-form · State=submitting |
| live_edit | Launch is live: only listing facts editable, others disabled (AC-23, `listing.locked`) | Banner (info), TextInput (disabled) | scr06-form · State=live_edit |
| day_move_closed | Less than 2 days to the launch day (AC-23, `launch.day_move_closed`) | DateInput (disabled), FieldStatus | scr06-form · State=day_move_closed |
| price_update | Opened from a price-changed ask: price facts only (AC-19) | Banner (warning), NumberInput, Selector | scr06-form · State=price_update |

```text
| Name [Inkwell      ] imported   Tagline [.............]  |
| Website [https://...]  Category [Writing v]  Kind [App v] |
| Platforms [x] macOS [x] Windows [ ] Linux ...            |
| Pricing [Free|One-time|Subscription]  Price [29] [USD v] |
| Launch offer [....] ends [date]   Launch day [Dec 20]    |
|                                      [Send for launch]   |
```

### SCR-07 — My launches

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Rows show each launch's state: Live, Scheduled (goes live 00:01 PT, AC-07), Waiting for a Moderator (AC-11), Not approved with reason + Edit and Send for review again (AC-11b), Revealed, and claimed products that have no launch yet | TabList, List / Item, StatusDot, Badge, Thumbnail, Timestamp, Button | scr07-my-launches · State=default |
| price_changed | A listing's price changed: ask to update (AC-19) | Banner (warning), Button | scr07-my-launches · State=price_changed |
| empty | No listings yet | EmptyState, Button | scr07-my-launches · State=empty |
| loading | List request in flight | Skeleton | scr07-my-launches · State=loading |
| error | Request failed | N/A: no own error state. A failed list falls back to the shared page error (SCR-01 error pattern) and is not drawn again | — |

```text
| My launches          [All | Scheduled | Live | Past]   |
| ● Inkwell      Scheduled · goes live Dec 20 00:01 PT   |
| ● Ferro Dial   Not approved: site does not load [Edit] [Send]  |
| ● Tallyroom    Waiting for a Moderator                 |
```

### SCR-08 — My launch results

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Maker, day revealed: votes received, votes' worth not counted by reason group, rank, score (AC-15) | Card, MetadataList, List / Item, Badge, Button (Get the launch badge) | scr08-my-results · State=default |
| sealed | Day not revealed yet: nothing shown about votes (AC-02, `day.sealed`) | Banner (info) | scr08-my-results · State=sealed |
| corrected | Day re-scored within the window (AC-22) | Banner (warning), Timestamp | scr08-my-results · State=corrected |
| pulled | Launch removed from the day by a ban (AC-18) | Banner (danger), Link (to SCR-14) | scr08-my-results · State=pulled |
| public_only | Not the Maker: public rank + score only (AC-16, `launch.not_owner`) | Card, Text | scr08-my-results · State=public_only |
| loading | Request in flight | Skeleton | scr08-my-results · State=loading |
| error | Request failed | N/A: no own error state. A failed request falls back to the shared page error (SCR-01 error pattern) and is not drawn again | — |

```text
| Inkwell · Dec 8 · Rank 1 · Score 412              |
| Votes received 530                                |
| Votes' worth not counted 118                      |
|   automated 70 · coordinated groups 30 · low trust 18 |
|                                     [Get badge]   |
```

### SCR-09 — Launch badge

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Badge code to copy + preview sealed / revealed (AC-27) | Card, TextArea (read-only code), Button (Copy), SegmentedControl (preview) | scr09-badge · State=default |
| verifying | Checking the product's site for the badge | Spinner, Button (loading) | scr09-badge · State=verifying |
| verified | Badge found: listing marked verified (AC-27) | Badge (success), Toast | scr09-badge · State=verified |
| not_found | Badge not on the site yet (`badge.not_found`) | Banner (warning), Button (Try again) | scr09-badge · State=not_found |

### SCR-10 — Claim listing

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Instructions: place the claim code in a meta tag or in /.well-known/voto.txt on the site (AC-30) | FormLayout, TextInput (read-only code), Button | scr10-claim · State=default |
| checking | Checking the site | Spinner | scr10-claim · State=checking |
| claimed | Proof found: account becomes Maker, go to SCR-06 | Banner (success), Button | scr10-claim · State=claimed |
| proof_missing | `claim.proof_missing` | Banner (warning), Button (Try again) | scr10-claim · State=proof_missing |
| has_maker | Somebody else runs the listing: proof of the website moves it (ADR-0022) | the claim steps | scr10-claim · State=default |
| banned | `account.banned` — banned accounts cannot claim | Banner (danger), Link (to SCR-14) | scr10-claim · State=banned |

### SCR-11 — Report dialog

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Pick reason (spam / wrong facts / organized votes) + short note (AC-24) | Dialog, RadioList, TextArea, Field / FieldStatus, Button ×2, IconButton (close) | scr11-report · State=default |
| field_errors | No reason picked or note empty (`validation.failed`) | FieldStatus (error), TextArea (error) | scr11-report · State=field_errors |
| sending | Report in flight | Button (loading) | scr11-report · State=sending |
| thanks | Sent: thanks, outcome promised (AC-24) | Toast, Text, Button | scr11-report · State=thanks |
| signed_out | `auth.required` | N/A on this screen: Report opens SCR-04 first | — |

```text
| Report a problem with Inkwell                  [x] |
| What is wrong?  ( ) spam  ( ) wrong facts          |
|                 ( ) organized votes                |
| Tell us more [                                 ]   |
|                          [Cancel] [Send report]    |
```

### SCR-12 — Moderator queue

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Groups: flagged submissions, reports, appeals, relaunch requests, correction window | TabList, Badge, List / Item, Pagination | scr12-mod-queue · State=default |
| empty | Nothing waiting | EmptyState | scr12-mod-queue · State=empty |
| loading | Request in flight | Skeleton | scr12-mod-queue · State=loading |
| denied | Not a Moderator: nothing about the queue shown (AC-17, `mod.forbidden`) | Card, Heading, Button | scr12-mod-queue · State=denied |

```text
| Review queue                                          |
| [Flagged 3] [Reports 5] [Appeals 1] [Relaunch 1] [Window 2] |
| Flagged  Quayside · spam check: link shortener  2 h   |
| Flagged  Ferro Dial v2 · same site as rejected  5 h   |
|                                             [Older]   |
```

### SCR-13 — Moderator case

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| flagged_submission | Approve or reject with a reason (AC-11, AC-11b) | Layout, Card, MetadataList, TextArea, Button ×2 | scr13-mod-case · State=flagged_submission |
| report (default) | Dismiss, fix listing or remove; reporter told (AC-24) | Card, RadioList, TextArea, Button | scr13-mod-case · State=report |
| appeal | Uphold (restore all) or close (AC-18) | Card, TextArea, Button ×2 | scr13-mod-case · State=appeal |
| relaunch_request | Allow a relaunch after a material change, or refuse (AC-09) | Card, Text, Button ×2 | scr13-mod-case · State=relaunch_request |
| votes_sealed | Day sealed: vote detail hidden (AC-21, `day.sealed`) | Banner (info) | scr13-mod-case · State=votes_sealed |
| votes_table | After reveal: per-vote accounts, times, clusters (AC-21) | Table, Badge, Pagination, Tooltip / InfoTip | scr13-mod-case · State=votes_table |
| votes_expired | Vote detail past its 30-day keep (`vote.detail_expired`) | Banner (warning) | scr13-mod-case · State=votes_expired |
| ban_needs_evidence | Ban without recorded evidence blocked (AC-18, `ban.evidence_required`) | FieldStatus (error), TextArea (error), Button | scr13-mod-case · State=ban_needs_evidence |
| rescore_final | Re-score after 3 days blocked (AC-22, `day.final`) | Banner (warning), Button (disabled) | scr13-mod-case · State=rescore_final |
| already_decided | Another Moderator decided first (`case.already_decided`) | Banner (info), Link (back to queue) | scr13-mod-case · State=already_decided |

```text
| Case: report on Tallyroom · wrong facts     [< Queue] |
| Listing facts (MetadataList)   | Report: "price ..."   |
| Votes (after reveal) Table: account · time · cluster  |
| Decision ( ) dismiss ( ) fix ( ) remove ( ) ban review |
| Note [                    ]            [Decide]       |
```

### SCR-14 — Account notice

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| default | Banned account: reason + appeal form (AC-18) | Banner (danger), Card, FormLayout, TextArea, Button | scr14-notice · State=default |
| appeal_sent | Appeal accepted, outcome to follow | Banner (success) | scr14-notice · State=appeal_sent |
| appeal_open | One appeal already waiting (`ban.appeal_open`) | Banner (info) | scr14-notice · State=appeal_open |
| notices | Not banned: list of rejection, price-changed, report and appeal outcomes (AC-11b, AC-19, AC-24) | Card, List / Item, Badge, Link | scr14-notice · State=notices |
| empty | No notices | EmptyState | scr14-notice · State=empty |

```text
| Account notice                                         |
| ! Your account is banned since Dec 11. It cannot vote, |
|   submit or claim. Your other listings stay on Voto.   |
| Why: organized votes for Lumen Ledger on Dec 9         |
| Appeal [                                     ]         |
|                                     [Send appeal]      |
```

### SCR-15 — Launch guide

`/guide`, added 2026-12-26, told in pictures since 2026-12-27. For makers. Open to everyone, linked from the top navigation, the submit
page and the invitations, and listed in the sitemap. From top to bottom:

- **The story.** Crumb, a made-up product, goes through one launch in five scenes. Each scene is drawn twice: another launch site on the
  left, in the dark, and Voto on the right, in a colour of the brand (on a phone, one above the other). Then the box opens, and five more
  pictures show the reader's own launch. A scene has a picture and one or two sentences, never a paragraph.
- **What it says about other sites** has to be on their own pages. The links and the date of the check are at the foot of the page
  (`SOURCES`); check them again before changing a scene.
- **Twelve questions makers ask first.** Each answer has its own address, such as `/guide#badge`. Emails link to these, so an id never
  changes once it is live.
- **The details**, as chapters that open on a press or when a link leads into them. The last one is a checklist whose ticks are kept in the
  reader's own browser (`localStorage`), never on Voto.

The pictures are drawn in code (`scripts/guide-art.ts`), with one cast, and written to `public/assets/guide/` by `build:assets`. They are
files and not inline SVG, so they cost no CPU when the page is rendered and load only when the reader comes near. All of the page can be
read without a script. Its styles are in `theme/guide-css.ts` and are sent with this page only.

The running text is plain HTML styled by the theme, not one Astryx component per sentence: rendering it with `Text` and `ListItem`
took about twice the CPU, over the 10 ms a page gets on the free plan. The rules it states are checked against the code in
`test/app/guide.test.tsx`, so a changed rule fails a test until the guide says the same.

### EXT-01 — Maker's own website (launch badge)

| State | Trigger / condition | Components | Source-ref |
|---|---|---|---|
| sealed | Launch day, sealed: "Launching today on voto", links to SCR-03, no count or rank (AC-27) | Voto badge image (see note) | ext01-badge · State=sealed |
| revealed | After the reveal: rank and date (AC-27) | Voto badge image | ext01-badge · State=revealed |
| award | After the window, award earned: award and date (AC-27, AC-28) | Voto badge image | ext01-badge · State=award |
| error / empty | N/A: an image on someone else's page. An unknown listing returns `badge.not_found` to the badge endpoint, and the image shows nothing | — | — |

The badge is an SVG image that Voto serves at `/badge/{listing_id}.svg`, 220 × 48. It is not an
Astryx component and runs no Voto code on the Maker's site. It carries the front page's sun rays
and ballot box, with "voto" drawn as outlines because an image cannot load our font; an award turns
it dark with gold letters. Every state keeps the size, so a badge already on a site changes by itself. The rest of the EXT-01 frame is a
made-up product site, drawn only to show the badge in place.

## New components

None — all screens compose the existing inventory.

The launch badge (EXT-01) is an image the badge endpoint renders, not a UI component, so it is not
registered in `docs/design-system.md`.

| Component | Why no existing primitive fits | Registered in design-system |
|---|---|---|
| — | — | — |

## Deviations of the built screens from this manifest (review 35, recorded 2026-11-29)

Each deviation, with the verdict. Before this section they lived only in `_autopilot/log.md`.

| Screen | Manifest | Built | Verdict |
|---|---|---|---|
| SCR-01 | SegmentedControl Today / Past day | Astryx `SegmentedControl` (Today, Past day) plus a plain "See yesterday's results" link | Matches again (it had been dropped on the false ground that Astryx has no SegmentedControl; it does). The link works without a script. |
| SCR-06 | SegmentedControl for the pricing model | `Selector` | Accepted: five options read better in a menu, and it works with the keyboard. |
| SCR-09 | SegmentedControl for the sealed / revealed preview | none: the preview names the state in text | Accepted: one image at a time is enough. |
| SCR-07, SCR-12 | TabList | links with the tab in the query (`?tab=`), `aria-current` on the open one | Justified: they work with no script and can be linked to. |
| SCR-02, SCR-12 | Pagination | a cursor link ("Previous day", "Next page") | Justified: the API pages by cursor, not by page number. |
| all | Banner status "danger" | Banner status "error" | Justified: "error" is Astryx's name for it. |
| SCR-07 | StatusDot | `Badge` | Accepted: the Badge carries the state word, a dot alone does not. |
| SCR-03, SCR-01 | an Astryx lock icon | a small custom `LockIcon` (`src/app/components/icons.tsx`) | Accepted: Astryx has no lock glyph in this build; it is an inline SVG with no outside request. |
| SCR-11 | Dialog | a form on the page (Card, RadioList, TextArea) | Changed in the review fix lap: Astryx opens a Dialog from an effect, so with no script the page showed nothing. |
| SCR-01 | a plain heading, rows beside a "How ranking" column | a sun-yellow band with the promise, the time left and a ballot box, launches as cards with a coloured cover, "How ranking works" as three small pictures lower down | Changed 2026-12-26: Albert asked for a stronger design |
| SCR-07 | a table | one card per launch with the product's logo; the counts are in the tabs | Changed 2026-12-26: the table was cut off on a phone and showed no logos |
| SCR-06 | Toast "Submitted" | a success Banner on the page with a link to My launches | Changed: the page changed straight after the Toast, so nobody could read it. |
| SCR-06 | a relaunch is asked from the listing | a "What changed?" note and an "Ask for a relaunch" button inside the already-launched state | Added: the API needs the note (AC-09). |
| SCR-10 | claim started on open | a "Start the claim" button; opening the page changes nothing | Changed: a GET must not write (review 46). A "You already run this listing" state was added for the Maker. |
| SCR-13 | "Re-score without those votes" | a checkbox per vote, a reason (organized or automation), and "Re-score without the selected votes" | Changed: AC-22 is hand-picked (owner decision, ASK 5). |
| SCR-04 | both provider buttons | buttons from `LOGIN_PROVIDERS` (GitHub only at first) | Changed: matches the accepted GitHub-only launch (runbook). |
| SCR-04 | the page exchanged the token on load (server) | the page in the browser trades the token with a POST and clears it from the address bar | Changed: an address must not sign anyone in (review 46). |

