-- voto Day votes Durable Object (SQLite storage, one database per launch day)
CREATE TABLE IF NOT EXISTS day_state (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  day          TEXT NOT NULL,
  state        TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'locked', 'scored')),
  scored_at    INTEGER,
  delete_after INTEGER
);
CREATE TABLE IF NOT EXISTS vote (
  voter_id           TEXT NOT NULL,
  launch_id          TEXT NOT NULL,
  cast_at            INTEGER NOT NULL,
  is_self            INTEGER NOT NULL DEFAULT 0 CHECK (is_self IN (0, 1)),
  turnstile_ok       INTEGER NOT NULL CHECK (turnstile_ok IN (0, 1)),
  provider           TEXT NOT NULL CHECK (provider IN ('github', 'google')),
  provider_age_days  INTEGER NOT NULL CHECK (provider_age_days >= 0),
  voto_active_days   INTEGER NOT NULL CHECK (voto_active_days >= 0),
  signals            TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (voter_id, launch_id)
);
CREATE INDEX IF NOT EXISTS idx_vote_launch ON vote (launch_id, cast_at);
CREATE TABLE IF NOT EXISTS vote_score (
  launch_id  TEXT NOT NULL,
  voter_id   TEXT NOT NULL,
  trust      REAL NOT NULL CHECK (trust >= 0 AND trust <= 1),
  reason     TEXT NOT NULL CHECK (reason IN ('counted', 'self', 'automated', 'coordinated', 'low_trust')),
  cluster_id TEXT,
  PRIMARY KEY (launch_id, voter_id)
);
CREATE TABLE IF NOT EXISTS row_use (
  id           INTEGER PRIMARY KEY CHECK (id = 1),
  utc_day      TEXT NOT NULL,
  rows_read    INTEGER NOT NULL,
  rows_written INTEGER NOT NULL
);
