const { withDb } = require('../db/db');
const reminders = require('../services/reminder-service');
function planReminder({ eventType, state, date }) {
  // Let the reminder service preserve its established duplicate response before
  // evaluating a budget that only applies to new proactive messages.
  if (reminders.alreadySent(eventType, date)) return { send: true, reason: 'duplicate', decision: null };
  if (['training_card', 'pre_workout'].includes(eventType) && state.plan_status === 'completed') return { send: false, reason: 'workout_completed' };
  const rescheduled = withDb(db => db.prepare("SELECT id FROM plan_adjustments WHERE from_date = ? AND confirmation_status = 'confirmed' AND adjustment_type = 'reschedule'").get(date));
  if (['training_card', 'pre_workout'].includes(eventType) && rescheduled) return { send: false, reason: 'rescheduled' };
  const declined = withDb(db => db.prepare("SELECT id FROM commitments WHERE commitment_type = 'workout' AND target_date = ? AND status = 'closed' AND refusal_reason = 'user_declined' AND (expires_at IS NULL OR expires_at > datetime('now','localtime')) ORDER BY id DESC LIMIT 1").get(date));
  if (declined && ['training_card', 'pre_workout'].includes(eventType)) return { send: false, reason: 'user_declined' };
  const recent = withDb(db => db.prepare("SELECT id FROM action_events WHERE direction = 'in' AND created_at >= datetime('now','localtime','-30 minutes') LIMIT 1").get());
  if (recent && eventType !== 'evening_summary') return { send: false, reason: 'recent_conversation' };
  const rememberedLimit = state.relevant_memory?.find(item => item.category === 'follow_up_preference')?.content?.daily_nudge_limit;
  const maxNudges = Math.min(Number(state.user_preference?.daily_nudge_limit || 4), Number(rememberedLimit || Infinity));
  if (!reminders.canSendProactiveNudge(date, maxNudges)) return { send: false, reason: 'daily_nudge_limit' };
  const readiness = state.readiness || {};
  if ((state.safety?.pain || state.safety?.high_rpe || Number(readiness.soreness || 0) >= 6 || Number(readiness.sleep_hours || 24) < 6 || Number(readiness.energy || 5) <= 2) && ['training_card', 'pre_workout'].includes(eventType)) return { send: true, scene: 'recovery_reminder', reason: 'readiness_risk', decision: { move: 'recommend_recovery', reason: '今天恢复能力不适合完整训练，先恢复或做轻量活动。', options: [], must_include: [], must_avoid: ['加重量'], follow_up: null } };
  const commitment = state.commitments.find(item => item.commitment_type === 'workout');
  if (commitment && ['training_card', 'pre_workout'].includes(eventType)) return { send: true, scene: 'commitment_followup', reason: 'commitment', decision: { move: 'acknowledge_and_continue' } };
  return { send: true, scene: eventType, reason: 'scheduled', decision: null };
}
module.exports = { planReminder };
