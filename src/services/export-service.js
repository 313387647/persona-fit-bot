const fs = require('fs');
const path = require('path');
const { rootPath, ensureDir } = require('../utils/paths');
const { withDb } = require('../db/db');

const TABLES = ['weight_logs', 'meals', 'meal_items', 'workouts', 'exercise_sets', 'reminder_logs', 'chat_events'];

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
  return { file, counts: Object.fromEntries(TABLES.map(table => [table, payload.tables[table].length])) };
}

module.exports = { exportData, TABLES };

