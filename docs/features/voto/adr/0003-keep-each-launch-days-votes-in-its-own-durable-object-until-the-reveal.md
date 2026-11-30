---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0003 — Keep each launch day's votes in its own Durable Object until the reveal

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

The core promise is that nobody, staff included, can see counts before the reveal. Votes also need one vote per Voter per launch, a hard vote lock at 22:00 PT, and take back.

## Decision drivers

- Seal integrity: 0 counts or ranks of a sealed day exposed (spec §6)
- Vote integrity: at most one vote per launch per Voter (spec §6)
- Moderators see per-vote detail only after the reveal (spec AC-21)

## Considered options

1. **A Durable Object per launch day** whose only operations before close are cast, take back and did-I-vote.
2. **A D1 votes table** with a unique Voter and launch pair and no read path in code.

## Decision outcome

**Chosen:** A Durable Object per launch day, the single authoritative store of votes. The seal becomes structural: no operation exists that returns a tally before the day closes; one-vote and vote-lock rules are enforced here; the object scores its own day in an alarm after 24:00 PT.

## Consequences

**Positive**
- Seal enforced by the shape of the code, testable with one unit test
- No D1 writes for votes, saving the 100,000 daily write budget for the catalog
- Strongly consistent per day without locks

**Negative**
- A new storage kind to learn and back up
- Cross-day questions (a Voter's history) need the reveal to copy data into D1

**Neutral**
- Votes and signals stay in the object for 30 days (correction window and Moderator review), then are deleted; only scores, ranks and Maker totals go to D1

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: ADR-0005
