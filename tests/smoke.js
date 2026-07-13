const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const wechat = require('../src/channels/wechat');

const testDb = path.join('tmp', 'smoke-test.db');
process.env.PERSONA_FIT_DB_PATH = testDb;
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'off';

function run(cmd) {
  const output = execFileSync(cmd, { shell: true, encoding: 'utf8', env: process.env }).trim();
  console.log(`$ ${cmd}`);
  if (output) console.log(output);
  return output;
}

function assertIncludes(output, expected) {
  if (!output.includes(expected)) throw new Error(`Expected output to include: ${expected}`);
}

function parseJsonAfterNpm(output) {
  return JSON.parse(output.split('\n').slice(2).join('\n'));
}

run('npm run setup');
run('node src/index.js db reset --yes');
assertIncludes(run('npm run config:validate'), 'Config valid.');
assertIncludes(run('npm run doctor'), 'OK database');
run('npm run schedule:list');
run('npm run channel:status');
run('npm run channel:test');
const adapterOut = path.join('tmp', 'wechat-adapter-output.txt');
if (fs.existsSync(adapterOut)) fs.unlinkSync(adapterOut);
const adapterResult = wechat.send('hello adapter', { enabled: true, command: process.execPath, args: ['-e', 'require(\"fs\").writeFileSync(process.argv[1], process.argv[2])', adapterOut, '{{message}}'] });
if (!adapterResult.ok || fs.readFileSync(adapterOut, 'utf8') !== 'hello adapter') throw new Error(`Wechat command adapter failed: ${JSON.stringify(adapterResult)}`);
run('node src/index.js skill list');
run('node src/index.js skill info');
run('npm run skill:validate');
const smokeSkillDir = path.join('skills', 'smoke-coach');
if (fs.existsSync(smokeSkillDir)) fs.rmSync(smokeSkillDir, { recursive: true, force: true });
run('node src/index.js skill create smoke-coach --title "Smoke Coach" --label Coach --tone calm --language en');
const skillValidation = parseJsonAfterNpm(run('npm run skill:validate'));
if (!skillValidation.find(skill => skill.name === 'smoke-coach' && skill.ok)) throw new Error(`Created skill failed validation: ${JSON.stringify(skillValidation)}`);
fs.rmSync(smokeSkillDir, { recursive: true, force: true });
run('node src/index.js skill use catgirl-fitness');
assertIncludes(run('node src/index.js incoming "97.8"'), '97.8kg');
assertIncludes(run("node scripts/wechat-incoming.js --payload '{\"content\":\"lunch chicken rice and latte\"}'"), '950 kcal');
assertIncludes(run("node src/index.js incoming --json '{\"type\":\"image\",\"image_path\":\"/tmp/meal.jpg\",\"text\":\"lunch\"}'"), '图片识别还没有配置');
assertIncludes(run('node src/index.js message "97.8"'), '97.8kg');
assertIncludes(run('node src/index.js message "lunch chicken rice and latte"'), '950 kcal');
assertIncludes(run('node src/index.js message "workout done bench 22.5 10 9 8 rpe 8"'), 'RPE 8');
run('node src/index.js reminder morning_checkin --force');
run('node src/index.js reminder training_card --force');
const counts = parseJsonAfterNpm(run('npm run db:counts'));
if (counts.weight_logs !== 2 || counts.meals !== 2 || counts.workouts !== 1) throw new Error(`Unexpected smoke counts: ${JSON.stringify(counts)}`);
run('npm run db:summary');
const exported = parseJsonAfterNpm(run('npm run db:export'));
run('node src/index.js db reset --yes');
const emptyCounts = parseJsonAfterNpm(run('npm run db:counts'));
if (emptyCounts.weight_logs !== 0 || emptyCounts.meals !== 0 || emptyCounts.workouts !== 0) throw new Error(`Reset failed: ${JSON.stringify(emptyCounts)}`);
run(`node src/index.js db import "${exported.file}"`);
run(`node src/index.js db import "${exported.file}" --yes`);
const restoredCounts = parseJsonAfterNpm(run('npm run db:counts'));
if (restoredCounts.weight_logs !== 2 || restoredCounts.meals !== 2 || restoredCounts.workouts !== 1) throw new Error(`Import failed: ${JSON.stringify(restoredCounts)}`);

function createLegacyGymFixture(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) fs.unlinkSync(file);
  const db = new Database(file);
  db.exec(`
    CREATE TABLE weight_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, logical_date TEXT UNIQUE, weight_kg REAL, recorded_at TEXT);
    CREATE TABLE meals (id INTEGER PRIMARY KEY AUTOINCREMENT, logical_date TEXT, meal_type TEXT, item_name TEXT, amount TEXT, calories REAL, protein_g REAL, carbs_g REAL, fat_g REAL, recorded_at TEXT);
    CREATE TABLE workouts (id INTEGER PRIMARY KEY AUTOINCREMENT, logical_date TEXT, workout_type TEXT, workout_name TEXT, total_duration_min INTEGER, rpe_score INTEGER, grade TEXT, notes TEXT, recorded_at TEXT);
    CREATE TABLE exercise_sets (id INTEGER PRIMARY KEY AUTOINCREMENT, workout_id INTEGER, exercise_name TEXT, set_number INTEGER, reps INTEGER, weight_kg REAL, notes TEXT);
  `);
  db.prepare('INSERT INTO weight_logs(logical_date, weight_kg, recorded_at) VALUES (?, ?, ?)').run('2026-07-01', 98.2, null);
  db.prepare('INSERT INTO meals(logical_date, meal_type, item_name, amount, calories, protein_g, carbs_g, fat_g, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run('2026-07-01', 'lunch', 'chicken rice', '1 bowl', 650, 42, 76, 18, null);
  db.prepare('INSERT INTO meals(logical_date, meal_type, item_name, amount, calories, protein_g, carbs_g, fat_g, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run('2026-07-01', 'lunch', 'latte', '1 cup', 140, 8, 14, 5, null);
  const workout = db.prepare('INSERT INTO workouts(logical_date, workout_type, workout_name, total_duration_min, rpe_score, grade, notes, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('2026-07-01', 'Upper A', 'Upper A', 65, 8, 'A', 'solid day', null);
  db.prepare('INSERT INTO exercise_sets(workout_id, exercise_name, set_number, reps, weight_kg, notes) VALUES (?, ?, ?, ?, ?, ?)').run(workout.lastInsertRowid, 'bench press', 1, 10, 22.5, null);
  db.close();
}

const legacyGymDb = path.join('tmp', 'legacy-gym-fixture.db');
createLegacyGymFixture(legacyGymDb);
run('node src/index.js db reset --yes');
const preview = JSON.parse(run(`node src/index.js migrate gym --source "${legacyGymDb}"`));
if (!preview.preview || preview.weights !== 1 || preview.meal_groups !== 1 || preview.meal_items !== 2 || preview.workouts !== 1 || preview.exercise_sets !== 1) throw new Error(`GYM preview failed: ${JSON.stringify(preview)}`);
const migrated = JSON.parse(run(`node src/index.js migrate gym --source "${legacyGymDb}" --yes`));
if (!migrated.imported || migrated.weights !== 1 || migrated.meals !== 1 || migrated.meal_items !== 2 || migrated.workouts !== 1 || migrated.exercise_sets !== 1) throw new Error(`GYM migration failed: ${JSON.stringify(migrated)}`);
const migratedCounts = parseJsonAfterNpm(run('npm run db:counts'));
if (migratedCounts.weight_logs !== 1 || migratedCounts.meals !== 1 || migratedCounts.meal_items !== 2 || migratedCounts.workouts !== 1 || migratedCounts.exercise_sets !== 1) throw new Error(`GYM migrated counts failed: ${JSON.stringify(migratedCounts)}`);
