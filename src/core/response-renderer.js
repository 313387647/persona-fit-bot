const { activeSkill } = require('./skill-manager');

function render(scene, facts = {}, config = {}) {
  const skill = activeSkill(config);
  const view = buildViewModel(scene, facts, config);
  const templates = skill.profile.reply_templates?.[scene];
  if (Array.isArray(templates) && templates.length) {
    const variant = chooseVariant(templates, `${scene}:${stableFacts(facts)}`);
    return formatLines(variant.map(line => interpolate(line, view)), skill.profile.max_reply_chars);
  }
  return legacyRender(scene, view, skill.profile);
}

function buildViewModel(scene, facts, config) {
  const targets = config['fitness.goal']?.nutrition_targets || {};
  const calories = Math.round(facts.totals?.calories || 0);
  const protein = Math.round(facts.totals?.protein || 0);
  const dailyCalories = Math.round(facts.daily?.calories ?? calories);
  const dailyProtein = Math.round(facts.daily?.protein ?? protein);
  const calorieTarget = targets.calories ?? '?';
  const proteinTarget = targets.protein_g ?? '?';
  const delta = Number(facts.delta);
  const hasDelta = facts.delta !== null && facts.delta !== undefined && Number.isFinite(delta);
  const rpe = facts.rpe == null ? '未填' : facts.rpe;

  return {
    scene,
    weightKg: facts.weightKg ?? '—',
    calories,
    protein,
    dailyCalories,
    dailyProtein,
    calorieTarget,
    proteinTarget,
    rpe,
    text: facts.text || '',
    workoutCard: facts.workoutCard || '',
    weightTrend: weightTrend(hasDelta ? delta : null),
    weightNextAction: '先喝点水，下一餐继续记，我来帮你看趋势。',
    proteinStatus: proteinStatus(dailyProtein, targets.protein_g),
    recoveryNudge: recoveryNudge(facts.rpe),
    isMock: facts.confidence === 'mock' ? '测试模拟识别，别当成真实看图结论。' : ''
  };
}

function weightTrend(delta) {
  if (delta == null) return '这是第一条基线，先不急着评价自己。';
  if (delta < 0) return `比上次轻了 ${Math.abs(delta).toFixed(1)}kg，节奏不错。`;
  if (delta > 0) return `比上次高了 ${Math.abs(delta).toFixed(1)}kg，先看趋势，别急着自责。`;
  return '和上次一样，稳定也是有价值的数据。';
}

function proteinStatus(current, target) {
  if (!Number.isFinite(Number(target))) return `今天蛋白累计 ${current}g。`;
  const remaining = Math.max(0, Math.round(Number(target) - current));
  if (remaining === 0) return `蛋白已经到 ${current}/${target}g，今天这项稳了。`;
  return `蛋白 ${current} / ${target}g，还差 ${remaining}g；下一餐优先补。`;
}

function recoveryNudge(rpe) {
  if (rpe == null) return '晚点补个主观疲劳分，下次我能更好地帮你看恢复。';
  if (Number(rpe) >= 9) return '强度很高，今晚优先吃饭、补水、早点睡，别硬加戏。';
  if (Number(rpe) >= 7) return '强度够了，晚饭和睡眠别拖训练后腿。';
  return '余量还在，下一次可以把动作质量再往上提一点。';
}

function chooseVariant(variants, seed) {
  const hash = [...String(seed)].reduce((value, char) => ((value * 31) + char.charCodeAt(0)) >>> 0, 0);
  return variants[hash % variants.length];
}

function interpolate(template, view) {
  return String(template).replace(/{{([a-zA-Z0-9_]+)}}/g, (_, key) => view[key] ?? '');
}

function formatLines(lines, maxChars = 500) {
  const output = lines.map(line => String(line).trim()).filter(Boolean).join('\n');
  return output.length <= maxChars ? output : output.slice(0, Math.max(1, maxChars - 1)).trimEnd() + '…';
}

function stableFacts(facts) {
  return JSON.stringify(Object.keys(facts).sort().reduce((out, key) => {
    const value = facts[key];
    if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) out[key] = value;
    return out;
  }, {}));
}

function legacyRender(scene, view, profile) {
  const label = profile.label || 'Coach';
  if (scene === 'weight_logged') return `${label}: ${view.weightKg}kg recorded. ${view.weightTrend}`;
  if (scene === 'meal_logged') return `${label}: meal recorded, ~${view.calories} kcal and ${view.protein}g protein.`;
  if (scene === 'workout_logged') return `${label}: workout recorded. RPE ${view.rpe}.`;
  if (scene === 'training_card') return `${label}: ${view.workoutCard}`;
  if (scene === 'user_lazy') return `${label}: start with the smallest version of the workout. Show up first.`;
  if (scene === 'user_anxious') return `${label}: pause, breathe, and give me one concrete thing we can handle next.`;
  if (scene === 'casual_greeting' || scene === 'chat') return `${label}: send weight, meal, workout, or ask for today's plan.`;
  return 'Done.';
}

module.exports = { render, buildViewModel, chooseVariant, interpolate, formatLines };
