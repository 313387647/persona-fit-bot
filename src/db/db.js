const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { rootPath, ensureDir } = require('../utils/paths');
const { readConfig } = require('../utils/config');

function dbPath() {
  if (process.env.PERSONA_FIT_DB_PATH) return path.resolve(rootPath(), process.env.PERSONA_FIT_DB_PATH);
  const appConfig = readConfig('app', { optional: true });
  return rootPath(appConfig?.database_path || 'data/persona-fit-bot.db');
}

function openDb({ mustExist = true } = {}) {
  const file = dbPath();
  if (mustExist && !fs.existsSync(file)) throw new Error('Database not initialized. Run npm run init-db.');
  ensureDir(path.dirname(file));
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  return db;
}

function initDb() {
  const db = openDb({ mustExist: false });
  try {
    db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    runMigrations(db);
  } finally { db.close(); }
  return dbPath();
}

function runMigrations(db) {
  const migrationDir = path.join(__dirname, 'migrations');
  if (!fs.existsSync(migrationDir)) return;
  const current = Number(db.prepare("SELECT value FROM app_meta WHERE key = 'schema_version'").get()?.value || 1);
  const files = fs.readdirSync(migrationDir).filter(file => /^(\d+)_.*\.sql$/.test(file)).sort();
  for (const file of files) {
    const version = Number(file.match(/^(\d+)_/)[1]);
    if (version <= current) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(fs.readFileSync(path.join(migrationDir, file), 'utf8'));
      db.prepare("INSERT INTO app_meta(key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(version));
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${error.message}`);
    }
  }
}

function withDb(fn) {
  const db = openDb();
  try { return fn(db); }
  finally { db.close(); }
}

function tableCounts() {
  return withDb(db => {
    const tables = ['weight_logs', 'meals', 'meal_items', 'workouts', 'exercise_sets', 'reminder_logs', 'chat_events', 'daily_checkins', 'plan_versions', 'plan_adjustments', 'commitments', 'conversation_memory', 'coach_decisions', 'action_events', 'followup_events'];
    return Object.fromEntries(tables.map(table => [table, db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count]));
  });
}

function backupDb() {
  const source = dbPath();
  if (!fs.existsSync(source)) throw new Error('Database not initialized. Run npm run init-db.');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
  const target = rootPath('backups', `persona-fit-bot-${stamp}.db`);
  ensureDir(path.dirname(target));
  fs.copyFileSync(source, target);
  return target;
}

function resetDb({ confirmed = false } = {}) {
  if (!confirmed) throw new Error('Refusing to reset database without --yes.');
  const file = dbPath();
  for (const suffix of ['', '-shm', '-wal', '-journal']) {
    const target = `${file}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
  return initDb();
}

module.exports = { dbPath, openDb, initDb, runMigrations, withDb, tableCounts, backupDb, resetDb };
