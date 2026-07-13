const { withDb } = require('../db/db');
function trends() { return withDb(db => { const rows = db.prepare('SELECT date, weight_kg FROM weight_logs ORDER BY date DESC, id DESC LIMIT 14').all().reverse(); return { weight_14d_change: rows.length > 1 ? Number((rows.at(-1).weight_kg - rows[0].weight_kg).toFixed(1)) : null, samples: rows.length }; }); }
module.exports = { trends };
