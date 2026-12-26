---
status: Accepted
owner: "odykyi"
updated_at: "2026-12-26"
ticket: "voto"
---

# 0017 — Run the tick from Voto's own clock

- **Status:** Accepted when the owner merges it
- **Date:** 2026-12-26
- **Deciders:** odykyi (asked for launch days that start on time), with Claude for the details

## Context

The tick should run every 5 minutes (ADR-0009). The account has no free cron trigger, so a scheduled GitHub Actions workflow starts it. GitHub ran that workflow only 4 to 5 times a day between Dec 23 and 26, so launch days started hours late.

## Decision

1. **One Durable Object, `Ticker`, is the clock.** Its alarm runs the tick and sets the next alarm 5 minutes later. The next alarm is set first, so a tick that fails does not stop the clock.
2. **GitHub's workflow stays as the starter.** `POST /internal/tick` goes to the clock, which runs a tick and starts the alarm when it is not running. One GitHub run in a day is enough.
3. **Ticks sent through the clock never overlap.** A request during a tick gets that tick's answer.
4. **Without the clock, the tick still runs.** Cloudflare refuses every Durable Object once the account's daily free allowance is used up. Then the endpoint runs the tick itself and names the reason in `clock_error`.

## Consequences

- About 288 alarms and 288 rows written a day, of 100,000 requests and 100,000 rows the free plan allows the account.
- While the allowance is used up, ticks come only as often as GitHub runs, and nobody can vote. The allowance resets at 00:00 UTC, and the next GitHub run starts the clock again if it stopped.
- To stop the clock, remove the `TICKER` binding and the code that uses it. A migration that deletes the class must follow (`deleted_classes`).

## Links

- Related ADR: ADR-0001, ADR-0003, ADR-0009
