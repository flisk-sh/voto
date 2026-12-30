# 0022. Proof of the website decides who runs a listing

- Status: Accepted (2026-12-30, asked for by Kate: no name may stay out of reach because somebody else took it first)
- Changes: AC-30, which spoke of unclaimed listings only

## Context

A product is listed once. Anyone may submit any website without proof, and then becomes its Maker. The real owner was told "This listing already has a Maker" and had to write to us.

## Decision

- A claim can be started on any listing that is not yours already, with the same proof as before: the claim code in a `voto-claim` meta tag or in `/.well-known/voto.txt`.
- The person who proves the website last is the Maker. The launches move with the listing; votes and results stay.
- The person who had it gets a notice.
- A banned account still cannot claim.

## Considered options

- **Ask for proof at submit.** A step for every Maker, many of whom cannot edit their site at that moment.
- **Protect a Maker who proved it themselves.** A product that changed hands would be stuck with its old owner.

## Consequences

- Whoever can write files on a product's website can take its listing. They could already change the site itself.
- A listing with only an app store page cannot be proven, as before.
