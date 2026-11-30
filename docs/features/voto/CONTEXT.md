# Context — voto

## Glossary

### Roles

- **Visitor** — anyone looking at Voto without signing in. Can browse the board, product pages and past results. Cannot vote or submit.
- **Voter** — a person signed in with a GitHub or Google account. Can cast, and take back, votes.
- **Maker** — a Voter who submitted a product. Owns that product's listing.
- **Moderator** — Voto staff. Reviews flagged submissions, handles reports and appeals, and is the only role that can ban.

### Terms

- **Product** — anything people can use or buy: software, app, hardware or service. A source repo is optional. A product is identified by its website, or by its app store page when it has no website, across all Makers.
- **Listing** — a product's public page: name, tagline, website, category, kind, platforms, and its listing facts.
- **Listing facts** — the structured buying information on a listing: pricing model (free, freemium, subscription, one-time, quote), price, currency, free trial, launch offer with end date, pricing page, refunds, source code link.
- **Price check** — Voto re-reading a listing's pricing page on a schedule and marking the listing as changed when the shown price no longer matches, showing the price found next to the Maker's price until the Maker updates it.
- **Launch** — one product's appearance on one launch day. A product launches once; a relaunch needs a material change and a Moderator's approval.
- **Launch day** — one calendar day in Pacific Time, 00:00 to 24:00, following daylight saving. All launches for a day go live together at its start (shown as 00:01 PT). Picked 2 to 60 days ahead; can be moved until 2 days before. Launch offer end dates and daily limits use the same Pacific Time day.
- **Board** — the list of a launch day's launches.
- **Sealed** — the state of a launch day before the reveal: no vote counts and no ranks are visible to anyone, Makers included.
- **Shuffle** — the board's order while sealed: a random order made for each person viewing the board (each browser, when signed out) that stays the same for that person all launch day, so paging and reloading are consistent and no slot is worth buying.
- **Vote lock** — 22:00 PT on the launch day. After it, votes can no longer be cast or taken back for that day.
- **Reveal** — the moment after the launch day ends when ranks and scores become visible; raw vote counts are never published.
- **Vote trust** — how much one vote counts, from zero to one. It starts from the Voter's account standing (the sign-in provider account's age and history, which gives older GitHub accounts more than Google accounts, plus real activity on Voto) and is lowered for a vote that clusters with a coordinated group on that launch. Proven automation counts zero; a Maker's vote for their own launch counts zero; new or thin accounts count a little; established accounts count fully.
- **Score** — the sum of vote trust over a launch's votes, shown as a whole number. Rank is ordered by score.
- **Correction window** — the 3 days after a reveal when Moderators can re-score the day for proven automation or organized voting. After it, the day is final and its awards are issued.
- **Not-counted votes** — the trust a launch's votes did not carry, reported in whole votes' worth, each vote under one main reason (automated, then coordinated group, then low-trust account). Shown to the launch's Maker and to Moderators only, as totals in broad reason groups (automated, low-trust accounts, coordinated groups). Never shown per vote, and never shown publicly as a mark against a product.
- **Ranker stars** — stars gained on GitHub as tracked by Flisk Ranker. Shown on a listing that names a source repo. Has no effect on score or rank.
- **Listing lock** — at the start of its launch day a listing locks: only its listing facts can change until the reveal.
- **Ban** — a Moderator's decision, needing recorded evidence that a Maker organized votes. It blocks the account from signing in, voting and submitting and removes the launch the organized votes went to from its day's results. An upheld appeal restores everything.
- **Report** — a Voter's note to Moderators that a listing is spam or wrong, or that a launch is getting organized votes.
- **Import** — filling a new listing from one pasted link: a website, an app store page, a package page, a source repo or a Product Hunt page.
- **Unclaimed listing** — a listing Voto made itself from public sources so the catalog is not empty. It can be viewed, but never launches and never takes votes until claimed.
- **Claim** — a Maker proving they run a product by placing a claim code (a meta tag or /.well-known/voto.txt) on its website, which makes them the Maker of its unclaimed listing.
- **Launch badge** — an image a Maker places on their site. While sealed it says the product is launching on Voto today; after the reveal it shows the rank, date and any award. A listing whose site shows the badge is verified.
- **Award** — a dated title for the top launches of a day, week or month, issued after the correction window, only for periods with at least 10 launches.
- **Mention** — a recent public post on an outside discussion site that names a product. Shown on its listing; no effect on score.
