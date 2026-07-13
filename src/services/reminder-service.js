const { withDb } = require('../db/db');
const { workoutCard } = require('./workout-service');
const { dailySummary, weeklySummary, weekStartFor } = require('./summary-service');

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

function proactiveNudgeCount(date) {
  return withDb(db => {
    const reminders = db.prepare("SELECT COUNT(*) AS count FROM reminder_logs WHERE logical_date = ? AND status = 'sent'").get(date).count;
    // followup_events stores local timestamps; shift them by the same 06:00
    // rollover used by logicalDate() before assigning a daily nudge budget.
    const followups = db.prepare("SELECT COUNT(*) AS count FROM followup_events WHERE date(created_at, '-6 hours') = ? AND event_type = 'commitment_followup' AND status = 'sent'").get(date).count;
    return reminders + followups;
  });
}

function canSendProactiveNudge(date, limit) {
  return proactiveNudgeCount(date) < Number(limit);
}

function prepareReminder({ eventType, date, config, context, force = false }) {
  if (!force && alreadySent(eventType, date)) return { skipped: true, scene: 'reminder_duplicate', facts: { eventType, context } };
  if (['pre_workout', 'training_card'].includes(eventType) && !context.isTrainingDay && !force) {
    return { skipped: true, scene: 'rest_day', facts: { eventType, context } };
  }
  if (eventType === 'training_card') return { skipped: false, scene: 'training_card', facts: { workoutCard: workoutCard(config, date, true), context } };
  if (eventType === 'evening_summary') return { skipped: false, scene: 'evening_summary', facts: { summary: dailySummary(date, config), context } };
  if (eventType === 'weekly_summary') return { skipped: false, scene: 'weekly_summary', facts: { summary: weeklySummary(weekStartFor(date), config), context } };
  return { skipped: false, scene: eventType, facts: { context } };
}

function finalizeReminder({ eventType, date, message, skipped }) {
  if (!skipped) mark(eventType, date, message);
  return { skipped, message };
}

module.exports = { prepareReminder, finalizeReminder, alreadySent, mark, proactiveNudgeCount, canSendProactiveNudge };
