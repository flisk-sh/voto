---
status: Accepted
owner: "odykyi"
updated_at: "2026-12-27"
ticket: "voto"
---

# 0018 — Votes stop at Voto's own share of storage rows

- **Status:** Accepted when the owner merges it
- **Date:** 2026-12-27
- **Deciders:** odykyi (asked for less Durable Object use and more gates), with Claude for the details

## Context

All Durable Objects of the Cloudflare account share 5,000,000 rows read and 100,000 rows written a UTC day. Over either limit none of them starts, whichever site it belongs to. On 2026-12-26 GEL's ledger read 5,044,574 rows by 18:15 UTC, and Voto's votes and results were refused until midnight. The ledger was repaired and has a share of its own since then (flisk-sh/gel, ADR 0053). Voto was not the cause: every other Durable Object together read under 3,000 rows.

Voto had a gap of its own. Nothing limited how often one person votes and takes the vote back, and each vote writes rows. A script with one account could have used up the account's writes.

Rows per call, measured in Cloudflare's local runtime on a day with 5,000 votes:

| Call | Read | Written |
| --- | --- | --- |
| Open the day's object | 2 | 0 |
| Vote | 2 | 3, and 1 for the alarm |
| Take back | 3 | 1 |
| My votes (10 votes) | 11 | 0 |
| Score the whole day, once | about 54,000 | about 10,000 |

## Decision

1. **One voter may change votes 200 times an hour.** More is `rate.limited`. The count is in memory, so it costs no rows.
2. **A day's votes stop at 1,000,000 rows read or 45,000 written a UTC day.** Votes, take-backs and "my votes" then answer `vote.paused` (503) until midnight UTC. The day's object counts what its own questions cost and saves the count now and then.
3. **Scoring and Moderators are counted but not stopped.** They are few, and a day must open.
4. **A vote sets the alarm only when it is not set yet.** That saves one of four rows written.
5. **When Cloudflare refuses the storage, the person reads that voting is paused.** Before, it was "Something went wrong".
6. **A test reads SQLite's plan** for every question a visitor can cause and fails on one that walks through a table.

## Consequences

- About 15,000 votes fit in one day. Raise `WRITES_PER_DAY` in `src/adapters/dayvotes/row-share.ts` before a launch day that needs more.
- The share is counted per launch day's object. Two days are open to calls at the same time only around midnight Pacific.
- Another site can still use up the account's allowance. GEL's hourly watch warns at half of it (flisk-sh/gel, ADR 0019).

## Links

- Related ADR: ADR-0001, ADR-0003, ADR-0017

## Added 1 January 2027: requests count too

The account also has 100,000 Durable Object requests a day, and every alarm is one. A day's object set its alarm to the wipe time again after
the wipe, so it woke without end and used 111,429 requests, which stopped every object of the account until midnight UTC. An object now sets an
alarm only while something is left to wake for (`test/adapters/dayvotes/alarm-after-wipe.test.ts`).
