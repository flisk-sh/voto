-- voto D1 catalog: 11_create_award
CREATE TABLE IF NOT EXISTS award (
  id           TEXT PRIMARY KEY,
  period_kind  TEXT NOT NULL CHECK (period_kind IN ('day', 'week', 'month')),
  period_key   TEXT NOT NULL,
  place        INTEGER NOT NULL CHECK (place BETWEEN 1 AND 3),
  launch_id    TEXT NOT NULL REFERENCES launch(id),
  issued_at    INTEGER NOT NULL,
  UNIQUE (period_kind, period_key, place)
);
CREATE INDEX IF NOT EXISTS idx_award_launch ON award (launch_id);
