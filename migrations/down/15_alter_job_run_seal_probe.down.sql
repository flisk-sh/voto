-- voto D1 catalog: undo 15_alter_job_run_seal_probe
CREATE TABLE job_run_old (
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
INSERT INTO job_run_old SELECT id, job, run_key, state, attempts, cursor, last_error, created_at, updated_at FROM job_run WHERE job <> 'seal_probe';
DROP INDEX IF EXISTS idx_job_run_retry;
DROP TABLE job_run;
ALTER TABLE job_run_old RENAME TO job_run;
CREATE INDEX IF NOT EXISTS idx_job_run_retry ON job_run (state, updated_at) WHERE state = 'failed';
