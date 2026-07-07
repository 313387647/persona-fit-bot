const fs = require('fs');
const { rootPath } = require('../utils/paths');
const { configPath, readJson } = require('../utils/config');
function listSkills() { return fs.readdirSync(rootPath('skills'), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); }
function readSkill(name) { return fs.readFileSync(rootPath('skills', name, 'SKILL.md'), 'utf8'); }
function useSkill(name) { if (!listSkills().includes(name)) throw new Error(`Unknown skill: ${name}`); const persona = readJson(configPath('persona')); persona.active_skill = name; fs.writeFileSync(configPath('persona'), JSON.stringify(persona, null, 2)); return name; }
module.exports = { listSkills, readSkill, useSkill };

