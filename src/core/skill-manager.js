const fs = require('fs');
const { rootPath } = require('../utils/paths');
const { configPath, readJson } = require('../utils/config');

const DEFAULT_PROFILE = { label: 'Coach', tone: 'neutral', language: 'en', max_reply_chars: 500 };

function skillDir(name) {
  return rootPath('skills', name);
}

function skillMarkdownPath(name) {
  return rootPath('skills', name, 'SKILL.md');
}

function skillMetaPath(name) {
  return rootPath('skills', name, 'skill.json');
}

function listSkills() {
  return fs.readdirSync(rootPath('skills'), { withFileTypes: true })
    .filter(d => d.isDirectory() && fs.existsSync(skillMarkdownPath(d.name)))
    .map(d => d.name)
    .sort();
}

function readSkill(name) {
  return fs.readFileSync(skillMarkdownPath(name), 'utf8');
}

function readSkillMeta(name) {
  if (fs.existsSync(skillMetaPath(name))) return readJson(skillMetaPath(name));
  const body = readSkill(name);
  return {
    id: name,
    title: (body.match(/^#\s+(.+)$/m) || [null, name])[1],
    description: 'No skill metadata provided.',
    ...DEFAULT_PROFILE
  };
}

function skillInfo(name) {
  if (!listSkills().includes(name)) throw new Error(`Unknown skill: ${name}`);
  const meta = readSkillMeta(name);
  return {
    name,
    title: meta.title || name,
    description: meta.description || '',
    profile: { ...DEFAULT_PROFILE, ...meta },
    files: {
      dir: skillDir(name),
      skill: skillMarkdownPath(name),
      meta: skillMetaPath(name)
    }
  };
}

function listSkillInfo() {
  return listSkills().map(skillInfo);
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

module.exports = { listSkills, listSkillInfo, readSkill, readSkillMeta, skillInfo, activeSkill, useSkill };

