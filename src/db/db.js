const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { rootPath, ensureDir } = require('../utils/paths');
const { readConfig } = require('../utils/config');

function dbPath() {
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

module.exports = { dbPath, openDb, initDb, withDb, tableCounts };

