const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'state-test.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'off';
process.env.PERSONA_FIT_ACTIVE_SKILL = 'catgirl-fitness';

const { setupConfig, loadConfig } = require('../src/utils/config');
const { resetDb } = require('../src/db/db');
const { buildContext } = require('../src/core/context-builder');
const { render } = require('../src/core/response-renderer');
const weight = require('../src/services/weight-service');
const meals = require('../src/services/meal-service');
const workouts = require('../src/services/workout-service');
const summary = require('../src/services/summary-service');
const { reminderCron } = require('../src/scheduler/scheduler');

setupConfig();
resetDb({ confirmed: true });
const config = loadConfig();
const monday = '2026-07-13';

const empty = buildContext(monday, config);
assert(empty.isTrainingDay && empty.workoutType === 'Upper A', 'Monday should be an Upper A training day.');
assert(empty.missedWeight && empty.missedMeal, 'Empty day should report missing weight and meals.');
const lazyTraining = render('user_lazy', { text: '今天不想练', context: empty }, config);
assert(lazyTraining.includes('Upper A') && lazyTraining.includes('前三个动作'), 'Lazy training-day reply should use planned workout context.');

weight.logWeight({ date: monday, weightKg: 86.2 });
meals.logMeal({ date: monday, mealType: 'lunch', items: meals.estimateText('chicken rice') });
workouts.logWorkout({ date: monday, workoutType: 'Upper A', exercises: [], rpe: 7 });
const filled = buildContext(monday, config);
assert(!filled.missedWeight && !filled.missedMeal && filled.workout, 'Filled day context should reflect persisted records.');

const daily = summary.dailySummary(monday, config);
const evening = render('evening_summary', { summary: daily, context: filled }, config);
assert(evening.includes('86.2kg') && evening.includes('今日成果：') && evening.includes('下一步：'), 'Evening summary should include data, outcome, and next action.');

const sunday = buildContext('2026-07-12', config);
const lazyRest = render('user_lazy', { text: '今天不想练', context: sunday }, config);
assert(lazyRest.includes('走 20 分钟'), 'Rest-day lazy reply should not prescribe a gym workout.');
assert(reminderCron({ time: '10:30', day: 'Sunday' }) === '30 10 * * 0', 'Sunday weekly reminder should use the Sunday cron slot.');

console.log('State-aware context test passed.');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
