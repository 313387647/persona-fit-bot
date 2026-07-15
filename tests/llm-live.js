require('dotenv').config();
const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'llm-live-virtual.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'on';
process.env.PERSONA_FIT_ACTIVE_SKILL = 'catgirl-fitness';

const app = require('../src/core/app');
const { handleText } = require('../src/core/orchestrator');

(async () => {
  await app.setup();
  app.resetDatabase({ confirmed: true });
  const result = await handleText({ text: '今天有点烦。' });
  if (!result.reply || result.reply.length > 500) throw new Error('Live LLM reply is empty or too long.');
  console.log(JSON.stringify({ ok: true, database: app.dbPath(), renderer: result.renderer, reply: result.reply }, null, 2));
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
