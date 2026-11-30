-- voto D1 catalog: 12_create_mod_case
CREATE TABLE IF NOT EXISTS mod_case (
  id               TEXT PRIMARY KEY,
  kind             TEXT NOT NULL CHECK (kind IN ('flagged_submission', 'report', 'appeal', 'relaunch_request', 'ban_review')),
  state            TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'decided')),
  listing_id       TEXT REFERENCES listing(id),
  launch_id        TEXT REFERENCES launch(id),
  opened_by        TEXT REFERENCES account(id),
  report_reason    TEXT CHECK (report_reason IS NULL OR report_reason IN ('spam', 'wrong', 'organized_votes')),
  note             TEXT,
  decision         TEXT CHECK (decision IS NULL OR decision IN ('approved', 'rejected', 'banned', 'upheld', 'dismissed')),
  decision_reason  TEXT,
  decided_by       TEXT REFERENCES account(id),
  decided_at       INTEGER,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  CHECK (kind <> 'report' OR report_reason IS NOT NULL),
  CHECK (state = 'open' OR (decision IS NOT NULL AND decided_by IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_mod_case_queue ON mod_case (state, kind, created_at);
CREATE INDEX IF NOT EXISTS idx_mod_case_listing ON mod_case (listing_id);
CREATE INDEX IF NOT EXISTS idx_mod_case_launch ON mod_case (launch_id);
CREATE INDEX IF NOT EXISTS idx_mod_case_opened_by ON mod_case (opened_by);
CREATE INDEX IF NOT EXISTS idx_mod_case_decided_by ON mod_case (decided_by);
