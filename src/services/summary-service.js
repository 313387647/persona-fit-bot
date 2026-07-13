const { withDb } = require('../db/db');
const { weekdayName } = require('../utils/date');

function dailySummary(date, config) {
  return withDb(db => {
    const weight = db.prepare('SELECT weight_kg FROM weight_logs WHERE date = ? ORDER BY id DESC LIMIT 1').get(date);
    const nutrition = db.prepare(`
      SELECT COALESCE(SUM(estimated_calories), 0) AS calories,
             COALESCE(SUM(estimated_protein_g), 0) AS protein,
             COUNT(*) AS meals
      FROM meals WHERE date = ?
    `).get(date);
    const workout = db.prepare('SELECT workout_type, rpe FROM workouts WHERE date = ? ORDER BY id DESC LIMIT 1').get(date);
    const targets = config['fitness.goal'].nutrition_targets || {};
    const planned = config['fitness.goal']?.training?.weekly_plan?.[weekdayName(date)] || null;
    const result = {
      date,
      weight_kg: weight?.weight_kg ?? null,
      calories: nutrition.calories,
      protein: nutrition.protein,
      meals: nutrition.meals,
      workout: workout || null,
      planned_workout: planned,
      calorie_target: targets.calories,
      protein_target_g: targets.protein_g
    };
    return { ...result, ...outcomeSummary(result) };
  });
}

function gradeDay(summary) {
  const missing = [];
  if (summary.weight_kg == null) missing.push('体重');
  if (!summary.meals) missing.push('饮食');
  if (summary.planned_workout && !summary.workout) missing.push('训练');
  if (missing.length >= 2) return { score: '待补', score_value: null, missing, praise: '至少今天还没结束，现在补记录仍然算数。', improvement: `先补：${missing.join('、')}。` };

  let score = 45;
  if (summary.weight_kg != null) score += 10;
  if (summary.meals) score += 10;
  const calorieDiff = summary.calorie_target == null ? null : Math.abs(summary.calories - summary.calorie_target);
  if (calorieDiff != null && calorieDiff <= 100) score += 15;
  else if (calorieDiff != null && calorieDiff <= 250) score += 8;
  const proteinDiff = summary.protein_target_g == null ? null : summary.protein_target_g - summary.protein;
  if (proteinDiff != null && proteinDiff <= 10) score += 15;
  else if (proteinDiff != null && proteinDiff <= 30) score += 8;
  if (!summary.planned_workout || summary.workout) score += 5;
  score = Math.min(100, score);
  const grade = score >= 90 ? 'A+' : score >= 80 ? 'A' : score >= 70 ? 'B' : score >= 60 ? 'C' : 'D';
  const praise = summary.workout ? '训练完成，这条线没断。' : summary.protein >= (summary.protein_target_g || Infinity) ? '蛋白达标，执行很稳。' : '愿意记录，已经比逃避有效。';
  let improvement = '明天继续先蛋白后主食，别靠意志力硬顶。';
  if (proteinDiff != null && proteinDiff > 20) improvement = `蛋白还差约 ${Math.round(proteinDiff)}g，明天第一餐先补足。`;
  else if (calorieDiff != null && summary.calories > summary.calorie_target + 200) improvement = '明天把高热量零食收住，正餐不用极端节食。';
  else if (summary.planned_workout && !summary.workout) improvement = '明天做降级版也行，但别让训练连续断线。';
  return { score: grade, score_value: score, missing, praise, improvement };
}

function outcomeSummary(summary) {
  const missing = [];
  if (summary.weight_kg == null) missing.push('体重');
  if (!summary.meals) missing.push('饮食');
  if (summary.planned_workout && !summary.workout) missing.push('训练');
  const proteinGap = summary.protein_target_g == null ? null : Math.max(0, Math.round(summary.protein_target_g - summary.protein));
  const calorieHigh = summary.calorie_target != null && summary.calories > summary.calorie_target + 200;
  const today_outcome = summary.workout ? '完成了训练，执行链没有断。' : summary.meals ? '饮食已有记录，今天仍在掌控中。' : '今天还可以从一件小事重新开始。';
  const biggest_issue = missing.length ? `缺少：${missing.join('、')}。` : proteinGap > 20 ? `蛋白还差约 ${proteinGap}g。` : calorieHigh ? '热量偏高，明天不需要极端补偿。' : '没有明显短板，保持节奏即可。';
  const next_step = missing.includes('训练') ? '明天做短版也行，先把出勤接上。' : proteinGap > 20 ? '下一餐优先补一份高蛋白食物。' : missing.length ? `先补一项：${missing[0]}。` : '按原计划休息或训练，不需要额外加码。';
  return { missing, today_outcome, biggest_issue, next_step };
}

function weeklySummary(weekStart, config) {
  return withDb(db => {
    const weights = db.prepare("SELECT date, weight_kg FROM weight_logs WHERE date >= ? AND date < date(?, '+7 days') ORDER BY date, id").all(weekStart, weekStart);
    const nutrition = db.prepare(`
      SELECT COUNT(DISTINCT date) AS days,
             COALESCE(SUM(estimated_calories), 0) AS calories,
             COALESCE(SUM(estimated_protein_g), 0) AS protein
      FROM meals WHERE date >= ? AND date < date(?, '+7 days')
    `).get(weekStart, weekStart);
    const workouts = db.prepare("SELECT COUNT(*) AS count FROM workouts WHERE date >= ? AND date < date(?, '+7 days')").get(weekStart, weekStart).count;
    const first = weights[0]?.weight_kg ?? null;
    const last = weights[weights.length - 1]?.weight_kg ?? null;
    const days = nutrition.days || 0;
    return {
      weekStart,
      weightChange: first == null || last == null ? null : Number((last - first).toFixed(1)),
      weightLogs: weights.length,
      workoutCount: workouts,
      plannedWorkouts: config['fitness.goal']?.training?.days?.length || 0,
      daysWithMeals: days,
      averageCalories: days ? Math.round(nutrition.calories / days) : 0,
      averageProtein: days ? Math.round(nutrition.protein / days) : 0,
      calorieTarget: config['fitness.goal']?.nutrition_targets?.calories ?? null,
      proteinTarget: config['fitness.goal']?.nutrition_targets?.protein_g ?? null
    };
  });
}

function weekStartFor(date) {
  const value = new Date(`${date}T12:00:00`);
  const offset = (value.getDay() + 6) % 7;
  value.setDate(value.getDate() - offset);
  return value.toISOString().slice(0, 10);
}

function databaseSummary() {
  return withDb(db => ({
    latest_weight: db.prepare('SELECT date, weight_kg FROM weight_logs ORDER BY date DESC, id DESC LIMIT 1').get() || null,
    meals: db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(estimated_calories),0) AS calories, COALESCE(SUM(estimated_protein_g),0) AS protein FROM meals').get(),
    workouts: db.prepare('SELECT COUNT(*) AS count FROM workouts').get().count,
    reminders: db.prepare('SELECT COUNT(*) AS count FROM reminder_logs').get().count,
    chat_events: db.prepare('SELECT COUNT(*) AS count FROM chat_events').get().count
  }));
}

module.exports = { dailySummary, gradeDay, outcomeSummary, weeklySummary, weekStartFor, databaseSummary };
