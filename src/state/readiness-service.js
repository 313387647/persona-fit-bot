const { withDb } = require('../db/db');
function readiness(date) { return withDb(db => ({ checkin: db.prepare('SELECT * FROM daily_checkins WHERE logical_date = ?').get(date) || null, recent_rpe: db.prepare("SELECT rpe FROM workouts WHERE rpe IS NOT NULL ORDER BY date DESC, id DESC LIMIT 3").all().map(x => x.rpe) })); }
module.exports = { readiness };
