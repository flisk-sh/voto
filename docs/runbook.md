# Voto runbook (operator)

Voto runs on the **Cloudflare free plan only**: one Worker, one D1 database, two Durable Object classes with SQLite storage (the votes and the clock), and a 5-minute tick (see "The tick"). Nothing here needs, and nothing may add, a paid service. Never put a real secret in this repository.

## What runs where

| Part | What it is |
|---|---|
| Worker `voto` | pages, the JSON API and the badge image |
| D1 `flisk-inference` (shared) | listings, launches, results, notices, cases, job rows |
| Durable Object `DayVotes` | one per Pacific Time day; holds that day's votes and scores them at the end of the day |
| Durable Object `Ticker`: the tick every 5 minutes (started by `POST /internal/tick` from `.github/workflows/tick.yml`) | one dispatcher; every 5 minutes it runs the day jobs, reveal hand-off, awards, the seed, the seal probe, badge re-checks, price checks and mentions, then housekeeping |

## The tick

The free plan allows 5 cron triggers per account and this account has used them all (Cloudflare error 10072 on 2026-11-29), so Voto has **no cron trigger**. The Durable Object `Ticker` is the clock: its alarm runs the tick every 5 minutes (ADR-0017). `.github/workflows/tick.yml` calls `POST https://voto.flisk.si/internal/tick` to start it, with `Authorization: Bearer <TICK_TOKEN>`. The endpoint runs exactly the work the cron would (`scheduled` and the endpoint share one function). A wrong or missing token, or any method but POST, gets a plain 404; with no `TICK_TOKEN` set the path does not exist.

- Setup: choose a random token of at least 32 characters, set it as the Worker secret `TICK_TOKEN` (`wrangler secret put TICK_TOKEN`) and as the GitHub repository secret `VOTO_TICK_TOKEN` (repository Settings, Secrets and variables, Actions). Both must be the same value.
- GitHub skips most of the workflow's scheduled runs. That is fine while the clock runs: one run in a day is enough to start it again. After a deploy that adds or repairs the clock, start the workflow once by hand.
- The answer of a tick is in the workflow's log. `clock_error` means Cloudflare refused the clock and the tick ran without it. "Exceeded allowed rows read or written in Durable Objects free tier" means the whole account used up its daily allowance: votes are refused too, until 00:00 UTC. Look in Cloudflare, Workers & Pages, Durable Objects, for the app that uses it up. GEL's hourly watch opens an issue in flisk-sh/gel at half of the limit.
- Voto stops its own votes before that: `vote.paused` at its share of rows, `rate.limited` for one voter with more than 200 changes in an hour (ADR-0018, `src/adapters/dayvotes/row-share.ts`).
- GitHub turns off scheduled workflows in a repository after 60 days with no commits. Push a commit, or run the workflow by hand (`workflow_dispatch`), to wake it.
- If a Cloudflare cron slot is ever free, put `[triggers] crons = ["*/5 * * * *"]` back in `wrangler.toml`; the Worker handles both.

## Database

Voto has no database of its own: the free plan caps the number of D1 databases, so its tables live in the shared `flisk-inference` database next to the inference, `host_*` and `fleet_*` tables. Voto's table and index names do not clash with theirs (checked 2026-11-29). The 17 files in `migrations/` were applied once, in order, with `wrangler d1 execute flisk-inference --remote --file migrations/NN_*.up.sql`. A new migration is applied the same way, never with `wrangler d1 migrations apply` (that would write into the other products' `d1_migrations` list). Voto's request and read limits count together with those products' (rows read 5 million a day, one database). Deleting or restoring `flisk-inference` affects all of them.

## Secrets

Set with `wrangler secret put <NAME>` by the owner, at deploy time. The repository holds names only (see `wrangler.toml`). The encrypted copy of each value lives in the owner's password manager, never in the repository, a chat or an email.

| Name | What for |
|---|---|
| `TRUST_RULES` | the anti-cheat thresholds (ADR-0011). Without it a reveal does not run: the board stays sealed, which is the safe failure. |
| `SESSION_SECRET` | signs the session cookie `__Host-flisk_voto` (a secret of this site only) |
| `TICK_TOKEN` | the bearer token the GitHub Actions workflow sends to start a tick (see "The tick"). Without it nothing starts the tick. |
| `TURNSTILE_SECRET` | checks the browser challenge on each vote |
| `EMAIL_SERVICE_KEY` | sends notice and alert email |
| `OWNER_EMAIL` | where owner alerts go (**required**: without it every owner alert fails loudly instead of being sent). A secret only so the address stays out of the public repo. |
| `CF_ANALYTICS_TOKEN` | A read-only Cloudflare analytics token for the usage alerts. Made and renewed by flisk-sh/secrets (target `voto-worker-usage`) and put on the Worker by the `usage-alerts` deploy job, with `CF_ACCOUNT_ID`; nobody runs `wrangler secret put`. The tick answer shows `usage`: `ok`, `off` or `failed: <reason>`. See "Usage numbers". |

Plain settings (not secrets), all in `wrangler.toml`: `MODERATORS` (comma list of `provider:id`, **required**), `TURNSTILE_SITE_KEY` (**required**: the public key of the invisible browser check; while it is empty no check runs and every vote keeps only half its trust), `LOGIN_ORIGIN`, `LOGIN_PUBLIC_KEY`, `PUBLIC_ORIGIN`, `RANKER_BASE`, `EMAIL_FROM`, and the optional `CF_ACCOUNT_ID`.

**Login (flisk-sh/connectors ADR 0142):** the Worker does the whole sign-in with the shared file `src/flisk-session.js` (never edited here; the source is in flisk-sh/gel). The button on `/sign-in` goes to `/auth/start`, which sends the person to `https://login.flisk.si/start?return=<PUBLIC_ORIGIN>/auth/done?s=<state>` and sets the cookie `__Host-flisk_voto_state` (10 minutes, holds the state and the page to come back to). After GitHub, login sends a 302 to `/auth/done` with `flisk_token`: `<payload>.<signature>`, Ed25519, payload `{ login, id, aud, iat, exp }`, valid 60 seconds, `aud` must equal `PUBLIC_ORIGIN`, and the state must match the cookie. Voto checks it with login's **public** key `LOGIN_PUBLIC_KEY` (also at `https://login.flisk.si/key`), makes or finds the account, sets the session cookie `__Host-flisk_voto` (30 days) and goes back to the page. A banned account gets a session too and lands on `/me/notice`. GitHub is the only provider. The token carries a `created_at` claim only when login adds one; without it the account-age part of the trust weight is 0. **Ranker (ASK 3 closed 2026-11-30):** `GET /api/v1/stars?repo=<GitHub URL>` answers `{stars}` (404 when Ranker does not track the repo) and `GET /api/v1/seed?limit&cursor` answers `{items, next_cursor}`; both live on ranker.flisk.si since flisk-sh/ranker#80 and checked against `src/adapters/ranker/client.ts`.

Changing `TRUST_RULES` needs no code change and no redeploy of code: set the secret again. Changes apply from the next reveal; a finished day keeps the `rules_version` it was scored with.

## Before launch

A green test run is not a working site. Do these by hand on the deployed Worker, with a test account, before telling anyone:

1. Open the board in a private window: the page loads, the list is shuffled and shows no count or rank.
2. Sign in through login.flisk.si and come back to the page you were on. If this fails, the login shape does not match the login service (ASK 3). The code lives in `src/flisk-session.js` (shared), `src/adapters/login/session.ts` and the `/auth/start` and `/auth/done` routes in `src/worker.ts`.
3. Vote, see "Sealed", reload (the vote is still there), take it back, vote again. Confirm in the browser's network tab that the Turnstile script loaded from challenges.cloudflare.com (needs `TURNSTILE_SITE_KEY`).
4. Submit a test product for 2 days ahead and check it in My launches.
5. Ranker's two endpoints were checked on 2026-11-30 (ASK 3 closed). Re-check only if Ranker changes them.

## Behaviour to know (review lap 2)

- **Imports** (one link to fill a listing form): 20 an hour per person, 40 a day per person and 300 a day for the whole site (user decision, ASK 11). A link on a code host or store (GitHub, an app store page) is refused with a pointer to the product's own site or store page.
- **Coordinated-group risk.** The anti-cheat groups votes that arrive from one /24 network (IPv4) or /48 (IPv6). Many mobile carriers and offices share one /24, so real, unrelated voters on one mobile network can look like a group and count less. The thresholds are in `TRUST_RULES` (ADR-0011); a Moderator reads the evidence before any ban. A failed Turnstile check keeps half the trust, and the headless-user-agent marker and the /24 grouping are accepted values (recorded in spec.md).
- **Claims.** A claim is proven only by `<meta name="voto-claim" content="CODE">` on the home page or the code as a line of `/.well-known/voto.txt`. Text elsewhere on the page, and the badge image alone, prove nothing.
- **Reports.** An approved spam report pulls a launch only while its day is unrevealed; a wrong-facts report goes to the Maker to fix; a revealed launch is never pulled on a report.
- **Seal probe.** Each tick checks at most 2 surfaces (the visitor, Maker and Moderator views, and the stored phone copy of the board), so a full pass takes several ticks. If the pass does not finish before the 22:00 PT vote lock, the owner gets the "seal probe did not finish" alert.
- **Guarded fetch.** The address check refuses private, loopback, link-local and `.arpa` names, but a public name that resolves to a private address (nip.io style) cannot be seen from a Worker; the platform does not let the code look at the resolved address (ADR-0014).
- **Awards.** After a ban or an upheld appeal the day, week and month places are issued again from the current ranks.

## Limits to re-check

The per-invocation numbers in `src/adapters/meter.ts` (50 subrequests on the free plan, a D1 batch counting as one, Cache API and Durable Object calls counting) and the 10 ms CPU budget match Cloudflare's documentation as of 2026-11-29; the pages are cited in the header of `meter.ts` (Workers limits and D1 limits). Read them again before launch and change `SUBREQUEST_LIMIT` if they moved. **Cron CPU on Workers stays unmeasured**: the CPU numbers in the tests are main-thread CPU in Bun, which is not the Workers number.

## Rollout order

Voto live and steps 1 to 5 above done (a person can really sign in, vote and take the vote back), the seed imported and checked, then the Ranker change. See `docs/ranker-handoff.md`. Never the other way round.

## Alerts and what to do first

All alerts go to `OWNER_EMAIL`, once per alert (a second tick does not repeat it).

| Alert | Meaning | First response |
|---|---|---|
| "reveal for DAY not finished" | 15 minutes after 24:00 PT the day is still unscored. The board stays sealed. | Read the reason in the mail. The answer of each tick (the log of the `tick` workflow) lists it too, under `sealed_late`. From 5 minutes after the end each tick asks the day to score itself again. |
| "reveal for DAY keeps failing" | 12 tries failed. The board stays sealed. | Fix the cause named in the mail (`TRUST_RULES`, D1). Nothing else to do: the day is tried again every hour and opens by itself. |
| "the seal probe did not finish for DAY" | The probe did not look at every surface before the vote lock (a slow tick, failed fetches or a missed cron). | Run `bun scripts/seal-probe.ts https://voto.flisk.si` by hand. If it exits 0 nothing leaks; then look at why the ticks did not finish (`job_run` rows `seal_probe`, the cron log). |
| "the sealed day DAY leaks a tally" | The daily seal probe found a count, a rank or a score on a public surface. | Stop. Treat as an incident: find the surface named in the mail; if it is a stored page, drop it (see "Drop a stored page"); if it is code, roll back to the previous version. Do not wait for the day to end. |
| "Voto: seeding stopped" | Ranker's seed endpoint failed 3 times. | See "Seed import stuck". |
| requests over 80,000 by 18:00 PT | Heading for the free plan's 100,000 per day limit. | See "Request limit". Only exists when a usage token is set (see "Usage numbers"). |
| D1 reads over 4 million in a day | Heading for the D1 read limit. | Same list as the request limit. |
| "Voto: the usage query failed" | The usage token or account id is wrong or Cloudflare refused the query. Sent once a day while it keeps failing. Nothing is watching the limits meanwhile. | Read the numbers by hand (see "Usage numbers"), then fix `CF_ANALYTICS_TOKEN` or `CF_ACCOUNT_ID`. |
| "usage alerts are off" | No `CF_ANALYTICS_TOKEN` is set. Sent once a week as a reminder. | Read the numbers by hand (see "Usage numbers"). |

If `OWNER_EMAIL` is empty, an alert is **not** sent and **not** marked done: its `job_run` row is `failed` with the reason "OWNER_EMAIL is not set", and the Worker log shows an error. Set the address and the alert goes out on the next tick.

## Usage numbers

**The deploy turns the usage alerts on.** `flisk-sh/secrets` makes and renews a read-only Cloudflare token (`CLOUDFLARE_ANALYTICS_TOKEN`, Account Analytics: Read, target `voto-worker-usage`) as a GitHub Actions secret of this repository. The `usage-alerts` job in `.github/workflows/deploy.yml` puts it on the Worker as `CF_ANALYTICS_TOKEN`, with `CF_ACCOUNT_ID`, after each deploy. Until the token exists the job only warns and the weekly "usage alerts are off" email keeps coming; read the numbers by hand meanwhile: Workers & Pages, the `voto` Worker, requests today (limit 100,000 a day); D1, the `flisk-inference` database (shared with host and fleet), rows read today (limit 5 million a day).

The query is taken from Cloudflare's GraphQL docs and has not been run against the live API; check the first alert by temporarily lowering the thresholds in `src/jobs/alerts.ts` on a test deploy.

## Request limit

The free plan allows 100,000 Worker requests a day and 10 ms of CPU per request. When requests pass 80,000 by 18:00 PT on 3 days in a row, or CPU passes 10 ms at p95:

1. move more pages to stored snapshots (the board already is one stored page for everybody, signed in or not);
2. cut any client polling;
3. shed the optional work first: mentions, then badge re-checks, then price checks (they run last in a tick and are the first to be skipped when the outside-call budget of 40 per tick runs out).

If the limit is hit, voting stops for the rest of the Pacific Time day. That is accepted by the owner (sad.md section 11); the votes already cast stay safe.

CPU: the board is one stored page for everybody, kept 60 seconds per data center (Cloudflare's Cache API is per data center). A stored page costs well under 1 ms. A request that misses gets a light page plus the launch list as data, and the browser draws the rows (user decision on review ASK 6), which took about 4 to 8 ms at p95 in Bun; `test/load/load.test.tsx` asserts the real 10 ms budget for a miss. Bun is not Workers: measure a cache miss on Workers in the first week. If it is over 10 ms there, that one request fails with an error 1102.

## Re-arm a reveal

The tick does this itself: from 5 minutes after 24:00 PT it asks the day to score itself, on every tick for 12 tries and then every hour, and it never gives a day up. To force a try after fixing the cause, delete the day's `reveal_handoff` job row (`job_run`, job `reveal_handoff`, key = the day) in D1 and start a tick. A day that was already scored is not scored twice.

## Correct a day (a Moderator, within 3 days)

A day can be re-scored for 3 days after its reveal, when a Moderator proves votes came from automation or organized voting.

1. Open the ban review for the launch in the review queue (`/mod`). The vote table shows each account, time, trust, reason and group; it is only available after the reveal and for 30 days.
2. Use "Re-score without those votes". Ranks update, the day shows "corrected" with the time, and the Maker is told.
3. After 3 days the day is **final** and its awards are issued (a period needs at least 10 scored launches). A final day cannot be re-scored; the button is disabled.

A ban needs written evidence that the Maker organized the votes. The ban removes that launch from its day and stops the account from signing in, voting and submitting; the Maker is emailed and can appeal from `/me/notice`. An upheld appeal restores everything.

## Drop a stored page

Pages are kept in the Cache API, **which is per data center**: a delete reaches only the data center that runs it, and the Cache API cannot purge across data centers on the free plan. So Voto does not rely on deletes. Each stored page is keyed by the day's version (`launch_day.updated_at`); a change to the day (a listing edit, a price change, a reveal, a correction) changes the version, and the old copy is never read again. Whatever was not re-keyed expires by itself: 60 seconds for a stored page or board (live or revealed), 5 minutes for a badge.

To force every page of one day to be rebuilt everywhere, bump that day's version in D1: `wrangler d1 execute voto --remote --command "update launch_day set updated_at = updated_at + 1 where day = 'YYYY-MM-DD'"`.

## Seed import stuck

The seed job reads Ranker's website-only products 20 at a time. If it is `dead`: fix Ranker's seed endpoint (or the shape in `src/adapters/ranker/client.ts`), then delete the `seed` row in `job_run` (job `seed`, key `seed`); the next tick starts over, and products already known are skipped.

## Products Voto lists itself

`src/data/catalog.ts` holds them (ADR-0016). The seed job saves 20 a tick under `job_run` (job `seed`, key `CATALOG_KEY`) and skips products already known. To add products, add them there and change `CATALOG_KEY`. To remove one that is still unclaimed, delete it there, then delete its `mention`, `claim`, `price_check`, `listing_plan` and `listing` rows, in that order. To fill the site without waiting for the schedule, run the `tick` workflow by hand once per 20 products.

## Links for invitations

Use `https://voto.flisk.si/claim?site=<website>` for every maker. It opens the claim page when Voto lists the product, and the launch form with the website filled in when it does not (ADR-0019). `/claim/<listing id>` works for a listed product too. Neither link proves anything: the maker still puts the claim code on their website.

## Google sign-in gap

login.flisk.si offers GitHub only, and the shared sign-in file has no other provider, so Voto has a GitHub button only (accepted deviation from AC-06, sad.md section 11). When Google is ready in the login repository, the shared file has to learn it first; then add the button back on `/sign-in`.

## Daily checks (first week)

- The seal probe starts at 12:00 PT and works through its sample over as many ticks as it needs, until the vote lock at 22:00 PT. It looks as a visitor, as a Maker and as a Moderator, and covers the launches and badges of **today's day only** (a rotating sample of 8 launches), not other days. Its `job_run` rows are `seal_probe`. To check from outside: `bun scripts/seal-probe.ts https://voto.flisk.si` (read-only; exits 1 on a leak).
- Reveal finished within 15 minutes of 24:00 PT (the `reveal_handoff` row for the day is `done`).
- Requests and D1 reads for the day, by hand (the usage alerts are off, see "Usage numbers").
- Render CPU of a board cache miss, on Workers (review ASK 6).
- The Worker log for `voto job failed` lines (a job that threw) and `voto job deferred` lines (the tick ran out of its 50 subrequests and left work for the next tick).
