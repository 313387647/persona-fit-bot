const { withDb } = require('../db/db');
const { weekdayName } = require('../utils/date');

function todayWorkout(config, date) {
  const adjusted = withDb(db => {
    const outgoing = db.prepare("SELECT to_date FROM plan_adjustments WHERE from_date = ? AND adjustment_type = 'reschedule' AND confirmation_status = 'confirmed' ORDER BY id DESC LIMIT 1").get(date);
    if (outgoing) return { rescheduled: true, toDate: outgoing.to_date };
    return db.prepare("SELECT workout_type, from_date FROM plan_adjustments WHERE to_date = ? AND adjustment_type = 'reschedule' AND confirmation_status = 'confirmed' ORDER BY id DESC LIMIT 1").get(date) || null;
  });
  if (adjusted?.rescheduled) return { type: null, exercises: [], status: 'rescheduled', rescheduled_to: adjusted.toDate };
  if (adjusted?.workout_type) return { type: adjusted.workout_type, exercises: config['fitness.goal'].training.workouts[adjusted.workout_type] || [], status: 'rescheduled_in', rescheduled_from: adjusted.from_date };
  const type = config['fitness.goal'].training.weekly_plan[weekdayName(date)] || null;
  return { type, exercises: type ? config['fitness.goal'].training.workouts[type] || [] : [] };
}

function workoutCard(config, date, fallback = true) {
  let workout = todayWorkout(config, date);
  if (!workout.type && fallback) {
    const names = Object.keys(config['fitness.goal'].training.workouts);
    workout = { type: names[0], exercises: config['fitness.goal'].training.workouts[names[0]] };
  }
  if (!workout.type) return 'No planned workout today.';
  return [
    workout.type,
    ...workout.exercises.map((exercise, index) => `${index + 1}. ${exercise.name} ${exercise.target}`),
  ].join('\n');
}

function logWorkout({ date, workoutType, exercises = [], rpe, notes }) {
  return withDb(db => {
    const tx = db.transaction(() => {
      const row = db.prepare(`
        INSERT INTO workouts(date, workout_type, status, rpe, notes)
        VALUES (?, ?, ?, ?, ?)
      `).run(date, workoutType || 'workout', 'done', rpe || null, notes || null);
      const stmt = db.prepare(`
        INSERT INTO exercise_sets(workout_id, exercise_name, weight, reps, set_index)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const exercise of exercises) {
        const reps = exercise.reps?.length ? exercise.reps : [null];
        reps.forEach((rep, index) => stmt.run(row.lastInsertRowid, exercise.name, exercise.weight || null, rep, index + 1));
      }
      return row.lastInsertRowid;
    });
    return { workoutId: tx(), workoutType: workoutType || 'workout', rpe };
  });
}

module.exports = { todayWorkout, workoutCard, logWorkout };
