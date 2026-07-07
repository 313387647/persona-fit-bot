const fs = require('fs');
const path = require('path');
const { rootPath, ensureDir } = require('../utils/paths');
const { withDb } = require('../db/db');

const TABLES = ['weight_logs', 'meals', 'meal_items', 'workouts', 'exercise_sets', 'reminder_logs', 'chat_events'];
const DELETE_ORDER = ['chat_events', 'reminder_logs', 'exercise_sets', 'workouts', 'meal_items', 'meals', 'weight_logs'];
const INSERT_ORDER = ['weight_logs', 'meals', 'meal_items', 'workouts', 'exercise_sets', 'reminder_logs', 'chat_events'];

function exportData() {
  const payload = withDb(db => {
    const data = {};
    for (const table of TABLES) data[table] = db.prepare(`SELECT * FROM ${table} ORDER BY id`).all();
    return {
      exported_at: new Date().toISOString(),
      schema: 1,
      tables: data
    };
  });
  const stamp = payload.exported_at.replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
  const file = rootPath('exports', `persona-fit-bot-${stamp}.json`);
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return { file, counts: countPayload(payload) };
}

function readExport(file) {
  const resolved = path.resolve(rootPath(), file);
  if (!fs.existsSync(resolved)) throw new Error(`Export file not found: ${file}`);
  const payload = JSON.parse(fs.readFileSync(resolved, 'utf8'));
  validatePayload(payload);
  return { file: resolved, payload };
}

function previewImport(file) {
  const { file: resolved, payload } = readExport(file);
  return { file: resolved, schema: payload.schema, exported_at: payload.exported_at, counts: countPayload(payload) };
}

function importData(file, { confirmed = false } = {}) {
  if (!confirmed) return { preview: true, ...previewImport(file) };
  const { file: resolved, payload } = readExport(file);
  withDb(db => {
    const tx = db.transaction(() => {
      db.pragma('foreign_keys = OFF');
      for (const table of DELETE_ORDER) db.prepare(`DELETE FROM ${table}`).run();
      for (const table of INSERT_ORDER) insertRows(db, table, payload.tables[table] || []);
      db.pragma('foreign_keys = ON');
      db.prepare('INSERT OR REPLACE INTO app_meta(key, value) VALUES (?, ?)').run('last_import_at', new Date().toISOString());
      db.prepare('INSERT OR REPLACE INTO app_meta(key, value) VALUES (?, ?)').run('last_import_file', resolved);
    });
    tx();
  });
  return { imported: true, file: resolved, counts: countPayload(payload) };
}

function insertRows(db, table, rows) {
  if (!rows.length) return;
  const columns = Object.keys(rows[0]);
  const placeholders = columns.map(() => '?').join(', ');
  const sql = `INSERT INTO ${table}(${columns.join(', ')}) VALUES (${placeholders})`;
  const stmt = db.prepare(sql);
  for (const row of rows) stmt.run(columns.map(column => row[column]));
}

function validatePayload(payload) {
  if (!payload || payload.schema !== 1 || !payload.tables) throw new Error('Invalid export payload.');
  for (const table of TABLES) {
    if (!Array.isArray(payload.tables[table])) throw new Error(`Invalid export payload: missing table ${table}`);
  }
}

function countPayload(payload) {
  return Object.fromEntries(TABLES.map(table => [table, (payload.tables[table] || []).length]));
}

module.exports = { exportData, importData, previewImport, TABLES };

