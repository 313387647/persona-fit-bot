const { withDb } = require('../db/db');
function undoLatest({ date, target }) {
  const table = target.includes('体重') ? 'weight_logs' : target.includes('训练') ? 'workouts' : 'meals';
  return withDb(db => { const row = db.prepare(`SELECT id FROM ${table} WHERE date = ? ORDER BY id DESC LIMIT 1`).get(date); if (!row) return { undone: false, target }; db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(row.id); return { undone: true, target, id: row.id }; });
}
module.exports = { undoLatest };
