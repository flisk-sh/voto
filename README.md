# Voto

A launch site where products launch for a day and votes stay sealed until the day ends. Runs on the Cloudflare free plan (one Worker, D1, a Durable Object with SQLite storage, one cron trigger).

- Spec, design and tasks: `docs/features/voto/`
- How the Ranker repo hands over and the order of going live: [docs/ranker-handoff.md](docs/ranker-handoff.md)
- Operator runbook (secrets, alerts, re-arming a reveal, correcting a day): [docs/runbook.md](docs/runbook.md)

Local checks: `bun test`, `bun run typecheck`, `bun run lint`, `bun run spectral`. Nothing here deploys; no Cloudflare account or secret is needed to run the tests.

## Signing in

People sign in through [login.flisk.si](https://login.flisk.si), which uses GitHub. The Worker starts and finishes the sign-in itself (`/auth/start`, `/auth/done`, with the shared file `src/flisk-session.js`). Voto keeps two cookies, both host-only (`__Host-`): `__Host-flisk_voto` keeps you signed in for 30 days, and `__Host-flisk_voto_state` protects a sign-in that has started, for 10 minutes. The token from login holds your GitHub name and number (and, when login adds it, when GitHub made the account); Voto takes the picture's address from the number and stores no email.

## Privacy

The pages use the typeface Flisk Sans. The stylesheet comes from flisk.si and the font files from GitHub (raw.githubusercontent.com), so GitHub receives the visitor's IP address when a page loads.
