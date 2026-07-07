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
  db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  db.close();
  return dbPath();
}

function withDb(fn) {
  const db = openDb();
  try { return fn(db); }
  finally { db.close(); }
}

function tableCounts() {
  return withDb(db => {
    const tables = ['weight_logs', 'meals', 'meal_items', 'workouts', 'exercise_sets', 'reminder_logs', 'chat_events'];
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

module.exports = { dbPath, openDb, initDb, withDb, tableCounts, backupDb, resetDb };

