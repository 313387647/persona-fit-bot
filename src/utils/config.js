const fs = require('fs');
const path = require('path');
const { rootPath, ensureDir } = require('./paths');
const CONFIGS = ['app','user.profile','fitness.goal','schedule','persona','channels','llm'];
function configPath(name, example = false) { return rootPath('config', `${name}${example ? '.example' : ''}.json`); }
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }
function loadConfig() { const out = {}; for (const name of CONFIGS) out[name] = readJson(configPath(name)); return out; }
function setupConfig() { ensureDir(rootPath('config')); const created = []; for (const name of CONFIGS) { const dest = configPath(name); if (!fs.existsSync(dest)) { fs.copyFileSync(configPath(name, true), dest); created.push(path.basename(dest)); } } ensureDir(rootPath('data')); ensureDir(rootPath('logs')); return created; }
module.exports = { CONFIGS, configPath, loadConfig, setupConfig, readJson };

