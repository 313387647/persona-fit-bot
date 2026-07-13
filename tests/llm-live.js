require('dotenv').config();
const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'llm-live-virtual.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'on';
process.env.PERSONA_FIT_ACTIVE_SKILL = 'catgirl-fitness';

const app = require('../src/core/app');

(async () => {
  await app.setup();
  app.resetDatabase({ confirmed: true });
  const reply = await app.handleMessage('今天不想练');
  if (!reply || reply.length > 500) throw new Error('Live LLM reply is empty or too long.');
  console.log(JSON.stringify({ ok: true, database: app.dbPath(), reply }, null, 2));
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
