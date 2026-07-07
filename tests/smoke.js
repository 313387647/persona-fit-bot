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

run('npm run setup');
run('node src/index.js db reset --yes');
run('npm run config:validate');
run('npm run doctor');
run('npm run schedule:list');
run('npm run channel:test');
run('node src/index.js skill list');
run('node src/index.js skill use catgirl-fitness');
run('node src/index.js message "97.8"');
run('node src/index.js message "lunch chicken rice and latte"');
run('node src/index.js message "workout done bench 22.5 10 9 8 rpe 8"');
run('node src/index.js reminder morning_checkin --force');
run('node src/index.js reminder training_card --force');
run('npm run db:counts');
run('npm run db:summary');

