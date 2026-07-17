const { withDb } = require('../db/db');
const weight = require('../services/weight-service');
const meals = require('../services/meal-service');
const workouts = require('../services/workout-service');
const { undoLatest } = require('./undo-service');
const { addDays, localDateTime, formatDateTime, clockOptions } = require('../utils/date');
const memoryControl = require('../memory/memory-control-service');

function execute({ understanding, date, workoutType, config = {} }) {
  const operation = understanding.write_operation;
  if (!operation) return { executed: false, reason: 'no_write_operation' };
  if (operation.type === 'log_weight') return done(operation.type, weight.logWeight({ date, weightKg: operation.weight_kg }));
  if (operation.type === 'log_meal_text') return done(operation.type, meals.logMeal({ date, mealType: understanding.entities.meal_type, items: meals.estimateText(operation.text), note: operation.text }));
  if (operation.type === 'log_meal_image') return done(operation.type, meals.logMeal({ date, mealType: operation.meal_type, source: operation.source, imagePath: operation.image_path, items: operation.items, confidence: operation.confidence, note: operation.note }));
  if (operation.type === 'log_workout') return done(operation.type, workouts.logWorkout({ date, workoutType, exercises: operation.exercises || [], rpe: operation.rpe, notes: operation.text }));
  if (operation.type === 'upsert_checkin') return done(operation.type, upsertCheckin(date, operation.values, config));
  if (operation.type === 'correct_latest_meal') return done(operation.type, correctLatestMeal(date, operation.replacement));
  if (operation.type === 'correct_latest_workout_rpe') return done(operation.type, correctLatestWorkoutRpe(date, operation.rpe));
  if (operation.type === 'undo_latest') return done(operation.type, undoLatest({ date, target: operation.target }));
  if (operation.type === 'create_commitment') return done(operation.type, createCommitment(date, operation, config));
  if (operation.type === 'close_active_commitments') return done(operation.type, closeActiveCommitments(operation.reason, date, config));
  if (operation.type === 'stage_reschedule') return done(operation.type, stageReschedule(date, operation, config));
  if (operation.type === 'confirm_reschedule') return done(operation.type, confirmReschedule(date, config));
  if (operation.type === 'list_memory') return done(operation.type, memoryControl.listMemories(config));
  if (operation.type === 'forget_memory') return done(operation.type, memoryControl.forgetMatching(operation.text, config));
  if (operation.type === 'set_memory_capture') return done(operation.type, memoryControl.setPaused(operation.paused, date, config));
  if (operation.type === 'explain_latest_decision') return done(operation.type, memoryControl.explainLatestDecision());
  return { executed: false, reason: 'confirmation_required_or_unknown' };
}

function done(type, result) { return { executed: true, type, result }; }

function upsertCheckin(date, values, config = {}) {
  const fields = ['sleep_hours', 'energy', 'soreness', 'pain', 'available_minutes', 'work_stress', 'notes'];
  return withDb(db => {
    const current = db.prepare('SELECT * FROM daily_checkins WHERE logical_date = ?').get(date) || {};
    const mapped = { ...values, work_stress: values.work_stress ?? values.work_pressure };
    const next = Object.fromEntries(fields.map(field => [field, mapped[field] ?? current[field] ?? null]));
    db.prepare(`INSERT INTO daily_checkins(logical_date, sleep_hours, energy, soreness, pain, available_minutes, work_stress, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(logical_date) DO UPDATE SET sleep_hours=excluded.sleep_hours, energy=excluded.energy, soreness=excluded.soreness, pain=excluded.pain, available_minutes=excluded.available_minutes, work_stress=excluded.work_stress, notes=excluded.notes, updated_at=excluded.updated_at`).run(date, next.sleep_hours, next.energy, next.soreness, next.pain, next.available_minutes, next.work_stress, next.notes, formatDateTime(new Date(), config));
    return { ...next, work_pressure: next.work_stress };
  });
}

function correctLatestMeal(date, replacement) {
  return withDb(db => {
    const meal = db.prepare('SELECT id FROM meals WHERE date = ? ORDER BY id DESC LIMIT 1').get(date);
    if (!meal) return { corrected: false, reason: 'no_meal_today' };
    const item = meals.estimateReplacement(replacement);
    db.transaction(() => {
      db.prepare('UPDATE meal_items SET name = ?, estimated_amount = ?, estimated_calories = ?, estimated_protein_g = ?, estimated_carbs_g = ?, estimated_fat_g = ? WHERE id = (SELECT id FROM meal_items WHERE meal_id = ? ORDER BY id DESC LIMIT 1)').run(item.name, item.estimated_amount, item.estimated_calories, item.estimated_protein_g, item.estimated_carbs_g, item.estimated_fat_g, meal.id);
      meals.recalculateMealTotals(db, meal.id);
      db.prepare("UPDATE meals SET note = COALESCE(note, '') || ? WHERE id = ?").run(` [corrected: ${replacement}]`, meal.id);
    })();
    return { corrected: true, mealId: meal.id, replacement, daily: meals.getDailyNutrition(date) };
  });
}

function createCommitment(date, operation, config = {}) {
  const targetDate = operation.target_date || date;
  const dueAt = operation.due_at || localDateTime(targetDate, operation.commitment_type === 'weight' ? 7 : 18, 30);
  const now = formatDateTime(new Date(), config);
  const timeZone = clockOptions(config).timeZone;
  return withDb(db => {
    const row = db.prepare(`INSERT INTO commitments(commitment_type, target_date, due_at, payload_json, next_followup_at, scope, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'target_date', ?, ?)`)
      .run(operation.commitment_type, targetDate, dueAt, JSON.stringify({ text: operation.text, due_at: dueAt, time_zone: timeZone }), dueAt, now, now);
    return { commitmentId: row.lastInsertRowid, targetDate, dueAt };
  });
}

function correctLatestWorkoutRpe(date, rpe) {
  return withDb(db => {
    const workout = db.prepare('SELECT id FROM workouts WHERE date = ? ORDER BY id DESC LIMIT 1').get(date);
    if (!workout) return { corrected: false, reason: 'no_workout_today' };
    db.prepare('UPDATE workouts SET rpe = ? WHERE id = ?').run(rpe, workout.id);
    return { corrected: true, workoutId: workout.id, rpe };
  });
}

function closeActiveCommitments(reason, date, config = {}) {
  const [hour, minute] = clockOptions(config).logicalDayStart.split(':').map(Number);
  const expiresAt = localDateTime(addDays(date, 1), hour, minute);
  const now = formatDateTime(new Date(), config);
  return withDb(db => {
    const result = db.prepare("UPDATE commitments SET status = 'closed', refusal_reason = ?, expires_at = ?, updated_at = ? WHERE status = 'active' AND commitment_type = 'workout' AND target_date = ?").run(reason, expiresAt, now, date);
    if (!result.changes) db.prepare("INSERT INTO commitments(commitment_type, target_date, payload_json, status, refusal_reason, scope, expires_at, created_at, updated_at) VALUES ('workout', ?, '{}', 'closed', ?, 'target_date', ?, ?, ?)").run(date, reason, expiresAt, now, now);
    return { closed: Math.max(1, result.changes), targetDate: date, expiresAt };
  });
}

function stageReschedule(date, operation, config) {
  const sourcePlan = workouts.todayWorkout(config, date);
  if (!sourcePlan.type) return { staged: false, reason: 'no_training_today' };
  if (operation.target_date === date) return { staged: false, reason: 'same_day' };
  return withDb(db => {
    const id = db.transaction(() => {
      db.prepare("DELETE FROM plan_adjustments WHERE from_date = ? AND adjustment_type = 'reschedule' AND confirmation_status = 'pending'").run(date);
      return db.prepare(`INSERT INTO plan_adjustments(logical_date, from_date, to_date, workout_type, adjustment_type, reason, original_plan_json, new_plan_json, confirmation_status) VALUES (?, ?, ?, ?, 'reschedule', ?, ?, ?, 'pending')`).run(date, date, operation.target_date, sourcePlan.type, operation.requested_text, JSON.stringify(sourcePlan), JSON.stringify({ from_date: date, to_date: operation.target_date, workout_type: sourcePlan.type })).lastInsertRowid;
    })();
    return { adjustmentId: id, staged: true, fromDate: date, toDate: operation.target_date, workoutType: sourcePlan.type };
  });
}

function confirmReschedule(date, config) {
  return withDb(db => {
    const pending = db.prepare("SELECT * FROM plan_adjustments WHERE from_date = ? AND adjustment_type = 'reschedule' AND confirmation_status = 'pending' ORDER BY id DESC LIMIT 1").get(date);
    if (!pending) return { confirmed: false, reason: 'no_pending_reschedule' };
    // Resolve the real target-day plan, including earlier confirmed reschedules.
    const targetPlan = workouts.todayWorkout(config, pending.to_date);
    if (targetPlan.type) return { confirmed: false, reason: 'target_has_training', targetDate: pending.to_date, workoutType: targetPlan.type };
    db.prepare("UPDATE plan_adjustments SET confirmation_status = 'confirmed', confirmed_at = ? WHERE id = ?").run(formatDateTime(new Date(), config), pending.id);
    return { adjustmentId: pending.id, confirmed: true, fromDate: pending.from_date, toDate: pending.to_date, workoutType: pending.workout_type };
  });
}

module.exports = { execute, upsertCheckin, correctLatestMeal, correctLatestWorkoutRpe, closeActiveCommitments, stageReschedule, confirmReschedule };
