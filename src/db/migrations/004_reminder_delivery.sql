ALTER TABLE reminder_logs ADD COLUMN delivery_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reminder_logs ADD COLUMN last_attempt_at TEXT;
ALTER TABLE reminder_logs ADD COLUMN last_error TEXT;

CREATE INDEX IF NOT EXISTS idx_reminder_delivery_retry
  ON reminder_logs(logical_date, status, delivery_attempts, last_attempt_at);
