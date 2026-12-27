# ADR-0021: Invite a maker to the card swap after a launch

Status: Accepted by the owner (2026-12-27). The plan is [ADR 17 of the exchange](https://github.com/flisk-sh/partners/blob/main/docs/adr/0017-partner-program.md).

## Context

The free card swap at partners.flisk.si works but has almost no partners. A maker who has just launched wants to be seen.

## Decision

- After a submit, and on each scheduled, live or revealed launch in My launches, one button: "Show it on Flisk sites too".
- It opens a new card there with the website and the name filled in (`/new?url=…&name=…`). The address and the name are public on the listing; nothing about the person goes along.
- No button for a product without an https website, or with one of Flisk's own addresses (the exchange refuses those).

## Consequences

- A link only: no request between the two services, and no email.
- If 30 days bring no partner from Voto, take the button away and ask makers why.
