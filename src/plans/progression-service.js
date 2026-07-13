const { withDb } = require('../db/db');
const { fullPlan } = require('./plan-service');

function progressionGuidance({ config, date }) {
  const plan = fullPlan(config, date);
  const recommendations = (plan.exercises || []).map(exercise => recommendationForExercise(exercise, date)).filter(Boolean);
  return { recommendations, primary: recommendations[0] || null };
}

function recommendationForExercise(exercise, date) {
  const target = parseTarget(exercise.target);
  if (!target) return null;
  return withDb(db => {
    const workout = db.prepare(`SELECT w.id, w.rpe FROM workouts w JOIN exercise_sets es ON es.workout_id = w.id
      WHERE es.exercise_name = ? AND w.date <= ? GROUP BY w.id ORDER BY w.date DESC, w.id DESC LIMIT 1`).get(exercise.name, date);
    if (!workout) return null;
    const sets = db.prepare('SELECT weight, reps FROM exercise_sets WHERE workout_id = ? AND exercise_name = ? ORDER BY set_index').all(workout.id, exercise.name);
    if (!sets.length) return null;
    const weight = Math.max(...sets.map(set => Number(set.weight)).filter(Number.isFinite), 0) || null;
    const reps = sets.map(set => Number(set.reps)).filter(Number.isFinite);
    const allAtTop = reps.length >= target.sets && reps.slice(0, target.sets).every(rep => rep >= target.max);
    const highRpe = Number(workout.rpe || 0) >= 9;
    const move = highRpe ? 'hold_weight' : allAtTop ? 'increase_small' : 'build_reps';
    return { exercise_name: exercise.name, weight, reps, last_rpe: workout.rpe ?? null, target, move };
  });
}

function parseTarget(target = '') {
  const range = String(target).match(/(\d+)\s*-\s*(\d+)\s*[x×]\s*(\d+)/i);
  if (!range) return null;
  return { min: Number(range[1]), max: Number(range[2]), sets: Number(range[3]) };
}

module.exports = { progressionGuidance, parseTarget };
