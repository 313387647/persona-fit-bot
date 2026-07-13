const { withDb } = require('../db/db');
const { weekdayName } = require('../utils/date');
const { todayWorkout } = require('../services/workout-service');

function buildContext(date, config) {
  return withDb(db => {
    const todayWeight = db.prepare('SELECT weight_kg FROM weight_logs WHERE date = ? ORDER BY id DESC LIMIT 1').get(date);
    const lastWeight = db.prepare('SELECT date, weight_kg FROM weight_logs ORDER BY date DESC, id DESC LIMIT 1').get();
    const nutrition = db.prepare(`
      SELECT COUNT(*) AS meals,
             COALESCE(SUM(estimated_calories), 0) AS calories,
             COALESCE(SUM(estimated_protein_g), 0) AS protein
      FROM meals WHERE date = ?
    `).get(date);
    const workout = db.prepare('SELECT workout_type, rpe, status FROM workouts WHERE date = ? ORDER BY id DESC LIMIT 1').get(date);
    const recentMealDays = db.prepare("SELECT COUNT(DISTINCT date) AS count FROM meals WHERE date >= date(?, '-1 day') AND date <= ?").get(date, date).count;
    const weekday = weekdayName(date);
    const plannedWorkout = todayWorkout(config, date);
    const workoutType = plannedWorkout.type;
    const targets = config['fitness.goal']?.nutrition_targets || {};
    return {
      date,
      weekday,
      isTrainingDay: Boolean(workoutType),
      workoutType,
      plannedWorkout,
      todayWeight: todayWeight?.weight_kg ?? null,
      lastWeight: lastWeight || null,
      daysSinceWeight: lastWeight ? daysBetween(lastWeight.date, date) : null,
      nutrition,
      workout: workout || null,
      missedWeight: !todayWeight,
      missedMeal: nutrition.meals === 0,
      missedMealsTwoDays: recentMealDays === 0,
      calorieTarget: targets.calories ?? null,
      proteinTarget: targets.protein_g ?? null,
      calorieRemaining: targets.calories == null ? null : Math.round(targets.calories - nutrition.calories),
      proteinRemaining: targets.protein_g == null ? null : Math.round(targets.protein_g - nutrition.protein)
    };
  });
}

function daysBetween(from, to) {
  const start = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  return Math.max(0, Math.round((end - start) / 86400000));
}

module.exports = { buildContext, daysBetween };
