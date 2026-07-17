#!/usr/bin/env node
require('dotenv').config();
process.env.TZ = process.env.TZ || 'Asia/Shanghai';
const fs = require('fs');
const app = require('./core/app');

function valueAfter(args, flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
}

function incomingPayload(args) {
  const json = valueAfter(args, '--json');
  if (json) return json;
  const file = valueAfter(args, '--file');
  if (file) return fs.readFileSync(file, 'utf8');
  const remaining = args.filter((arg, index) => {
    const prev = args[index - 1];
    return !arg.startsWith('--') && prev !== '--json' && prev !== '--file';
  });
  if (remaining.length) return remaining.join(' ');
  return fs.readFileSync(0, 'utf8');
}

function skillCreateOptions(args) {
  return {
    title: valueAfter(args, '--title'),
    description: valueAfter(args, '--description'),
    language: valueAfter(args, '--language'),
    label: valueAfter(args, '--label'),
    tone: valueAfter(args, '--tone'),
    maxReplyChars: valueAfter(args, '--max-reply-chars'),
    force: args.includes('--force')
  };
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === 'setup') console.log(await app.setup());
  else if (cmd === 'configure') console.log(await app.configure());
  else if (cmd === 'doctor') console.log(app.doctor({ json: args.includes('--json') }));
  else if (cmd === 'init-db') console.log(app.initDatabase());
  else if (cmd === 'start') {
    const { startScheduler } = require('./scheduler/scheduler');
    const channelState = app.startChannelListener();
    console.log(`Channel listener: ${channelState.channel || 'wechat'}${channelState.started ? ' started' : ' not started'}`);
    startScheduler();
    await new Promise(() => {});
  } else if (cmd === 'message') await app.handleMessage(args.join(' '));
  else if (cmd === 'incoming') console.log(JSON.stringify(await app.handleIncoming(incomingPayload(args)), null, 2));
  else if (cmd === 'reminder') await app.handleReminder(args[0], args.includes('--force'));
  else if (cmd === 'skill' && args[0] === 'list') console.log(app.skills.listSkills().join('\n'));
  else if (cmd === 'skill' && args[0] === 'info') console.log(JSON.stringify(app.skills.listSkillInfo(), null, 2));
  else if (cmd === 'skill' && args[0] === 'use') console.log(`Active skill: ${app.skills.useSkill(args[1] || 'catgirl-fitness')}`);
  else if (cmd === 'skill' && args[0] === 'show') console.log(app.skills.readSkill(args[1] || 'catgirl-fitness'));
  else if (cmd === 'skill' && args[0] === 'validate') console.log(app.validateSkills());
  else if (cmd === 'skill' && args[0] === 'create') console.log(app.createSkill(args[1], skillCreateOptions(args.slice(2))));
  else if (cmd === 'config' && args[0] === 'validate') console.log(app.validate());
  else if (cmd === 'channel' && args[0] === 'test') console.log(await app.testChannel());
  else if (cmd === 'channel' && args[0] === 'status') console.log(app.channelStatus());
  else if (cmd === 'llm' && args[0] === 'status') console.log(app.llmStatus());
  else if (cmd === 'llm' && args[0] === 'test') console.log(await app.testLlm());
  else if (cmd === 'schedule' && args[0] === 'list') {
    const { listSchedules } = require('./scheduler/scheduler');
    console.log(JSON.stringify(listSchedules(), null, 2));
  } else if (cmd === 'db' && args[0] === 'counts') console.log(app.counts());
  else if (cmd === 'db' && args[0] === 'summary') console.log(app.databaseSummary());
  else if (cmd === 'db' && args[0] === 'backup') console.log(app.backupDatabase());
  else if (cmd === 'db' && args[0] === 'export') console.log(app.exportDatabase());
  else if (cmd === 'db' && args[0] === 'import') console.log(app.importDatabase(args[1], { confirmed: args.includes('--yes') }));
  else if (cmd === 'db' && args[0] === 'reset') console.log(app.resetDatabase({ confirmed: args.includes('--yes') }));
  else if (cmd === 'migrate' && args[0] === 'gym') console.log(app.migrateGym(valueAfter(args, '--source'), { confirmed: args.includes('--yes') }));
  else {
    console.log('Commands: setup, configure, doctor, start, init-db, message, incoming, reminder, skill list/info/use/show/validate/create, config validate, channel test/status, llm status/test, schedule list, db counts/summary/backup/export/import/reset, migrate gym --source <db> [--yes]');
    process.exitCode = cmd ? 1 : 0;
  }
}

main().catch(e => {
  console.error(e.message);
  process.exitCode = 1;
});
