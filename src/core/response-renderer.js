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
  const context = facts.context || {};
  const summary = facts.summary || {};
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
    date: context.date || summary.date || '',
    weekday: weekdayZh(context.weekday),
    workoutType: context.workoutType || '',
    trainingStatus: context.isTrainingDay ? `今天是 ${context.workoutType} 训练日。` : '今天是休息日，走路和恢复也算任务。',
    weightPrompt: context.missedWeight ? '起床后上秤，把数字发给我。' : `今天体重已记录：${context.todayWeight}kg。`,
    mealPrompt: context.missedMeal ? '今天还没有饮食记录，第一餐记得先报给我。' : `今天已记录 ${context.nutrition?.meals || 0} 餐。`,
    lazyAction: context.isTrainingDay ? `先去健身房，完成 ${context.workoutType} 的前三个动作就算赢。` : '今天不硬加力量训练，出去走 20 分钟，把恢复做好。',
    missingData: missingData(context),
    eventLabel: eventLabel(facts.eventType),
    summaryWeight: summary.weight_kg == null ? '未记录' : `${summary.weight_kg}kg`,
    summaryCalories: Math.round(summary.calories || 0),
    summaryProtein: Math.round(summary.protein || 0),
    summaryWorkout: summary.workout ? `${summary.workout.workout_type || '已完成'}，RPE ${summary.workout.rpe || '未填'}` : summary.planned_workout ? `未完成 ${summary.planned_workout}` : '休息日',
    todayOutcome: summary.today_outcome || '',
    biggestIssue: summary.biggest_issue || '',
    nextStep: summary.next_step || '',
    weekStart: summary.weekStart || '',
    weeklyWeight: weeklyWeight(summary.weightChange, summary.weightLogs),
    weeklyWorkout: `${summary.workoutCount || 0} / ${summary.plannedWorkouts || 0} 次`,
    weeklyNutrition: summary.daysWithMeals ? `日均 ${summary.averageCalories} kcal，蛋白 ${summary.averageProtein}g` : '没有足够饮食记录',
    weeklyNext: weeklyNext(summary),
    weightTrend: weightTrend(hasDelta ? delta : null),
    weightNextAction: '先喝点水，下一餐继续记，我来帮你看趋势。',
    proteinStatus: proteinStatus(dailyProtein, targets.protein_g),
    recoveryNudge: recoveryNudge(facts.rpe),
    isMock: facts.confidence === 'mock' ? '测试模拟识别，别当成真实看图结论。' : ''
  };
}

function weekdayZh(weekday) {
  const map = { Sunday: '周日', Monday: '周一', Tuesday: '周二', Wednesday: '周三', Thursday: '周四', Friday: '周五', Saturday: '周六' };
  return map[weekday] || weekday || '';
}

function missingData(context) {
  const missing = [];
  if (context.missedWeight) missing.push('体重');
  if (context.missedMeal) missing.push('饮食');
  if (context.isTrainingDay && !context.workout) missing.push('训练');
  return missing.length ? `还缺：${missing.join('、')}。` : '今天的数据已经齐了。';
}

function eventLabel(eventType) {
  const labels = { morning_checkin: '早安提醒', lunch: '午餐提醒', pre_workout: '训前提醒', training_card: '训练卡', evening_summary: '晚间总结', weekly_summary: '周总结' };
  return labels[eventType] || eventType || '提醒';
}

function weeklyWeight(change, logs) {
  if (!logs || change == null) return '记录不足，先建立本周基线';
  if (change < 0) return `下降 ${Math.abs(change).toFixed(1)}kg`;
  if (change > 0) return `上升 ${change.toFixed(1)}kg`;
  return '基本持平';
}

function weeklyNext(summary) {
  if (!summary.daysWithMeals) return '下周先把每天至少一餐记下来。';
  if ((summary.averageProtein || 0) < (summary.proteinTarget || 0) - 20) return '下周把蛋白拆到每一餐，不要晚上临时补作业。';
  if ((summary.workoutCount || 0) < (summary.plannedWorkouts || 0)) return '下周优先守住训练出勤，状态差就做降级版。';
  return '下周保持节奏，不需要突然加码。';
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
  if (scene === 'morning_checkin') return `${label}: ${view.weightPrompt} ${view.trainingStatus}`;
  if (scene === 'lunch') return `${label}: eating window is open. Record lunch.`;
  if (scene === 'pre_workout') return `${label}: training check-in. ${view.trainingStatus}`;
  if (scene === 'evening_summary') return `${label}: ${view.date}, score ${view.score}. ${view.missingData}`;
  if (scene === 'weekly_summary') return `${label}: week ${view.weekStart}, workouts ${view.weeklyWorkout}.`;
  if (scene === 'reminder_duplicate') return `${label}: ${view.eventLabel} already sent.`;
  if (scene === 'rest_day') return `${label}: rest day, training reminder skipped.`;
  if (scene === 'user_lazy') return `${label}: start with the smallest version of the workout. Show up first.`;
  if (scene === 'user_anxious') return `${label}: pause, breathe, and give me one concrete thing we can handle next.`;
  if (scene === 'casual_greeting' || scene === 'chat') return `${label}: send weight, meal, workout, or ask for today's plan.`;
  return 'Done.';
}

module.exports = { render, buildViewModel, chooseVariant, interpolate, formatLines };
