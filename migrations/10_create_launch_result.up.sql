-- voto D1 catalog: 10_create_launch_result
CREATE TABLE IF NOT EXISTS launch_result (
  launch_id          TEXT PRIMARY KEY REFERENCES launch(id),
  day                TEXT NOT NULL REFERENCES launch_day(day),
  rank               INTEGER CHECK (rank IS NULL OR rank >= 1),
  score              INTEGER NOT NULL CHECK (score >= 0),
  votes_received     INTEGER NOT NULL CHECK (votes_received >= 0),
  nc_automated       INTEGER NOT NULL DEFAULT 0 CHECK (nc_automated >= 0),
  nc_coordinated     INTEGER NOT NULL DEFAULT 0 CHECK (nc_coordinated >= 0),
  nc_low_trust       INTEGER NOT NULL DEFAULT 0 CHECK (nc_low_trust >= 0),
  rules_version      TEXT NOT NULL,
  scored_at          INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_launch_result_day_rank ON launch_result (day, rank);
