const { withDb } = require('../db/db');
function planReminder({ eventType, state, date }) {
  if (['training_card', 'pre_workout'].includes(eventType) && state.plan_status === 'completed') return { send: false, reason: 'workout_completed' };
  const rescheduled = withDb(db => db.prepare("SELECT id FROM plan_adjustments WHERE logical_date = ? AND confirmation_status = 'confirmed' AND adjustment_type = 'reschedule'").get(date));
  if (['training_card', 'pre_workout'].includes(eventType) && rescheduled) return { send: false, reason: 'rescheduled' };
  const recent = withDb(db => db.prepare("SELECT id FROM action_events WHERE direction = 'in' AND created_at >= datetime('now','localtime','-30 minutes') LIMIT 1").get());
  if (recent && eventType !== 'evening_summary') return { send: false, reason: 'recent_conversation' };
  if (state.safety?.pain && ['training_card', 'pre_workout'].includes(eventType)) return { send: true, scene: 'recovery_reminder', reason: 'pain', decision: { move: 'recommend_recovery' } };
  const commitment = state.commitments.find(item => item.commitment_type === 'workout');
  if (commitment && ['training_card', 'pre_workout'].includes(eventType)) return { send: true, scene: 'commitment_followup', reason: 'commitment', decision: { move: 'acknowledge_and_continue' } };
  return { send: true, scene: eventType, reason: 'scheduled', decision: null };
}
module.exports = { planReminder };
