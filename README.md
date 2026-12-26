# Voto

A launch site where products launch for a day and votes stay sealed until the day ends. Runs on the Cloudflare free plan (one Worker, D1, a Durable Object with SQLite storage, one cron trigger).

- Spec, design and tasks: `docs/features/voto/`
- How the Ranker repo hands over and the order of going live: [docs/ranker-handoff.md](docs/ranker-handoff.md)
- Operator runbook (secrets, alerts, re-arming a reveal, correcting a day): [docs/runbook.md](docs/runbook.md)

Local checks: `bun test`, `bun run typecheck`, `bun run lint`, `bun run spectral`. Nothing here deploys; no Cloudflare account or secret is needed to run the tests.

## Signing in

People sign in through [login.flisk.si](https://login.flisk.si), which uses GitHub. The Worker starts and finishes the sign-in itself (`/auth/start`, `/auth/done`, with the shared file `src/flisk-session.js`). Voto keeps two cookies, both host-only (`__Host-`): `__Host-flisk_voto` keeps you signed in for 30 days, and `__Host-flisk_voto_state` protects a sign-in that has started, for 10 minutes. The token from login holds your GitHub name and number (and, when login adds it, when GitHub made the account); Voto takes the picture's address from the number and stores no email.

## The partner card

Under the day's launches, "Products to discover" shows real products that Voto listed itself ([ADR 0016](docs/features/voto/adr/0016-list-real-products-under-the-board.md)). They have not launched here and take no votes until their owner claims them.

Under today's board there is one card from the free exchange [ads.flisk.si](https://ads.flisk.si): a partner's, or ours when there is none ([ADR 0015](docs/features/voto/adr/0015-show-one-partner-card-under-the-board.md)). It is not a launch, nobody pays for it, and it has no part in votes or ranks.

## Privacy

The Worker asks ads.flisk.si for the partner card for all visitors together and sends nothing about anybody. The card's picture loads from ads.flisk.si, a Flisk site, so Cloudflare, which runs both, gets the visitor's IP address.

The pages use the typeface Flisk Sans. The stylesheet comes from flisk.si and the font files from GitHub (raw.githubusercontent.com), so GitHub receives the visitor's IP address when a page loads.
