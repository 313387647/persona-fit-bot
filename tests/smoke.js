const { execFileSync } = require('child_process');
const path = require('path');

const testDb = path.join('tmp', 'smoke-test.db');
process.env.PERSONA_FIT_DB_PATH = testDb;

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
run('npm run channel:test');
run('node src/index.js skill list');
run('node src/index.js skill info');
run('node src/index.js skill use catgirl-fitness');
assertIncludes(run('node src/index.js message "97.8"'), '97.8kg');
assertIncludes(run('node src/index.js message "lunch chicken rice and latte"'), '950 kcal');
assertIncludes(run('node src/index.js message "workout done bench 22.5 10 9 8 rpe 8"'), 'RPE 8');
run('node src/index.js reminder morning_checkin --force');
run('node src/index.js reminder training_card --force');
const counts = parseJsonAfterNpm(run('npm run db:counts'));
if (counts.weight_logs !== 1 || counts.meals !== 1 || counts.workouts !== 1) throw new Error(`Unexpected smoke counts: ${JSON.stringify(counts)}`);
run('npm run db:summary');
const exported = parseJsonAfterNpm(run('npm run db:export'));
run('node src/index.js db reset --yes');
const emptyCounts = parseJsonAfterNpm(run('npm run db:counts'));
if (emptyCounts.weight_logs !== 0 || emptyCounts.meals !== 0 || emptyCounts.workouts !== 0) throw new Error(`Reset failed: ${JSON.stringify(emptyCounts)}`);
run(`node src/index.js db import "${exported.file}"`);
run(`node src/index.js db import "${exported.file}" --yes`);
const restoredCounts = parseJsonAfterNpm(run('npm run db:counts'));
if (restoredCounts.weight_logs !== 1 || restoredCounts.meals !== 1 || restoredCounts.workouts !== 1) throw new Error(`Import failed: ${JSON.stringify(restoredCounts)}`);

