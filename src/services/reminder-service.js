const { withDb } = require('../db/db');
const { formatDateTime, logicalDateFromDateTime } = require('../utils/date');
const { workoutCard } = require('./workout-service');
const { dailySummary, weeklySummary, weekStartFor } = require('./summary-service');

function alreadySent(eventType, date) {
  return withDb(db => Boolean(db.prepare(`
    SELECT id FROM reminder_logs WHERE event_type = ? AND logical_date = ? AND status = ?
  `).get(eventType, date, 'sent')));
}

function mark(eventType, date, message, status = 'sent', config = {}) {
  const now = formatDateTime(new Date(), config);
  return withDb(db => db.prepare(`
    INSERT INTO reminder_logs(event_type, logical_date, scheduled_at, sent_at, status, message, delivery_attempts, last_attempt_at, last_error)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(event_type, logical_date) DO UPDATE SET
      sent_at = CASE WHEN excluded.status = 'sent' THEN excluded.sent_at ELSE reminder_logs.sent_at END,
      status = excluded.status,
      message = excluded.message,
      delivery_attempts = reminder_logs.delivery_attempts + 1,
      last_attempt_at = excluded.last_attempt_at,
      last_error = excluded.last_error
  `).run(eventType, date, now, status === 'sent' ? now : null, status, message, 1, now, status === 'failed' ? 'delivery failed' : null));
}

function proactiveNudgeCount(date, config = {}) {
  return withDb(db => {
    const reminders = db.prepare("SELECT COUNT(*) AS count FROM reminder_logs WHERE logical_date = ? AND status = 'sent'").get(date).count;
    const followups = db.prepare("SELECT created_at FROM followup_events WHERE event_type = 'commitment_followup' AND status = 'sent'").all()
      .filter(row => logicalDateFromDateTime(row.created_at, config) === date).length;
    return reminders + followups;
  });
}

function canSendProactiveNudge(date, limit, config = {}) {
  return proactiveNudgeCount(date, config) < Number(limit);
}

function prepareReminder({ eventType, date, config, context, force = false }) {
  if (!force && alreadySent(eventType, date)) return { skipped: true, scene: 'reminder_duplicate', facts: { eventType, context } };
  if (['pre_workout', 'training_card'].includes(eventType) && !context.isTrainingDay && !force) {
    return { skipped: true, scene: 'rest_day', facts: { eventType, context } };
  }
  if (eventType === 'training_card') return { skipped: false, scene: 'training_card', facts: { workoutCard: workoutCard(config, date), context } };
  if (eventType === 'evening_summary') return { skipped: false, scene: 'evening_summary', facts: { summary: dailySummary(date, config), context } };
  if (eventType === 'weekly_summary') return { skipped: false, scene: 'weekly_summary', facts: { summary: weeklySummary(weekStartFor(date), config), context } };
  return { skipped: false, scene: eventType, facts: { context } };
}

function finalizeReminder({ eventType, date, message, skipped, config = {} }) {
  if (!skipped) mark(eventType, date, message, 'sent', config);
  return { skipped, message };
}

function recordDelivery(eventType, date, message, delivery = {}, config = {}) {
  const status = delivery.ok ? 'sent' : 'failed';
  const now = formatDateTime(new Date(), config);
  const error = delivery.reason || delivery.fallback_reason || 'unknown delivery failure';
  return withDb(db => db.prepare(`
    INSERT INTO reminder_logs(event_type, logical_date, scheduled_at, sent_at, status, message, delivery_attempts, last_attempt_at, last_error)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT(event_type, logical_date) DO UPDATE SET
      sent_at = CASE WHEN excluded.status = 'sent' THEN excluded.sent_at ELSE reminder_logs.sent_at END,
      status = excluded.status,
      message = excluded.message,
      delivery_attempts = reminder_logs.delivery_attempts + 1,
      last_attempt_at = excluded.last_attempt_at,
      last_error = excluded.last_error
  `).run(eventType, date, now, delivery.ok ? now : null, status, message, now, delivery.ok ? null : error));
}

function failedReminders(date, { maxAttempts = 3 } = {}) {
  return withDb(db => db.prepare(`
    SELECT * FROM reminder_logs
    WHERE logical_date = ? AND status = 'failed' AND COALESCE(delivery_attempts, 0) < ?
    ORDER BY last_attempt_at ASC, id ASC
  `).all(date, Number(maxAttempts)));
}

module.exports = { prepareReminder, finalizeReminder, alreadySent, mark, recordDelivery, failedReminders, proactiveNudgeCount, canSendProactiveNudge };
