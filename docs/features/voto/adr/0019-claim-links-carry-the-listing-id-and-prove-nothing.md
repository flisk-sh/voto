---
status: Proposed
owner: "odykyi"
updated_at: "2026-12-27"
ticket: "voto"
---

# 0019 — Claim links carry the listing ID and prove nothing

- **Status:** Proposed. Accepted when the owner merges it
- **Date:** 2026-12-27
- **Deciders:** odykyi (asked for claim links with an ID), with Claude for the details

## Context

We invite makers by email. The link in the email should open the claim of their own product, not the front page.

What exists today (checked in the code and on voto.flisk.si, 2026-12-27):

- `/claim/<listing id>` works. A signed-out person signs in and comes back to it.
- The ID is hard to get. It is in the address of the listing page, but the board shows only 12 of the 49 listed products a day and nothing else links to the rest.
- Most invited products (Kiri, for example) have no listing, so they have no ID and nothing to claim. `/submit?link=<website>` opens the launch form with their website filled in.
- The launch form is a poor start for a product that is listed: the maker learns that it has to be claimed only after sending the whole form.

## Considered options

1. **The listing ID in the link, and a finder that goes from a website to the right page.**
2. **A secret invitation ID that makes whoever opens it the Maker.** No code on the website is needed. But an email can be forwarded or sent to the wrong person, and then a stranger owns the listing. It also needs a new table and expiry rules.
3. **List every invited product first, so that each has an ID.** One kind of link for all. But the maker did not ask to be listed, and then has to put a code on their website before launching, which a product without a listing does not need.

## Decision

Option 1.

1. **The claim link is `https://voto.flisk.si/claim/<listing id>`,** with the ID the listing already has. No second ID is made.
2. **The link proves nothing.** The ID is public. Whoever opens the link still signs in and puts the claim code on the website (AC-30).
3. **A finder, `/claim?site=<website>`, picks the page** (to build):

   | The website | Opens |
   | --- | --- |
   | is listed | `/claim/<listing id>` |
   | is not listed | `/submit?link=<website>` |
   | is a page on a shared host, such as github.com | `/submit?link=<website>` |
   | is missing or not a web address | `/submit` |

   It matches the website as a submit does (`productKey`). It is a redirect to a page on Voto, never to the website, and it changes nothing.
4. **An invited product is not listed for the invitation.** Its maker submits it and owns it from the start.
5. **An invitation can use either link.** The finder is the safer one: it still works when the product gets listed, or removed and listed again with a new ID, after the email was sent.

## Consequences

- No new table, secret or expiry. The finder costs one indexed read (`listing.product_key` is unique).
- A listing that already has a Maker opens the claim page, which says so.
- Anyone can ask the finder whether a website is listed. Listings are public, so this tells nothing new.
- Voto does not know who opened an invitation. Counting that needs an ID per invitation and a decision of its own.
- Not changed here: a product without a listing can be submitted by anyone who is signed in, without proof.
- Until the finder is built, use `/claim/<listing id>` for a listed product and `/submit?link=<website>` for the others.

## Links

- Spec: [AC-30](../spec.md)
- Related ADR: ADR-0013, ADR-0016
