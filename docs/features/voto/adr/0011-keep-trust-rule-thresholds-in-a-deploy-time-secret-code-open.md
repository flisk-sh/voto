---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0011 — Keep trust-rule thresholds in a deploy-time secret, code open

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

The spec forbids publishing exact anti-cheat rules. Flisk repos are public and guarded by GEL, so rules written in code would be readable by anyone.

## Decision drivers

- Never publish exact anti-cheat rules or per-vote reasons (spec §3)
- Rules can change between reveals (ADR-0005)

## Considered options

1. **Scoring code open, thresholds and weights in a secret** loaded at reveal.
2. **Whole scoring module in a private repo**.

## Decision outcome

**Chosen:** Open code, secret thresholds. The logic is reviewable and tested with sample thresholds, while the live numbers stay out of the repo and every response.

## Consequences

**Positive**
- Code stays in one public repo with normal CI
- Tuning needs no code change or deploy of logic

**Negative**
- Someone can still learn which signals exist, just not their weights
- Secret must be backed up outside the repo

**Neutral**
- Tests run with a public sample rule set

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §8
- Related ADR: ADR-0005
