const { activeSkill } = require('./skill-manager');

function render(scene, facts = {}, config = {}) {
  const skill = activeSkill(config);
  const tone = skill.profile.tone;
  const label = skill.profile.label;
  const prefix = tone === 'cute_strict' ? `${label}：` : '';

  if (scene === 'weight_logged') {
    const trend = facts.delta == null ? 'First baseline.' : `Change: ${facts.delta}kg.`;
    if (tone === 'cute_strict') return `${prefix}${facts.weightKg}kg 已记录。${trend} 继续把午饭交出来，我盯蛋白。`;
    if (tone === 'gentle') return `Recorded ${facts.weightKg}kg. ${trend} One data point at a time.`;
    return `Weight recorded: ${facts.weightKg}kg. ${trend}`;
  }

  if (scene === 'meal_logged') {
    const calories = Math.round(facts.totals.calories);
    const protein = Math.round(facts.totals.protein);
    const target = config['fitness.goal']?.nutrition_targets || {};
    const dailyCalories = Math.round(facts.daily?.calories || calories);
    const dailyProtein = Math.round(facts.daily?.protein || protein);
    const remaining = target.calories == null ? null : Math.max(0, Math.round(target.calories - dailyCalories));
    const mockLead = facts.confidence === 'mock' ? '测试模拟识别：' : '';
    if (tone === 'cute_strict') return `${prefix}${mockLead}这餐大约 ${calories} kcal，蛋白 ${protein}g。今天约 ${dailyCalories}/${target.calories || '?'} kcal${remaining == null ? '' : `，还剩 ${remaining} kcal`}；蛋白 ${dailyProtein}/${target.protein_g || '?'}g。估算归估算，别拿它当作弊券。`;
    if (tone === 'gentle') return `Meal recorded: about ${calories} kcal and ${protein}g protein. Protein target: ${target.protein_g || 'not set'}g.`;
    return `Meal recorded: ~${calories} kcal, ${protein}g protein.`;
  }

  if (scene === 'workout_logged') {
    if (tone === 'cute_strict') return `${prefix}训练已记录，RPE ${facts.rpe || '未填'}。今天别再熬夜拆自己的恢复。`;
    return `Workout recorded. RPE ${facts.rpe || 'not set'}. Keep recovery consistent.`;
  }

  if (scene === 'chat') {
    if (tone === 'cute_strict') return `${prefix}我在。发体重、餐食、训练，或者问今天练什么。`;
    return `${label}: send weight, meal, workout, or ask for today's plan.`;
  }

  return facts.message || 'Done.';
}

module.exports = { render };
