# Voto

A launch site where products launch for a day and votes stay sealed until the day ends. Runs on the Cloudflare free plan (one Worker, D1, a Durable Object with SQLite storage, one cron trigger).

- Spec, design and tasks: `docs/features/voto/`
- How the Ranker repo hands over and the order of going live: [docs/ranker-handoff.md](docs/ranker-handoff.md)
- Operator runbook (secrets, alerts, re-arming a reveal, correcting a day): [docs/runbook.md](docs/runbook.md)

Local checks: `bun test`, `bun run typecheck`, `bun run lint`, `bun run spectral`. Nothing here deploys; no Cloudflare account or secret is needed to run the tests.
