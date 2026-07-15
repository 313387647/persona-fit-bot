const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'p1-workout-recording.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'off';

const { setupConfig, loadConfig } = require('../src/utils/config');
const { resetDb, withDb } = require('../src/db/db');
const { logicalDate, addDays } = require('../src/utils/date');
const { parseMessage } = require('../src/understanding/parse-message');
const { parseSets } = require('../src/services/exercise-report-parser');
const workouts = require('../src/services/workout-service');
const { handleText } = require('../src/core/orchestrator');
const { progressionGuidance } = require('../src/plans/progression-service');
const { buildCoachingState } = require('../src/state/coaching-state-service');

(async () => {
  setupConfig();
  resetDb({ confirmed: true });
  const config = loadConfig();
  const today = logicalDate();
  seedCurrentPlan(today);
  const text = '练完了，卧推22.5 10 9 8，高位下拉52 12 10 9，RPE 8';

  const parsed = await parseMessage({ text, config });
  assert(parsed.intent === 'workout_log' && parsed.write_operation.exercises.length === 2, 'Workout report must produce structured exercises.');
  assert(parsed.write_operation.exercises[0].name === 'Dumbbell bench press' && parsed.write_operation.exercises[0].weight === 22.5, 'Bench press must normalize to the configured exercise name and weight.');
  assert(JSON.stringify(parsed.write_operation.exercises[1].reps) === JSON.stringify([12, 10, 9]), 'Pulldown set reps must retain every reported set.');
  assert(JSON.stringify(parseSets(' 22.5kg 10x3')) === JSON.stringify({ weight: 22.5, reps: [10, 10, 10] }), 'Compact reps-by-sets notation must be normalized.');

  workouts.logWorkout({ date: addDays(today, -1), workoutType: 'Upper A', rpe: 7, exercises: [
    { name: 'Dumbbell bench press', weight: 22.5, reps: [8, 8, 8] },
    { name: 'Lat pulldown', weight: 52, reps: [10, 10, 8] }
  ] });
  const result = await handleText({ text });
  assert(result.action.type === 'log_workout' && result.action.result.setCount === 6, 'Action Executor must persist every parsed set.');
  const sets = withDb(db => db.prepare('SELECT exercise_name, weight, reps, set_index FROM exercise_sets WHERE workout_id = ? ORDER BY id').all(result.action.result.workoutId));
  assert(sets.length === 6 && sets[0].exercise_name === 'Dumbbell bench press' && sets[0].weight === 22.5 && sets[2].reps === 8, 'exercise_sets rows must preserve canonical name, weight, reps, and order.');
  assert(result.action.result.progress.some(item => item.name === 'Dumbbell bench press' && item.status === 'added_reps'), 'Same-weight rep improvement must be detected from prior data.');
  assert(result.reply.includes('动作已存档') && result.reply.includes('同重量完成次数更多'), 'Workout reply must acknowledge recorded actions and verified progress.');
  const state = buildCoachingState({ date: today, config });
  assert(state.training_progress.primary && state.training_progress.primary.exercise_name === 'Dumbbell bench press', 'Coaching State must expose verified exercise progression for the current plan.');

  resetDb({ confirmed: true });
  seedCurrentPlan(today);
  workouts.logWorkout({ date: today, workoutType: 'Upper A', rpe: 7, exercises: [{ name: 'Dumbbell bench press', weight: 22.5, reps: [12, 12, 12] }] });
  let guidance = progressionGuidance({ config, date: today });
  assert(guidance.primary.move === 'increase_small', 'Only a completed top rep range at manageable RPE may suggest a small increase.');
  const nextPlan = await handleText({ text: '今天练什么？' });
  assert(nextPlan.reply.includes('最小档位加重'), 'The full workout card must surface the verified conservative progression suggestion.');
  workouts.logWorkout({ date: today, workoutType: 'Upper A', rpe: 9, exercises: [{ name: 'Dumbbell bench press', weight: 25, reps: [8, 8, 8] }] });
  guidance = progressionGuidance({ config, date: today });
  assert(guidance.primary.move === 'hold_weight', 'A high-RPE latest session must never suggest another increase.');

  const before = withDb(db => db.prepare('SELECT COUNT(*) AS count FROM workouts').get().count);
  const question = await handleText({ text: '卧推怎么发力？' });
  const after = withDb(db => db.prepare('SELECT COUNT(*) AS count FROM workouts').get().count);
  assert(question.understanding.intent === 'exercise_question' && before === after, 'Technique questions must never create workout records.');

  console.log('P1 workout recording test passed.');
})().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });

function assert(value, message) { if (!value) throw new Error(message); }

// Keep this vertical integration test independent from the weekday on which it runs.
function seedCurrentPlan(today) {
  withDb(db => db.prepare(`INSERT INTO plan_adjustments(
    logical_date, from_date, to_date, workout_type, adjustment_type,
    reason, original_plan_json, new_plan_json, confirmation_status, confirmed_at
  ) VALUES (?, ?, ?, 'Upper A', 'reschedule', 'test fixture', '{}', '{}', 'confirmed', datetime('now','localtime'))`).run(
    addDays(today, -1), addDays(today, -1), today
  ));
}
