const { withDb } = require('../db/db');
const weight = require('../services/weight-service');
const meals = require('../services/meal-service');
const workouts = require('../services/workout-service');
const { undoLatest } = require('./undo-service');

function execute({ understanding, date, workoutType, config = {} }) {
  const operation = understanding.write_operation;
  if (!operation) return { executed: false, reason: 'no_write_operation' };
  if (operation.type === 'log_weight') return { executed: true, type: operation.type, result: weight.logWeight({ date, weightKg: operation.weight_kg }) };
  if (operation.type === 'log_meal_text') return { executed: true, type: operation.type, result: meals.logMeal({ date, mealType: understanding.entities.meal_type, items: meals.estimateText(operation.text), note: operation.text }) };
  if (operation.type === 'log_workout') return { executed: true, type: operation.type, result: workouts.logWorkout({ date, workoutType, exercises: [], rpe: operation.rpe, notes: operation.text }) };
  if (operation.type === 'upsert_checkin') return { executed: true, type: operation.type, result: upsertCheckin(date, operation.values) };
  if (operation.type === 'correct_latest_meal') return { executed: true, type: operation.type, result: correctLatestMeal(date, operation.replacement) };
  if (operation.type === 'correct_latest_workout_rpe') return { executed: true, type: operation.type, result: correctLatestWorkoutRpe(date, operation.rpe) };
  if (operation.type === 'undo_latest') return { executed: true, type: operation.type, result: undoLatest({ date, target: operation.target }) };
  if (operation.type === 'create_commitment') return { executed: true, type: operation.type, result: createCommitment(date, operation) };
  if (operation.type === 'close_active_commitments') return { executed: true, type: operation.type, result: closeActiveCommitments(operation.reason) };
  if (operation.type === 'confirm_reschedule') return { executed: true, type: operation.type, result: confirmReschedule(date, config) };
  return { executed: false, reason: 'confirmation_required_or_unknown' };
}
function upsertCheckin(date, values) { const fields = ['sleep_hours', 'energy', 'soreness', 'pain', 'available_minutes', 'work_stress', 'notes']; return withDb(db => { const current = db.prepare('SELECT * FROM daily_checkins WHERE logical_date = ?').get(date) || {}; const mapped = { ...values, work_stress: values.work_stress ?? values.work_pressure }; const next = Object.fromEntries(fields.map(field => [field, mapped[field] ?? current[field] ?? null])); db.prepare(`INSERT INTO daily_checkins(logical_date, sleep_hours, energy, soreness, pain, available_minutes, work_stress, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now','localtime')) ON CONFLICT(logical_date) DO UPDATE SET sleep_hours=excluded.sleep_hours, energy=excluded.energy, soreness=excluded.soreness, pain=excluded.pain, available_minutes=excluded.available_minutes, work_stress=excluded.work_stress, notes=excluded.notes, updated_at=excluded.updated_at`).run(date, next.sleep_hours, next.energy, next.soreness, next.pain, next.available_minutes, next.work_stress, next.notes); return { ...next, work_pressure: next.work_stress }; }); }
function correctLatestMeal(date, replacement) { return withDb(db => { const meal = db.prepare('SELECT id FROM meals WHERE date = ? ORDER BY id DESC LIMIT 1').get(date); if (!meal) return { corrected: false, reason: 'no_meal_today' }; db.prepare('UPDATE meal_items SET name = ? WHERE id = (SELECT id FROM meal_items WHERE meal_id = ? ORDER BY id DESC LIMIT 1)').run(replacement, meal.id); db.prepare('UPDATE meals SET note = COALESCE(note, \'\') || ? WHERE id = ?').run(` [corrected: ${replacement}]`, meal.id); return { corrected: true, mealId: meal.id, replacement }; }); }
function createCommitment(date, operation) { return withDb(db => { const row = db.prepare(`INSERT INTO commitments(commitment_type, target_date, payload_json, next_followup_at) VALUES (?, ?, ?, datetime('now','localtime'))`).run(operation.commitment_type, date, JSON.stringify({ text: operation.text })); return { commitmentId: row.lastInsertRowid }; }); }
function correctLatestWorkoutRpe(date, rpe) { return withDb(db => { const workout = db.prepare('SELECT id FROM workouts WHERE date = ? ORDER BY id DESC LIMIT 1').get(date); if (!workout) return { corrected: false, reason: 'no_workout_today' }; db.prepare('UPDATE workouts SET rpe = ? WHERE id = ?').run(rpe, workout.id); return { corrected: true, workoutId: workout.id, rpe }; }); }
function closeActiveCommitments(reason) { return withDb(db => { const result = db.prepare("UPDATE commitments SET status = 'closed', refusal_reason = ?, updated_at = datetime('now','localtime') WHERE status = 'active'").run(reason); return { closed: result.changes }; }); }
function confirmReschedule(date, config) { const original = config['fitness.goal']?.training?.weekly_plan || {}; return withDb(db => { const row = db.prepare(`INSERT INTO plan_adjustments(logical_date, adjustment_type, reason, original_plan_json, new_plan_json, confirmation_status, confirmed_at) VALUES (?, 'reschedule', 'user confirmed reschedule', ?, ?, 'confirmed', datetime('now','localtime'))`).run(date, JSON.stringify(original), JSON.stringify({ ...original, rescheduled_from: date })); return { adjustmentId: row.lastInsertRowid, confirmed: true }; }); }
module.exports = { execute, upsertCheckin, correctLatestMeal, correctLatestWorkoutRpe, closeActiveCommitments, confirmReschedule };
