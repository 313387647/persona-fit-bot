CREATE TABLE IF NOT EXISTS daily_checkins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  logical_date TEXT NOT NULL UNIQUE,
  sleep_hours REAL,
  energy INTEGER,
  soreness INTEGER,
  pain INTEGER,
  pain_note TEXT,
  available_minutes INTEGER,
  work_stress INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS plan_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  effective_date TEXT NOT NULL,
  source TEXT NOT NULL,
  plan_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS plan_adjustments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  logical_date TEXT NOT NULL,
  adjustment_type TEXT NOT NULL,
  reason TEXT NOT NULL,
  original_plan_json TEXT NOT NULL,
  new_plan_json TEXT NOT NULL,
  confirmation_status TEXT NOT NULL DEFAULT 'pending',
  confirmed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS commitments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  commitment_type TEXT NOT NULL,
  target_date TEXT NOT NULL,
  due_at TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active',
  follow_up_count INTEGER NOT NULL DEFAULT 0,
  next_followup_at TEXT,
  refusal_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS conversation_memory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  memory_key TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  content_json TEXT NOT NULL,
  relevance_date TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS action_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  correlation_id TEXT,
  direction TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'recorded',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS coach_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  correlation_id TEXT,
  logical_date TEXT NOT NULL,
  state_snapshot_json TEXT NOT NULL,
  decision_json TEXT NOT NULL,
  safety_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS followup_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  commitment_id INTEGER,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  FOREIGN KEY(commitment_id) REFERENCES commitments(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_checkins_date ON daily_checkins(logical_date);
CREATE INDEX IF NOT EXISTS idx_adjustments_date ON plan_adjustments(logical_date, confirmation_status);
CREATE INDEX IF NOT EXISTS idx_commitments_due ON commitments(status, target_date, next_followup_at);
CREATE INDEX IF NOT EXISTS idx_action_events_correlation ON action_events(correlation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_decisions_correlation ON coach_decisions(correlation_id, created_at);
