const { execFileSync } = require('child_process');
const path = require('path');
const { loadConfig } = require('../src/utils/config');
const { logicalDate, weekdayName } = require('../src/utils/date');

const env = {
  ...process.env,
  PERSONA_FIT_DB_PATH: path.join('tmp', 'persona-test.db'),
  PERSONA_FIT_CHANNEL: 'console',
  PERSONA_FIT_LLM: 'off',
  PERSONA_FIT_ACTIVE_SKILL: 'catgirl-fitness'
};

function run(cmd) {
  const output = execFileSync(cmd, { shell: true, encoding: 'utf8', env }).trim();
  console.log(`$ ${cmd}`);
  if (output) console.log(output);
  return output;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function plannedTrainingType() {
  const training = loadConfig()['fitness.goal'].training;
  return training.weekly_plan[weekdayName(logicalDate())] || null;
}

run('npm run setup');
run('node src/index.js db reset --yes');
const skillValidation = run('npm run skill:validate');
assert(skillValidation.includes('"catgirl-fitness"') && skillValidation.includes('"ok": true'), 'Catgirl skill templates must validate.');

const weight = run('node src/index.js message "97.8"');
const meal = run('node src/index.js message "lunch chicken rice and latte"');
const workout = run('node src/index.js message "workout done bench 22.5 10 9 8 rpe 8"');
const greeting = run('node src/index.js message "你好"');
const plan = run('node src/index.js message "今天练啥来着"');
const lazy = run('node src/index.js message "今天不想练"');
const anxious = run('node src/index.js message "我有点焦虑，怕自己胖了"');

for (const [scene, reply] of Object.entries({ weight, meal, workout, greeting, plan, lazy, anxious })) {
  const lines = reply.split('\n').filter(Boolean);
  assert(lines.length >= 2, `${scene} reply should use multiple WeChat lines.`);
  assert(reply.length <= 500, `${scene} reply should respect the skill length limit.`);
}
assert(weight.includes('97.8kg'), 'Weight reply lost its fact.');
assert(meal.includes('950 kcal') && meal.includes('蛋白 48g'), 'Meal reply lost nutrition facts.');
assert(workout.includes('RPE 8'), 'Workout reply lost RPE.');
assert(!weight.startsWith('猫猫：'), 'Replies should not always use a label prefix.');
const plannedType = plannedTrainingType();
assert(plannedType ? plan.includes(plannedType) : plan.includes('没有固定训练'), 'Training-plan question should reflect the actual day plan.');
assert(lazy !== greeting && anxious !== lazy, 'Different chat scenes should not reuse one generic reply.');
assert(!lazy.includes('Today Upper A') && /不想练|没电|不要求/.test(lazy), 'Lazy message should use the user_lazy scene, not a training card.');
