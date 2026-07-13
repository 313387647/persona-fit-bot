const ALIASES = [
  { canonical: 'Incline dumbbell press', aliases: ['上斜哑铃卧推', '上斜卧推', 'incline dumbbell press', 'incline db press'], strength: true },
  { canonical: 'Dumbbell bench press', aliases: ['哑铃卧推', '卧推', 'dumbbell bench press', 'dumbbell bench', 'db bench', 'bench press', 'bench'], strength: true },
  { canonical: 'Lat pulldown', aliases: ['高位下拉', 'lat pulldown', 'pulldown'], strength: true },
  { canonical: 'Machine row', aliases: ['器械划船', 'machine row'], strength: true },
  { canonical: 'Row', aliases: ['坐姿划船', '划船', 'seated row', 'row'], strength: true },
  { canonical: 'Shoulder press', aliases: ['肩推', '推举', 'shoulder press', 'overhead press'], strength: true },
  { canonical: 'Squat', aliases: ['深蹲', 'squat'], strength: true },
  { canonical: 'Leg press', aliases: ['腿举', 'leg press'], strength: true },
  { canonical: 'Romanian deadlift', aliases: ['罗马尼亚硬拉', 'rdl', 'romanian deadlift'], strength: true },
  { canonical: 'Arm work', aliases: ['二头弯举', '三头下压', '二头', '三头', 'bicep', 'tricep', 'arm work'], strength: true },
  { canonical: 'Core', aliases: ['核心训练', '核心', 'core'], strength: false },
  { canonical: 'Incline walk', aliases: ['坡度走', '爬坡走', 'incline walk'], strength: false }
];

function parseExerciseReport(text, { plannedExercises = [], allExercises = [] } = {}) {
  const knownNames = [...new Set([...plannedExercises, ...allExercises].map(item => typeof item === 'string' ? item : item.name).filter(Boolean))];
  const mentions = findMentions(stripRpe(text), knownNames);
  const exercises = [];
  for (let index = 0; index < mentions.length; index += 1) {
    const current = mentions[index];
    if (!current.strength) continue;
    const segment = stripRpe(text).slice(current.end, mentions[index + 1]?.start);
    const data = parseSets(segment);
    if (!data.reps.length) continue;
    exercises.push({ name: current.name, weight: data.weight, reps: data.reps, source_name: current.alias });
  }
  return { exercises, recognized: mentions.map(item => item.name), confidence: exercises.length ? 0.96 : 0.65 };
}

function findMentions(text, knownNames) {
  const definitions = ALIASES.map(definition => ({ ...definition, name: configuredName(definition, knownNames) }));
  for (const name of knownNames) definitions.push({ canonical: name, name, aliases: [name], strength: true });
  const candidates = [];
  for (const definition of definitions) {
    for (const alias of definition.aliases) {
      const expression = literalExpression(alias);
      for (const match of text.matchAll(expression)) candidates.push({ name: definition.name, alias, strength: definition.strength, start: match.index, end: match.index + match[0].length, length: match[0].length });
    }
  }
  candidates.sort((a, b) => b.length - a.length || a.start - b.start);
  const selected = [];
  for (const candidate of candidates) {
    if (selected.some(item => candidate.start < item.end && candidate.end > item.start)) continue;
    selected.push(candidate);
  }
  return selected.sort((a, b) => a.start - b.start);
}

function configuredName(definition, knownNames) {
  const choices = [definition.canonical, ...definition.aliases].map(normalize);
  return knownNames.find(name => choices.includes(normalize(name))) || definition.canonical;
}

function parseSets(segment) {
  const value = String(segment || '');
  const unitWeight = value.match(/(\d{1,3}(?:\.\d+)?)\s*(?:kg|公斤|千克|磅|lb)/i);
  let weight = unitWeight ? Number(unitWeight[1]) : null;
  const withoutWeight = unitWeight ? value.replace(unitWeight[0], ' ') : value;
  const grouped = withoutWeight.match(/(\d{1,2})\s*组\s*(\d{1,2})\s*(?:次|reps?)/i);
  if (grouped) return { weight, reps: repeat(Number(grouped[2]), Number(grouped[1])) };
  const scheme = withoutWeight.match(/(\d{1,2})\s*[x×]\s*(\d{1,2})/i);
  if (scheme) return { weight, reps: repeat(Math.max(Number(scheme[1]), Number(scheme[2])), Math.min(Number(scheme[1]), Number(scheme[2]))) };
  const numbers = [...withoutWeight.matchAll(/\d+(?:\.\d+)?/g)].map(match => Number(match[0]));
  if (weight == null && numbers[0] > 15) weight = numbers.shift();
  return { weight, reps: numbers.filter(value => Number.isInteger(value) && value >= 1 && value <= 50) };
}

function stripRpe(text) { return String(text || '').replace(/rpe\s*\d{1,2}/ig, ' '); }
function repeat(value, count) { return Number.isInteger(value) && Number.isInteger(count) && value > 0 && count > 0 ? Array.from({ length: count }, () => value) : []; }
function normalize(value) { return String(value || '').toLowerCase().replace(/[\s\-_/]/g, ''); }
function literalExpression(value) {
  const escaped = String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return /[a-z0-9]/i.test(value) ? new RegExp(`\\b${escaped}\\b`, 'ig') : new RegExp(escaped, 'ig');
}

module.exports = { parseExerciseReport, parseSets, findMentions };
