---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0006 — Check every vote with an invisible Turnstile challenge

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

Scripted browsers are the cheapest attack. A free check that runs in the Voter's browser gives a strong signal without asking the person to do anything.

## Decision drivers

- Proven automation counts zero (spec AC-14)
- Free plan only (SAD §2)
- No extra friction for honest Voters

## Considered options

1. **Invisible Cloudflare Turnstile on each vote**, result saved as a signal.
2. **No browser check**, rely on account signals only.

## Decision outcome

**Chosen:** Invisible Turnstile on each vote. It is free, runs in the background, and its failure is a strong automation signal at reveal.

## Consequences

**Positive**
- Catches headless and scripted voting cheaply
- No puzzles for real people in the normal case

**Negative**
- One extra outside call per vote
- A failed or missing token lowers trust; it never blocks the vote, so the seal stays silent

**Neutral**
- Could be swapped for another challenge without changing scoring

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §8
- Related ADR: ADR-0005
