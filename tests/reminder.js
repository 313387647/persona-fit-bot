const { execFileSync } = require('child_process');
const path = require('path');
const { loadConfig } = require('../src/utils/config');
const { logicalDate, weekdayName } = require('../src/utils/date');

const env = { ...process.env, PERSONA_FIT_DB_PATH: path.join('tmp', 'reminder-test.db'), PERSONA_FIT_CHANNEL: 'console', PERSONA_FIT_LLM: 'off', PERSONA_FIT_ACTIVE_SKILL: 'catgirl-fitness' };

function run(cmd) {
  const output = execFileSync(cmd, { shell: true, encoding: 'utf8', env }).trim();
  console.log(`$ ${cmd}`);
  if (output) console.log(output);
  return output;
}

function assertIncludes(output, expected) {
  if (!output.includes(expected)) throw new Error(`Expected output to include: ${expected}`);
}

function parseJson(output) {
  return JSON.parse(output.slice(output.indexOf('{')));
}

function expectedTrainingType() {
  const training = loadConfig()['fitness.goal'].training;
  return training.weekly_plan[weekdayName(logicalDate())] || Object.keys(training.workouts)[0];
}

run('npm run setup');
run('node src/index.js db reset --yes');
assertIncludes(run('node src/index.js reminder morning_checkin'), '上秤');
assertIncludes(run('node src/index.js reminder lunch'), '进食窗口');
assertIncludes(run('node src/index.js reminder training_card --force'), expectedTrainingType());
assertIncludes(run('node src/index.js reminder evening_summary'), '晚间收尾');
assertIncludes(run('node src/index.js reminder weekly_summary --force'), '本周复盘');
assertIncludes(run('node src/index.js reminder morning_checkin'), '已经发过');

const counts = parseJson(run('node src/index.js db counts'));
if (counts.reminder_logs !== 5) throw new Error(`Unexpected reminder test counts: ${JSON.stringify(counts)}`);
