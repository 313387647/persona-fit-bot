const cron = require('node-cron');
const { loadConfig } = require('../utils/config');
const { logicalDate, weekdayName } = require('../utils/date');
const app = require('../core/app');
function startScheduler() { const config = loadConfig(); for (const r of config.schedule.reminders || []) { if (!r.enabled) continue; const [hour, minute] = r.time.split(':'); cron.schedule(`${minute} ${hour} * * *`, async () => { const date = logicalDate(); const trainingDays = config['fitness.goal'].training.days || []; if (r.training_day_only && !trainingDays.includes(weekdayName(date))) return; await app.handleReminder(r.event_type, false); }, { timezone: config.app.timezone || 'Asia/Shanghai' }); } console.log('Scheduler started. Press Ctrl+C to stop.'); }
module.exports = { startScheduler };

