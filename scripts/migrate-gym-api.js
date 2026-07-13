#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const sourceArg = process.argv.includes('--source') ? process.argv[process.argv.indexOf('--source') + 1] : '../GYM/.env';
const source = path.resolve(root, sourceArg);
if (!fs.existsSync(source)) throw new Error(`GYM env file not found: ${source}`);

const sourceEnv = parseEnv(fs.readFileSync(source, 'utf8'));
const required = ['MIMO_API_KEY', 'MIMO_API_BASE', 'MIMO_MODEL'];
for (const key of required) if (!sourceEnv[key]) throw new Error(`Missing ${key} in source env.`);

const target = path.join(root, '.env');
const targetEnv = fs.existsSync(target) ? parseEnv(fs.readFileSync(target, 'utf8')) : {};
for (const key of required) targetEnv[key] = sourceEnv[key];
fs.writeFileSync(target, serializeEnv(targetEnv), { mode: 0o600 });

const configFile = path.join(root, 'config', 'llm.json');
const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
config.enabled = true;
config.provider = 'openai_compatible';
config.base_url = sourceEnv.MIMO_API_BASE;
config.api_key_env = 'MIMO_API_KEY';
config.model = sourceEnv.MIMO_MODEL;
config.polish_scenes = config.polish_scenes || ['chat', 'casual_greeting', 'user_lazy', 'user_anxious'];
fs.writeFileSync(configFile, JSON.stringify(config, null, 2) + '\n');

console.log(`Migrated MiMo API settings from ${source}. Secret value was not printed.`);

function parseEnv(raw) {
  const output = {};
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    output[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
  return output;
}

function serializeEnv(values) {
  return Object.entries(values).map(([key, value]) => `${key}=${String(value).replace(/\n/g, '')}`).join('\n') + '\n';
}
