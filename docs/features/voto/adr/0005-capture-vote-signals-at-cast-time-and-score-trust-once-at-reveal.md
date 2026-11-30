---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0005 — Capture vote signals at cast time and score trust once at reveal

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

Vote trust depends on account standing, activity, browser checks and how votes cluster with others on the same launch. Clustering is only knowable once the day is complete.

## Decision drivers

- Trust-weighted votes, zero for automation, a little for new accounts (spec AC-13, AC-14)
- Not-counted totals by broad reason (spec AC-15)
- 10 ms CPU per request (SAD §2)
- Rules must change without touching live voting

## Considered options

1. **Save signals at vote, score once at reveal.**
2. **Score each vote when it is cast.**

## Decision outcome

**Chosen:** Save signals at vote and score at reveal. The vote path stays cheap, coordination can be seen across the whole day, and rules can be tuned before each reveal.

## Consequences

**Positive**
- Cheap vote path within CPU limits
- Coordinated groups can be detected with the full day in view
- Correction window re-runs the same scoring

**Negative**
- Reveal job must finish within 15 minutes of 24:00 PT on free limits
- Signals must be chosen up front; a new signal only helps future days

**Neutral**
- Scoring is a pure function of signals and rules, easy to test and replay

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: ADR-0003, ADR-0006, ADR-0011
