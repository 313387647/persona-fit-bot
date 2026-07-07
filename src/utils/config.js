const fs = require('fs');
const path = require('path');
const { rootPath, ensureDir } = require('./paths');

const CONFIGS = ['app', 'user.profile', 'fitness.goal', 'schedule', 'persona', 'channels', 'llm'];

function configPath(name, example = false) {
  return rootPath('config', `${name}${example ? '.example' : ''}.json`);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function readConfig(name, options = {}) {
  const file = configPath(name, false);
  if (!fs.existsSync(file)) {
    if (options.optional) return null;
    throw new Error(`Missing config/${name}.json. Run npm run setup.`);
  }
  return readJson(file);
}

function loadConfig() {
  const out = {};
  for (const name of CONFIGS) out[name] = readConfig(name);
  return out;
}

function setupConfig() {
  ensureDir(rootPath('config'));
  const created = [];
  for (const name of CONFIGS) {
    const dest = configPath(name);
    if (!fs.existsSync(dest)) {
      fs.copyFileSync(configPath(name, true), dest);
      created.push(path.basename(dest));
    }
  }
  ensureDir(rootPath('data'));
  ensureDir(rootPath('logs'));
  return created;
}

function configStatus() {
  return CONFIGS.map(name => ({
    name,
    exists: fs.existsSync(configPath(name)),
    exampleExists: fs.existsSync(configPath(name, true))
  }));
}

module.exports = { CONFIGS, configPath, readJson, readConfig, loadConfig, setupConfig, configStatus };

