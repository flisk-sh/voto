---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0012 — Send the few important notices through a free email service tier

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

The spec tells Makers about bans and price changes by email. Cloudflare's own email sending only reaches verified addresses, so it cannot email arbitrary Makers.

## Decision drivers

- Ban told by email and on next visit (spec AC-18)
- Free plan only (SAD §2)

## Considered options

1. **A transactional email service's free tier** for ban, rejection, price change and appeal outcome to Makers, plus operational alerts to the owner.
2. **In-app notices only**.

## Decision outcome

**Chosen:** A free email tier for the few messages that matter, with in-app notices always shown too.

## Consequences

**Positive**
- Makers learn about serious events without visiting

**Negative**
- One outside account and key to manage
- Free tier volume caps; only critical messages are sent

**Neutral**
- The mail adapter is one module; providers can change

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §8
- Related ADR: ADR-0009
