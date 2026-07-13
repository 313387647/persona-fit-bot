require('dotenv').config();
const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'live-wechat-virtual.db');
process.env.PERSONA_FIT_CHANNEL = 'wechat';
process.env.PERSONA_FIT_LLM = 'off';
process.env.PERSONA_FIT_ACTIVE_SKILL = 'catgirl-fitness';

const app = require('../src/core/app');

(async () => {
  await app.setup();
  app.resetDatabase({ confirmed: true });
  const result = await app.handleIncoming({ source: 'p4-live-test', type: 'text', text: '今天不想练' });
  if (!result.reply || !/不想练|没电|不要求/.test(result.reply)) throw new Error('Unexpected live persona reply.');
  console.log(JSON.stringify({ ok: true, channel: 'wechat', database: app.dbPath(), reply: result.reply }, null, 2));
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
