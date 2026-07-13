ALTER TABLE commitments ADD COLUMN scope TEXT NOT NULL DEFAULT 'target_date';
ALTER TABLE commitments ADD COLUMN expires_at TEXT;

ALTER TABLE plan_adjustments ADD COLUMN from_date TEXT;
ALTER TABLE plan_adjustments ADD COLUMN to_date TEXT;
ALTER TABLE plan_adjustments ADD COLUMN workout_type TEXT;

UPDATE plan_adjustments SET from_date = logical_date WHERE from_date IS NULL;

CREATE INDEX IF NOT EXISTS idx_commitments_followup ON commitments(status, due_at, next_followup_at);
CREATE INDEX IF NOT EXISTS idx_commitments_scope ON commitments(commitment_type, target_date, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_adjustments_from_to ON plan_adjustments(from_date, to_date, confirmation_status);
