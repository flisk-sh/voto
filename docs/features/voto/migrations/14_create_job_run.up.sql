-- voto D1 catalog: 14_create_job_run
CREATE TABLE IF NOT EXISTS job_run (
  id          TEXT PRIMARY KEY,
  job         TEXT NOT NULL CHECK (job IN ('day_start', 'stars_freeze', 'awards', 'price_check', 'mentions', 'seed', 'badge_recheck', 'reveal_handoff')),
  run_key     TEXT NOT NULL,
  state       TEXT NOT NULL CHECK (state IN ('running', 'done', 'failed', 'dead')),
  attempts    INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  cursor      TEXT,
  last_error  TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  UNIQUE (job, run_key)
);
CREATE INDEX IF NOT EXISTS idx_job_run_retry ON job_run (state, updated_at) WHERE state = 'failed';
