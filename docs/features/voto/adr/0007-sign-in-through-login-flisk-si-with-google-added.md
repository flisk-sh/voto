---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0007 — Sign in through login.flisk.si with Google added

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

The owner chose GitHub or Google sign-in. Ranker already signs in through the shared Flisk Login, which supports GitHub only today.

## Decision drivers

- Sign-in with GitHub or Google (spec owner decision)
- One login across Flisk products
- No passwords or provider tokens stored (Ranker's auth note)

## Considered options

1. **Add Google to login.flisk.si** and read its signed token in Voto.
2. **Voto signs in itself** with its own GitHub and Google setup.

## Decision outcome

**Chosen:** Add Google to login.flisk.si. One shared, already reviewed login; Voto only checks the signed token and keeps a session cookie.

## Consequences

**Positive**
- No second login system to secure
- A Flisk account works on Voto and Ranker alike

**Negative**
- Work in the login repo blocks Google sign-in for Voto
- Trust signals need the provider account age; login must pass it in the token

**Neutral**
- Voto can launch with GitHub only if Google lags

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: ADR-0005
