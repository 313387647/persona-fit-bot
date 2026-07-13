const { execFileSync } = require('child_process');
const path = require('path');

const env = { ...process.env, PERSONA_FIT_DB_PATH: path.join('tmp', 'incoming-test.db'), PERSONA_FIT_CHANNEL: 'console', PERSONA_FIT_LLM: 'off' };

function run(cmd) {
  const output = execFileSync(cmd, { shell: true, encoding: 'utf8', env }).trim();
  console.log(`$ ${cmd}`);
  if (output) console.log(output);
  return output;
}

function assertIncludes(output, expected) {
  if (!output.includes(expected)) throw new Error(`Expected output to include: ${expected}`);
}

run('npm run setup');
run('node src/index.js db reset --yes');
assertIncludes(run('node src/index.js incoming "97.8"'), '97.8kg');
assertIncludes(run('node scripts/wechat-incoming.js --text "lunch chicken rice and latte"'), '950 kcal');
assertIncludes(run('node src/index.js incoming --json \'{"type":"image","image_path":"/tmp/meal.jpg","text":"lunch"}\''), '图片识别还没有配置');
const counts = JSON.parse(run('node src/index.js db counts'));
if (counts.weight_logs !== 1 || counts.meals !== 1 || counts.chat_events < 5 || counts.coach_decisions !== 2 || counts.action_events < 6) throw new Error(`Unexpected incoming counts: ${JSON.stringify(counts)}`);
