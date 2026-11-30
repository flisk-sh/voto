-- voto D1 catalog: 08_create_launch_day
CREATE TABLE IF NOT EXISTS launch_day (
  day              TEXT PRIMARY KEY,
  state            TEXT NOT NULL DEFAULT 'scheduled' CHECK (state IN ('scheduled', 'live', 'revealed', 'final')),
  launch_count     INTEGER NOT NULL DEFAULT 0 CHECK (launch_count >= 0),
  stars_frozen_at  INTEGER,
  revealed_at      INTEGER,
  corrected_at     INTEGER,
  correction_note  TEXT,
  final_at         INTEGER,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_launch_day_by_state ON launch_day (state, day);
