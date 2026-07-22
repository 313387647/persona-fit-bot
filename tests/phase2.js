const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const wechatIlink = require('../src/channels/wechat-ilink');
const { loadConfig } = require('../src/utils/config');
const { logicalDate, weekdayName } = require('../src/utils/date');

const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'virtual-user.json'), 'utf8'));
const env = {
  ...process.env,
  PERSONA_FIT_DB_PATH: path.join('tmp', 'phase2-virtual-user.db'),
  PERSONA_FIT_CHANNEL: 'console',
  PERSONA_FIT_LLM: 'off',
  PERSONA_FIT_FOOD_VISION: 'mock'
};

function run(cmd) {
  const output = execFileSync(cmd, { shell: true, encoding: 'utf8', env }).trim();
  console.log(`$ ${cmd}`);
  if (output) console.log(output);
  return output;
}

function assertIncludes(output, expected) {
  if (!output.includes(expected)) throw new Error(`Expected output to include: ${expected}`);
}

function expectedTrainingType() {
  const training = loadConfig()['fitness.goal'].training;
  return training.weekly_plan[weekdayName(logicalDate())] || Object.keys(training.workouts)[0];
}

const imagePayloadFixture = { item_list: [{ type: 2, image_item: { image_path: '/virtual/photos/check.jpg' } }] };
if (!wechatIlink.hasImage(imagePayloadFixture) || wechatIlink.extractImagePath(imagePayloadFixture) !== '/virtual/photos/check.jpg') {
  throw new Error('iLink image payload extraction failed.');
}

run('npm run setup');
run('node src/index.js db reset --yes');
assertIncludes(run(`node src/index.js incoming ${JSON.stringify(fixture.events.weight)}`), `${fixture.events.weight}kg`);
const imagePayload = JSON.stringify({ type: 'image', ...fixture.events.meal_photo });
assertIncludes(run(`node src/index.js incoming --json '${imagePayload}'`), '测试模拟识别');
assertIncludes(run(`node src/index.js message ${JSON.stringify(fixture.events.workout)}`), 'RPE 7');
assertIncludes(run('node src/index.js reminder morning_checkin --force'), '体重已记录');
assertIncludes(run('node src/index.js reminder lunch --force'), '进食窗口');
assertIncludes(run('node src/index.js reminder training_card --force'), expectedTrainingType());
assertIncludes(run('node src/index.js reminder evening_summary --force'), '晚间收尾');

const db = new Database(path.join('tmp', 'phase2-virtual-user.db'), { readonly: true });
const meal = db.prepare('SELECT source, confidence, estimated_calories, estimated_protein_g FROM meals ORDER BY id DESC LIMIT 1').get();
const mealItems = db.prepare('SELECT COUNT(*) AS count FROM meal_items').get().count;
const counts = {
  weights: db.prepare('SELECT COUNT(*) AS count FROM weight_logs').get().count,
  meals: db.prepare('SELECT COUNT(*) AS count FROM meals').get().count,
  workouts: db.prepare('SELECT COUNT(*) AS count FROM workouts').get().count,
  reminders: db.prepare('SELECT COUNT(*) AS count FROM reminder_logs').get().count,
  chats: db.prepare('SELECT COUNT(*) AS count FROM chat_events').get().count,
  imageDecisions: db.prepare("SELECT COUNT(*) AS count FROM coach_decisions").get().count
};
db.close();

if (meal.source !== fixture.expected.meal_source || meal.confidence !== 'mock') throw new Error(`Unexpected meal provenance: ${JSON.stringify(meal)}`);
if (meal.estimated_calories !== fixture.expected.calories || meal.estimated_protein_g !== fixture.expected.protein_g || mealItems !== fixture.expected.meal_items) throw new Error(`Unexpected mock nutrition: ${JSON.stringify({ meal, mealItems })}`);
if (counts.weights !== 1 || counts.meals !== 1 || counts.workouts !== 1 || counts.reminders !== 4 || counts.chats !== 10 || counts.imageDecisions !== 3) throw new Error(`Unexpected virtual user counts: ${JSON.stringify(counts)}`);
console.log(`Virtual user phase 2 test passed: ${fixture.display_name}`);
