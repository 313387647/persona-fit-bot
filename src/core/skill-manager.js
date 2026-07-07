const fs = require('fs');
const path = require('path');
const { rootPath } = require('../utils/paths');
const { configPath, readJson } = require('../utils/config');

const BUILTIN_PROFILES = {
  'catgirl-fitness': { label: '猫猫', tone: 'cute_strict', language: 'zh-CN' },
  'ceo-coach': { label: 'Coach', tone: 'direct', language: 'en' },
  'gentle-sister': { label: 'Sister', tone: 'gentle', language: 'en' }
};

function listSkills() {
  return fs.readdirSync(rootPath('skills'), { withFileTypes: true })
    .filter(d => d.isDirectory() && fs.existsSync(rootPath('skills', d.name, 'SKILL.md')))
    .map(d => d.name)
    .sort();
}

function readSkill(name) {
  return fs.readFileSync(rootPath('skills', name, 'SKILL.md'), 'utf8');
}

function skillInfo(name) {
  const body = readSkill(name);
  const title = (body.match(/^#\s+(.+)$/m) || [null, name])[1];
  return { name, title, profile: BUILTIN_PROFILES[name] || { label: 'Coach', tone: 'neutral', language: 'en' } };
}

function activeSkill(config) {
  const name = config.persona?.active_skill || config.app?.active_skill || 'catgirl-fitness';
  return skillInfo(name);
}

function useSkill(name) {
  if (!listSkills().includes(name)) throw new Error(`Unknown skill: ${name}`);
  const persona = readJson(configPath('persona'));
  persona.active_skill = name;
  fs.writeFileSync(configPath('persona'), JSON.stringify(persona, null, 2) + '\n');
  return name;
}

module.exports = { listSkills, readSkill, skillInfo, activeSkill, useSkill };

