const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'p0-coaching-test.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'off';
process.env.PERSONA_FIT_ACTIVE_SKILL = 'catgirl-fitness';
const { setupConfig, loadConfig } = require('../src/utils/config'); const { resetDb, withDb } = require('../src/db/db'); const { logicalDate, addDays } = require('../src/utils/date'); const { handleText } = require('../src/core/orchestrator'); const { buildCoachingState } = require('../src/state/coaching-state-service'); const { evaluateSafety } = require('../src/coaching/safety-policy'); const { planReminder } = require('../src/reminders/reminder-planner'); const workouts = require('../src/services/workout-service');

(async () => {
  setupConfig(); resetDb({ confirmed: true }); const config = loadConfig();
  let result = await handleText({ text: '卧推怎么发力' }); assert(result.understanding.operation === 'query' && !result.action.executed, 'Exercise question must not create workout data.');
  await handleText({ text: '午饭：鸡腿饭' }); assert(count('meals') === 1, 'Meal should be logged once.');
  const chickenCalories = withDb(db => db.prepare('SELECT estimated_calories FROM meals ORDER BY id DESC LIMIT 1').get().estimated_calories);
  result = await handleText({ text: '刚才不是鸡腿饭，是牛肉饭' }); assert(result.action.result.corrected && count('meals') === 1, 'Correction must update rather than add a meal.');
  assert(withDb(db => db.prepare('SELECT name FROM meal_items ORDER BY id DESC LIMIT 1').get().name).includes('牛肉饭'), 'Corrected meal item should be persisted.');
  assert(withDb(db => db.prepare('SELECT estimated_calories FROM meals ORDER BY id DESC LIMIT 1').get().estimated_calories) !== chickenCalories, 'Meal correction must recalculate nutrition totals, not only rename an item.');
  await handleText({ text: '撤销刚才的午饭' }); assert(count('meals') === 0, 'Undo must remove the latest meal.');
  result = await handleText({ text: '今天加班，只有20分钟' }); assert(result.decision.move === 'offer_short_workout' && result.reply.includes('短版'), 'Short time should offer a short workout.');
  prepareRescheduleFixture(logicalDate(), config);
  result = await handleText({ text: '今天改期到明天' }); assert(result.decision.move === 'offer_reschedule' && result.action.result.staged, 'Reschedule request must safely stage the requested target before confirmation.');
  await handleText({ text: '确认改期' }); assert(count('plan_adjustments') >= 1, 'Confirmed reschedule must be audited.');
  let state = buildCoachingState({ date: result.state.date, config }); state.safety = evaluateSafety(state); assert(planReminder({ eventType: 'training_card', state, date: state.date }).send === false, 'Confirmed reschedule must suppress original training reminder.');
  result = await handleText({ text: '膝盖疼' }); assert(result.decision.move === 'recommend_recovery' && !result.reply.includes('加重量'), 'Pain must trigger recovery, never progression.');
  withDb(db => db.prepare('DELETE FROM daily_checkins').run());
  await handleText({ text: '我今晚去健身房训练' }); assert(count('commitments') === 1, 'Explicit commitment must be saved.');
  result = await handleText({ text: '吃了点东西' }); assert(!result.action.executed && result.decision.move === 'ask_for_missing_context', 'Low confidence meal must not write.');
  await handleText({ text: '练完了 RPE 7' }); state = buildCoachingState({ date: result.state.date, config }); state.safety = evaluateSafety(state); assert(planReminder({ eventType: 'training_card', state, date: state.date }).reason === 'workout_completed', 'Completed workout must suppress training reminder.');
  assert(count('coach_decisions') >= 9 && count('action_events') >= 15 && count('chat_events') >= 18, 'Every interaction must leave auditable inbound, decision, action, and outbound events.');
  console.log('P0 coaching end-to-end test passed.');
})().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
function count(table) { return withDb(db => db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count); }
function assert(value, message) { if (!value) throw new Error(message); }

function prepareRescheduleFixture(today, config) {
  const tomorrow = addDays(today, 1);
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
    const movedTo = nextUnplannedDate(tomorrow, config);
    withDb(db => db.prepare(`INSERT INTO plan_adjustments(
      logical_date, from_date, to_date, workout_type, adjustment_type,
      reason, original_plan_json, new_plan_json, confirmation_status, confirmed_at
    ) VALUES (?, ?, ?, ?, 'reschedule', 'test fixture', '{}', '{}', 'confirmed', datetime('now','localtime'))`).run(
      tomorrow, tomorrow, movedTo, target.type
    ));
  }
}

function nextUnplannedDate(start, config) {
  for (let offset = 1; offset <= 7; offset += 1) {
    const candidate = addDays(start, offset);
    if (!workouts.todayWorkout(config, candidate).type) return candidate;
  }
  throw new Error('Test fixture could not find an unplanned reschedule destination.');
}
