const { withDb } = require('../db/db');
function logWeight({ date, weightKg, note }) { return withDb(db => { const prev = db.prepare('SELECT weight_kg FROM weight_logs ORDER BY date DESC, id DESC LIMIT 1').get(); db.prepare('INSERT INTO weight_logs(date, weight_kg, note) VALUES (?, ?, ?)').run(date, weightKg, note || null); const rows = db.prepare('SELECT weight_kg FROM weight_logs ORDER BY date DESC, id DESC LIMIT 7').all(); const avg7 = rows.reduce((s, r) => s + r.weight_kg, 0) / rows.length; return { weightKg, previousWeight: prev?.weight_kg ?? null, delta: prev ? +(weightKg - prev.weight_kg).toFixed(1) : null, avg7 }; }); }
module.exports = { logWeight };

