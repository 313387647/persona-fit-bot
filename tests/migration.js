const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const root = path.resolve(__dirname, '..');
const file = path.join(root, 'tmp', 'migration-test.db');
fs.rmSync(file, { force: true });
fs.mkdirSync(path.dirname(file), { recursive: true });

// Create a version-1 style database with existing user records.
const legacy = new Database(file);
legacy.exec(fs.readFileSync(path.join(root, 'src/db/schema.sql'), 'utf8').replace("INSERT OR IGNORE INTO app_meta(key, value) VALUES ('schema_version', '1');", "INSERT OR REPLACE INTO app_meta(key, value) VALUES ('schema_version', '1');"));
legacy.prepare('INSERT INTO weight_logs(date, weight_kg, note) VALUES (?, ?, ?)').run('2026-07-01', 88.8, 'legacy');
legacy.prepare('INSERT INTO chat_events(direction, event_type, text) VALUES (?, ?, ?)').run('in', 'message', 'legacy message');
legacy.close();

process.env.PERSONA_FIT_DB_PATH = file;
const { initDb, withDb } = require('../src/db/db');
initDb();

withDb(db => {
  const version = db.prepare("SELECT value FROM app_meta WHERE key = 'schema_version'").get().value;
  const weight = db.prepare('SELECT weight_kg, note FROM weight_logs').get();
  const chat = db.prepare('SELECT text FROM chat_events').get();
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('daily_checkins', 'plan_adjustments', 'commitments', 'coach_decisions', 'action_events', 'followup_events')").all();
  const commitmentColumns = db.prepare('PRAGMA table_info(commitments)').all().map(column => column.name);
  const adjustmentColumns = db.prepare('PRAGMA table_info(plan_adjustments)').all().map(column => column.name);
  const reminderColumns = db.prepare('PRAGMA table_info(reminder_logs)').all().map(column => column.name);
  assert(version === '4', 'Migration should advance schema version to 4.');
  assert(weight.weight_kg === 88.8 && weight.note === 'legacy', 'Migration must preserve legacy weight data.');
  assert(chat.text === 'legacy message', 'Migration must preserve legacy chat data.');
  assert(tables.length === 6, 'Coaching core tables should exist after migration.');
  assert(commitmentColumns.includes('due_at') && commitmentColumns.includes('expires_at'), 'Commitment timing and expiry fields should be added safely.');
  assert(adjustmentColumns.includes('from_date') && adjustmentColumns.includes('to_date'), 'Reschedule source and target dates should be added safely.');
  assert(reminderColumns.includes('delivery_attempts') && reminderColumns.includes('last_error'), 'Reminder delivery history fields should be added safely.');
});

console.log('Migration safety test passed.');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
