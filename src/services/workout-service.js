const { withDb } = require('../db/db');
const { weekdayName } = require('../utils/date');

function todayWorkout(config, date) {
  const adjusted = withDb(db => {
    // A later confirmed adjustment supersedes an earlier one. This keeps chained
    // reschedules truthful when an original plan leaves a day and another plan enters it.
    return db.prepare(`SELECT id, workout_type, from_date, to_date,
      CASE WHEN from_date = ? THEN 'outgoing' ELSE 'incoming' END AS direction
      FROM plan_adjustments
      WHERE adjustment_type = 'reschedule' AND confirmation_status = 'confirmed'
        AND (from_date = ? OR to_date = ?)
      ORDER BY id DESC LIMIT 1`).get(date, date, date) || null;
  });
  if (adjusted?.direction === 'outgoing') return { type: null, exercises: [], status: 'rescheduled', rescheduled_to: adjusted.to_date };
  if (adjusted?.direction === 'incoming') return { type: adjusted.workout_type, exercises: config['fitness.goal'].training.workouts[adjusted.workout_type] || [], status: 'rescheduled_in', rescheduled_from: adjusted.from_date };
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
      let setCount = 0;
      for (const exercise of exercises) {
        const reps = exercise.reps?.length ? exercise.reps : [null];
        reps.forEach((rep, index) => { stmt.run(row.lastInsertRowid, exercise.name, exercise.weight ?? null, rep, index + 1); setCount += 1; });
      }
      return { workoutId: row.lastInsertRowid, setCount, exercises: summarizeExercises(exercises), progress: progressForWorkout(db, row.lastInsertRowid) };
    });
    return { ...tx(), workoutType: workoutType || 'workout', rpe };
  });
}

function summarizeExercises(exercises) {
  return exercises.filter(exercise => exercise.reps?.length).map(exercise => ({ name: exercise.name, weight: exercise.weight ?? null, reps: exercise.reps }));
}

function progressForWorkout(db, workoutId) {
  const current = db.prepare(`SELECT es.exercise_name, es.weight, es.reps, w.date
    FROM exercise_sets es JOIN workouts w ON w.id = es.workout_id WHERE es.workout_id = ? ORDER BY es.exercise_name, es.set_index`).all(workoutId);
  const groups = groupByExercise(current);
  return Object.entries(groups).map(([name, sets]) => {
    const priorWorkout = db.prepare(`SELECT w.id FROM workouts w JOIN exercise_sets es ON es.workout_id = w.id
      WHERE es.exercise_name = ? AND (w.date < ? OR (w.date = ? AND w.id < ?))
      GROUP BY w.id ORDER BY w.date DESC, w.id DESC LIMIT 1`).get(name, sets[0].date, sets[0].date, workoutId);
    const previous = priorWorkout ? db.prepare('SELECT weight, reps FROM exercise_sets WHERE workout_id = ? AND exercise_name = ? ORDER BY set_index').all(priorWorkout.id, name) : [];
    return compareExercise(name, sets, previous);
  });
}

function groupByExercise(rows) { return rows.reduce((out, row) => { (out[row.exercise_name] ||= []).push(row); return out; }, {}); }
function compareExercise(name, current, previous) {
  const summary = sets => ({ maxWeight: Math.max(...sets.map(set => Number(set.weight)).filter(Number.isFinite), 0), totalReps: sets.reduce((sum, set) => sum + Number(set.reps || 0), 0), sets: sets.length });
  const now = summary(current); const before = previous.length ? summary(previous) : null;
  let status = 'first_record';
  if (before) {
    if (now.maxWeight > before.maxWeight) status = 'added_weight';
    else if (now.maxWeight === before.maxWeight && now.totalReps > before.totalReps) status = 'added_reps';
    else if (now.maxWeight < before.maxWeight || now.totalReps < before.totalReps) status = 'reduced_load';
    else status = 'matched';
  }
  return { name, status, current: now, previous: before };
}

module.exports = { todayWorkout, workoutCard, logWorkout, progressForWorkout };
