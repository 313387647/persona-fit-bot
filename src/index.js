#!/usr/bin/env node
require('dotenv').config();
process.env.TZ = process.env.TZ || 'Asia/Shanghai';
const app = require('./core/app');

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === 'setup') console.log(await app.setup());
  else if (cmd === 'doctor') console.log(app.doctor({ json: args.includes('--json') }));
  else if (cmd === 'init-db') console.log(app.initDatabase());
  else if (cmd === 'start') {
    const { startScheduler } = require('./scheduler/scheduler');
    startScheduler();
    await new Promise(() => {});
  } else if (cmd === 'message') await app.handleMessage(args.join(' '));
  else if (cmd === 'reminder') await app.handleReminder(args[0], args.includes('--force'));
  else if (cmd === 'skill' && args[0] === 'list') console.log(app.skills.listSkills().join('\n'));
  else if (cmd === 'skill' && args[0] === 'use') console.log(`Active skill: ${app.skills.useSkill(args[1] || 'catgirl-fitness')}`);
  else if (cmd === 'skill' && args[0] === 'show') console.log(app.skills.readSkill(args[1] || 'catgirl-fitness'));
  else if (cmd === 'db' && args[0] === 'counts') console.log(app.counts());
  else {
    console.log('Commands: setup, doctor, start, init-db, message, reminder, skill list, skill use <name>, skill show <name>, db counts');
    process.exitCode = cmd ? 1 : 0;
  }
}

main().catch(e => {
  console.error(e.message);
  process.exitCode = 1;
});

