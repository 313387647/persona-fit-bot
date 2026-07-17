const { withDb } = require('../db/db');
const reminders = require('../services/reminder-service');
const { evaluateProactiveMessage } = require('./proactive-message-policy');
const { formatDateTime } = require('../utils/date');
function planReminder({ eventType, state, date, config = {} }) {
  // Let the reminder service preserve its established duplicate response before
  // evaluating a budget that only applies to new proactive messages.
  if (reminders.alreadySent(eventType, date)) return { send: true, reason: 'duplicate', decision: null };
  if (['training_card', 'pre_workout'].includes(eventType) && state.plan_status === 'completed') return { send: false, reason: 'workout_completed' };
  const rescheduled = withDb(db => db.prepare("SELECT id FROM plan_adjustments WHERE from_date = ? AND confirmation_status = 'confirmed' AND adjustment_type = 'reschedule'").get(date));
  if (['training_card', 'pre_workout'].includes(eventType) && rescheduled) return { send: false, reason: 'rescheduled' };
  const now = formatDateTime(new Date(), config);
  const declined = withDb(db => db.prepare("SELECT id FROM commitments WHERE commitment_type = 'workout' AND target_date = ? AND status = 'closed' AND refusal_reason = 'user_declined' AND (expires_at IS NULL OR expires_at > ?) ORDER BY id DESC LIMIT 1").get(date, now));
  if (declined && ['training_card', 'pre_workout'].includes(eventType)) return { send: false, reason: 'user_declined' };
  const proactive = evaluateProactiveMessage({ date, state, config, eventType, ignoreRecentConversation: eventType === 'evening_summary' });
  if (!proactive.allow) return { send: false, reason: proactive.reason };
  const readiness = state.readiness || {};
  if ((state.safety?.pain || state.safety?.high_rpe || Number(readiness.soreness || 0) >= 6 || Number(readiness.sleep_hours || 24) < 6 || Number(readiness.energy || 5) <= 2) && ['training_card', 'pre_workout'].includes(eventType)) return { send: true, scene: 'recovery_reminder', reason: 'readiness_risk', decision: { move: 'recommend_recovery', reason: '今天恢复能力不适合完整训练，先恢复或做轻量活动。', options: [], must_include: [], must_avoid: ['加重量'], follow_up: null } };
  const commitment = state.commitments.find(item => item.commitment_type === 'workout');
  if (commitment && ['training_card', 'pre_workout'].includes(eventType)) return { send: true, scene: 'commitment_followup', reason: 'commitment', decision: { move: 'acknowledge_and_continue' } };
  return { send: true, scene: eventType, reason: 'scheduled', decision: null };
}
module.exports = { planReminder };
