const { execFileSync } = require('child_process');
const path = require('path');

const env = { ...process.env, PERSONA_FIT_DB_PATH: path.join('tmp', 'message-test.db'), PERSONA_FIT_CHANNEL: 'console', PERSONA_FIT_LLM: 'off' };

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

run('npm run setup');
run('node src/index.js db reset --yes');
assertIncludes(run('node src/index.js message "97.8"'), '97.8kg');
assertIncludes(run('node src/index.js message "lunch: chicken rice and latte"'), '950 kcal');
assertIncludes(run('node src/index.js message "workout done bench 22.5 10 9 8 rpe 8"'), 'RPE 8');

const counts = parseJson(run('node src/index.js db counts'));
if (counts.weight_logs !== 1 || counts.meals !== 1 || counts.workouts !== 1 || counts.chat_events < 6 || counts.coach_decisions !== 3 || counts.action_events < 9) {
  throw new Error(`Unexpected message test counts: ${JSON.stringify(counts)}`);
}
