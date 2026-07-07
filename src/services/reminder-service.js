const { withDb } = require('../db/db');
const { workoutCard } = require('./workout-service');
const { getDailyNutrition } = require('./meal-service');

function alreadySent(eventType, date) {
  return withDb(db => Boolean(db.prepare(`
    SELECT id FROM reminder_logs WHERE event_type = ? AND logical_date = ? AND status = ?
  `).get(eventType, date, 'sent')));
}

function mark(eventType, date, message, status = 'sent') {
  return withDb(db => db.prepare(`
    INSERT INTO reminder_logs(event_type, logical_date, sent_at, status, message)
    VALUES (?, ?, datetime('now','localtime'), ?, ?)
    ON CONFLICT(event_type, logical_date) DO UPDATE SET
      sent_at = excluded.sent_at,
      status = excluded.status,
      message = excluded.message
  `).run(eventType, date, status, message));
}

function messageFor(eventType, date, config) {
  if (eventType === 'morning_checkin') return 'Good morning. Log your weight, drink water, then continue the day.';
  if (eventType === 'lunch') return 'Eating window is open. Record lunch before the details disappear.';
  if (eventType === 'pre_workout') return 'Training day check-in. Eat light if needed; do not negotiate with the couch.';
  if (eventType === 'training_card') return workoutCard(config, date, true);
  if (eventType === 'evening_summary') {
    const nutrition = getDailyNutrition(date);
    return `Evening summary: about ${Math.round(nutrition.calories)} kcal, protein ${Math.round(nutrition.protein)}g. Fill missing weight or workout if needed.`;
  }
  return `Reminder: ${eventType}`;
}

function sendReminder({ eventType, date, config, force = false }) {
  if (!force && alreadySent(eventType, date)) return { skipped: true, message: `Skipped duplicate reminder: ${eventType}` };
  const message = messageFor(eventType, date, config);
  mark(eventType, date, message);
  return { skipped: false, message };
}

module.exports = { sendReminder, alreadySent, mark };
