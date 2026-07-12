const fs = require('fs');
const path = require('path');
const { rootPath, ensureDir } = require('../utils/paths');
const { configPath, readJson } = require('../utils/config');

const DEFAULT_PROFILE = { label: 'Coach', tone: 'neutral', language: 'en', max_reply_chars: 500 };
const REQUIRED_SCENES = ['weight_logged', 'meal_logged', 'workout_logged', 'chat'];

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
  ensureDir(rootPath('skills'));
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
  const name = process.env.PERSONA_FIT_ACTIVE_SKILL || config.persona?.active_skill || config.app?.active_skill || 'catgirl-fitness';
  return skillInfo(name);
}

function useSkill(name) {
  if (!listSkills().includes(name)) throw new Error(`Unknown skill: ${name}`);
  const persona = readJson(configPath('persona'));
  persona.active_skill = name;
  fs.writeFileSync(configPath('persona'), JSON.stringify(persona, null, 2) + '\n');
  return name;
}

function createSkill(name, options = {}) {
  assertSkillName(name);
  const dir = skillDir(name);
  if (fs.existsSync(dir) && !options.force) throw new Error(`Skill already exists: ${name}`);
  ensureDir(dir);
  const title = options.title || titleize(name);
  const description = options.description || 'Custom fitness assistant persona.';
  const language = options.language || 'en';
  const label = options.label || 'Coach';
  const tone = options.tone || 'neutral';
  const maxReplyChars = Number(options.maxReplyChars || 500);
  const meta = {
    id: name,
    title,
    description,
    language,
    label,
    tone,
    max_reply_chars: maxReplyChars,
    scenes: [...REQUIRED_SCENES]
  };
  fs.writeFileSync(skillMetaPath(name), JSON.stringify(meta, null, 2) + '\n');
  fs.writeFileSync(skillMarkdownPath(name), renderSkillMarkdown(meta));
  return skillInfo(name);
}

function validateSkill(name) {
  const issues = [];
  const dir = skillDir(name);
  if (!fs.existsSync(dir)) issues.push(`missing directory: skills/${name}`);
  if (!fs.existsSync(skillMarkdownPath(name))) issues.push('missing SKILL.md');
  if (!fs.existsSync(skillMetaPath(name))) issues.push('missing skill.json');
  let meta = null;
  if (fs.existsSync(skillMetaPath(name))) {
    try {
      meta = readJson(skillMetaPath(name));
    } catch (error) {
      issues.push(`invalid skill.json: ${error.message}`);
    }
  }
  if (meta) {
    if (meta.id !== name) issues.push(`skill.json id must match folder name: ${name}`);
    if (!meta.title) issues.push('skill.json title is required');
    if (!meta.description) issues.push('skill.json description is required');
    if (!meta.language) issues.push('skill.json language is required');
    if (!meta.label) issues.push('skill.json label is required');
    if (!meta.tone) issues.push('skill.json tone is required');
    if (!Number.isFinite(Number(meta.max_reply_chars)) || Number(meta.max_reply_chars) <= 0) issues.push('skill.json max_reply_chars must be a positive number');
    if (!Array.isArray(meta.scenes)) issues.push('skill.json scenes must be an array');
    else for (const scene of REQUIRED_SCENES) if (!meta.scenes.includes(scene)) issues.push(`skill.json scenes missing: ${scene}`);
    if (meta.reply_templates !== undefined) validateReplyTemplates(meta.reply_templates, issues);
  }
  return { name, ok: issues.length === 0, issues };
}

function validateReplyTemplates(templates, issues) {
  if (!templates || typeof templates !== 'object' || Array.isArray(templates)) {
    issues.push('skill.json reply_templates must be an object');
    return;
  }
  for (const [scene, variants] of Object.entries(templates)) {
    if (!Array.isArray(variants) || !variants.length) {
      issues.push(`reply_templates.${scene} must contain variants`);
      continue;
    }
    for (const variant of variants) {
      if (!Array.isArray(variant) || !variant.length || variant.some(line => typeof line !== 'string' || !line.trim())) {
        issues.push(`reply_templates.${scene} variants must be non-empty string arrays`);
        break;
      }
    }
  }
}

function validateSkills() {
  return listSkills().map(validateSkill);
}

function renderSkillMarkdown(meta) {
  return `# ${meta.title}\n\n${meta.description}\n\n## Voice\n\n- Label: ${meta.label}\n- Language: ${meta.language}\n- Tone: ${meta.tone}\n- Max reply chars: ${meta.max_reply_chars}\n\n## Boundaries\n\n- Keep replies short and chat-friendly.\n- Do not write data directly. Services own persistence.\n- Do not schedule reminders. Scheduler owns timing.\n- Do not send channel messages directly. Channels own transport.\n\n## Scenes\n\n- weight_logged\n- meal_logged\n- workout_logged\n- chat\n`;
}

function assertSkillName(name) {
  if (!name || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(name)) {
    throw new Error('Skill name must be kebab-case: lowercase letters, numbers, and dashes only.');
  }
  if (name.includes('..') || path.basename(name) !== name) throw new Error('Invalid skill name.');
}

function titleize(name) {
  return name.split('-').filter(Boolean).map(part => part[0].toUpperCase() + part.slice(1)).join(' ');
}

module.exports = {
  listSkills,
  listSkillInfo,
  readSkill,
  readSkillMeta,
  skillInfo,
  activeSkill,
  useSkill,
  createSkill,
  validateSkill,
  validateSkills,
  validateReplyTemplates,
  REQUIRED_SCENES
};
