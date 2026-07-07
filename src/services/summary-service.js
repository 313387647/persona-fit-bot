const { withDb } = require('../db/db');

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
    return {
      date,
      weight_kg: weight?.weight_kg ?? null,
      calories: nutrition.calories,
      protein: nutrition.protein,
      meals: nutrition.meals,
      workout: workout || null,
      calorie_target: targets.calories,
      protein_target_g: targets.protein_g
    };
  });
}

function summaryMessage(date, config) {
  const s = dailySummary(date, config);
  return [
    `Summary ${date}`,
    `Weight: ${s.weight_kg == null ? 'missing' : `${s.weight_kg}kg`}`,
    `Food: ~${Math.round(s.calories)} / ${s.calorie_target || '?'} kcal, protein ${Math.round(s.protein)} / ${s.protein_target_g || '?'}g`,
    `Workout: ${s.workout ? `${s.workout.workout_type || 'done'}, RPE ${s.workout.rpe || 'not set'}` : 'missing'}`
  ].join('\n');
}

module.exports = { dailySummary, summaryMessage };

