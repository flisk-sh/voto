---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0014 — Fetch every outside page through one guarded fetcher

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

Import, price checks, badge and claim checks and mentions all fetch pages from addresses people type. That is an open door for requests to private addresses, huge pages and slow servers.

## Decision drivers

- Import used to fetch internal or private addresses: only public web pages (spec §6.1)
- 50 outside calls per run and 10 ms CPU (SAD §2)

## Considered options

1. **One guarded fetcher** with public-address check, size and time limits, no cookies, and a clear user agent.
2. **Each module fetches on its own**.

## Decision outcome

**Chosen:** One guarded fetcher for every outside page.

## Consequences

**Positive**
- One place to review and test for request-forgery protection
- Consistent limits keep jobs inside free budgets

**Negative**
- Slightly less flexibility per caller
- **Platform limit (review lap 2, R23).** The guard judges the address written in the link: it refuses private, loopback, link-local, IPv4-mapped and translated, NAT64, 6to4, Teredo and discard-only addresses, and private-looking names. A public-looking name that a DNS server answers with a private address (for example `127.0.0.1.nip.io`) cannot be caught: a Worker's `fetch` does not let it see or pin the address it resolves to. The mitigation is that Cloudflare's own network is what connects (a Worker cannot reach the owner's laptop or a private network through `fetch`), that a body is only ever read as text with size and time limits, and that nothing it reads is returned to the caller beyond the facts Voto extracts.

**Neutral**
- Ranker's resolveLink and fetchSite logic can be ported into it

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §8
- Related ADR: ADR-0010
