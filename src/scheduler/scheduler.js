const cron = require('node-cron');
const { loadConfig } = require('../utils/config');
const { logicalDate, weekdayName } = require('../utils/date');
const app = require('../core/app');
const logger = require('../utils/logger');

function cronExpression(time) {
  const [hour, minute] = time.split(':');
  return `${minute} ${hour} * * *`;
}

const WEEKDAYS = { Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6 };

function reminderCron(reminder) {
  const base = cronExpression(reminder.time);
  if (!reminder.day) return base;
  return `${base.slice(0, base.lastIndexOf('*'))}${WEEKDAYS[reminder.day] ?? '*'}`;
}

function listSchedules(config = loadConfig()) {
  return (config.schedule.reminders || []).map(reminder => ({
    event_type: reminder.event_type,
    time: reminder.time,
    enabled: reminder.enabled !== false,
    training_day_only: Boolean(reminder.training_day_only),
    day: reminder.day || null,
    cron: reminderCron(reminder)
  }));
}

function shouldRunReminder(reminder, config, date) {
  if (reminder.enabled === false) return false;
  if (!reminder.training_day_only) return true;
  const trainingDays = config['fitness.goal'].training.days || [];
  return trainingDays.includes(weekdayName(date));
}

function startScheduler() {
  const config = loadConfig();
  const jobs = [];
  for (const reminder of config.schedule.reminders || []) {
    if (reminder.enabled === false) continue;
    const job = cron.schedule(reminderCron(reminder), async () => {
      const date = logicalDate(new Date(), config);
      if (!shouldRunReminder(reminder, config, date)) {
        logger.reminder('skipped reminder by schedule condition', { event_type: reminder.event_type, date });
        return;
      }
      await app.handleReminder(reminder.event_type, false);
    }, { timezone: config.app.timezone || 'Asia/Shanghai' });
    jobs.push({ reminder, job });
  }
  const followupJob = cron.schedule('*/5 * * * *', async () => {
    try {
      await app.retryFailedReminders();
      await app.handleDueFollowups();
    } catch (error) { logger.error('proactive delivery check failed', { error: error.message }); }
  }, { timezone: config.app.timezone || 'Asia/Shanghai' });
  jobs.push({ reminder: { event_type: 'proactive_delivery_check', interval: '5m' }, job: followupJob });
  console.log(`Scheduler started with ${jobs.length} job(s). Press Ctrl+C to stop.`);
  return jobs;
}

module.exports = { startScheduler, listSchedules, shouldRunReminder, cronExpression, reminderCron };
