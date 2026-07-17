const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'p05-trust-closure.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'off';
const { setupConfig, loadConfig } = require('../src/utils/config');
const { resetDb, withDb } = require('../src/db/db');
const { logicalDate, addDays } = require('../src/utils/date');
const { parseRuleMessage } = require('../src/understanding/rule-parser');
const { handleText, handleImage } = require('../src/core/orchestrator');
const app = require('../src/core/app');
const { dueFollowups } = require('../src/memory/commitment-service');
const { buildCoachingState } = require('../src/state/coaching-state-service');
const { evaluateSafety } = require('../src/coaching/safety-policy');
const { planReminder } = require('../src/reminders/reminder-planner');
const workouts = require('../src/services/workout-service');

(async () => {
  setupConfig(); resetDb({ confirmed: true }); const config = loadConfig(); const today = logicalDate(); const tomorrow = addDays(today, 1);
  let parsed = parseRuleMessage('膝盖疼还能练吗？'); assert(parsed.operation === 'query' && parsed.state_signals.pain === 6, 'Question wording must retain pain signals.');
  let result = await handleText({ text: '膝盖疼还能练吗？' }); assert(result.action.type === 'upsert_checkin' && result.decision.move === 'recommend_recovery', 'Pain question must persist a readiness observation and enter recovery decision.');
  result = await handleText({ text: '今天练什么？' }); assert(result.decision.move === 'recommend_recovery', 'A later plan question must retain the reported pain state.');

  resetDb({ confirmed: true });
  result = await handleText({ text: '明天七点去练。' }); const commitment = withDb(db => db.prepare('SELECT * FROM commitments').get());
  assert(result.action.executed && commitment.target_date === tomorrow && /19:00:00$/.test(commitment.due_at), 'Timed future commitment must persist target date and due time.');
  assert(dueFollowups({ now: `${today} 23:59:59` }).length === 0, 'Future commitment must not follow up early.');
  withDb(db => {
    db.prepare("UPDATE commitments SET due_at = datetime('now','localtime','-1 minute'), next_followup_at = datetime('now','localtime','-1 minute')").run();
    db.prepare('DELETE FROM action_events').run();
  });
  const due = await app.handleDueFollowups(); assert(due.length === 1 && due[0].status === 'sent', 'Due commitment must generate one follow-up.');

  resetDb({ confirmed: true });
  await handleText({ text: '今晚七点去练。' }); await handleText({ text: '练完了 RPE 7' });
  assert(withDb(db => db.prepare("SELECT status FROM commitments WHERE commitment_type = 'workout'").get().status) === 'completed' && dueFollowups({ now: '2099-01-01 00:00:00' }).length === 0, 'Completed commitment must close without a later follow-up.');

  resetDb({ confirmed: true });
  await handleText({ text: '今天不练了。' }); let state = buildCoachingState({ date: tomorrow, config }); state.safety = evaluateSafety(state);
  assert(planReminder({ eventType: 'training_card', state, date: tomorrow }).reason !== 'user_declined', 'A refusal today must not suppress a future training day.');

  resetDb({ confirmed: true });
  prepareRescheduleFixture(today, tomorrow, config);
  const sourceWorkout = workouts.todayWorkout(config, today).type;
  assert(sourceWorkout, 'Reschedule test requires a scheduled workout on the current logical day.');
  result = await handleText({ text: '今天改期到明天。' }); assert(result.action.result.staged, 'Reschedule request must stage a target date.');
  result = await handleText({ text: '确认改期' }); assert(result.action.result.confirmed, 'Reschedule confirmation must complete the staged adjustment.');
  assert(!workouts.todayWorkout(config, today).type && workouts.todayWorkout(config, tomorrow).type === sourceWorkout, 'Reschedule must remove the source plan and create the target-day plan.');

  resetDb({ confirmed: true });
  await handleText({ text: '精力 2 分。' }); result = await handleText({ text: '今天练什么？' }); assert(result.decision.move === 'recommend_recovery' && !result.reply.includes('今天按完整计划来'), 'Low energy must override a later plan request.');

  resetDb({ confirmed: true });
  withDb(db => { const add = db.prepare('INSERT INTO workouts(date, rpe) VALUES (?, 9)'); add.run(addDays(today, -1)); add.run(addDays(today, -2)); }); state = buildCoachingState({ date: today, config }); state.safety = evaluateSafety(state);
  assert(planReminder({ eventType: 'training_card', state, date: today }).scene === 'recovery_reminder', 'High RPE must turn a training reminder into recovery guidance.');

  resetDb({ confirmed: true });
  result = await handleImage({ text: '午饭', imagePath: '/tmp/uncertain.jpg', analysis: { source: 'vision', confidence: 'medium', items: [{ name: 'uncertain meal', estimated_calories: 500, estimated_protein_g: 20 }] } });
  assert(!result.action.executed && count('meals') === 0 && result.understanding.requires_confirmation, 'Medium-confidence image analysis must not write a meal.');
  await handleText({ text: '确认' }); assert(count('meals') === 1, 'Confirmed pending image meal must continue across turns.');

  resetDb({ confirmed: true });
  await handleText({ text: '午饭：鸡腿饭' }); const before = withDb(db => db.prepare('SELECT estimated_calories FROM meals').get().estimated_calories); await handleText({ text: '刚才不是鸡腿饭，是牛肉饭' });
  const corrected = withDb(db => ({ meal: db.prepare('SELECT estimated_calories FROM meals').get(), items: db.prepare('SELECT SUM(estimated_calories) AS calories FROM meal_items').get() }));
  assert(corrected.meal.estimated_calories !== before && corrected.meal.estimated_calories === corrected.items.calories, 'Meal correction must recalculate item and meal nutrition together.');

  resetDb({ confirmed: true });
  await handleText({ text: '吃了点东西' }); assert(count('meals') === 0, 'Vague food message must remain pending.'); await handleText({ text: '牛肉饭' }); assert(count('meals') === 1, 'A follow-up food name must complete the pending meal context.');
  console.log('P0.5 trust-closure test passed.');
})().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
function count(table) { return withDb(db => db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count); }
function assert(value, message) { if (!value) throw new Error(message); }

// Keep the reschedule path independent from the weekday on which the suite runs.
function prepareRescheduleFixture(today, tomorrow, config) {
  if (!workouts.todayWorkout(config, today).type) {
    withDb(db => db.prepare(`INSERT INTO plan_adjustments(
      logical_date, from_date, to_date, workout_type, adjustment_type,
      reason, original_plan_json, new_plan_json, confirmation_status, confirmed_at
    ) VALUES (?, ?, ?, 'Upper A', 'reschedule', 'test fixture', '{}', '{}', 'confirmed', datetime('now','localtime'))`).run(
      addDays(today, -1), addDays(today, -1), today
    ));
  }
  const target = workouts.todayWorkout(config, tomorrow);
  if (target.type) {
    withDb(db => db.prepare(`INSERT INTO plan_adjustments(
      logical_date, from_date, to_date, workout_type, adjustment_type,
      reason, original_plan_json, new_plan_json, confirmation_status, confirmed_at
    ) VALUES (?, ?, ?, ?, 'reschedule', 'test fixture', '{}', '{}', 'confirmed', datetime('now','localtime'))`).run(
      tomorrow, tomorrow, addDays(tomorrow, 2), target.type
    ));
  }
}
