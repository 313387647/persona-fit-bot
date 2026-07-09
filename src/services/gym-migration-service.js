const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { rootPath } = require('../utils/paths');
const { withDb } = require('../db/db');

function resolveSource(source) {
  if (!source) throw new Error('Missing --source <path-to-gym_coach.db>.');
  const resolved = path.isAbsolute(source) ? source : path.resolve(rootPath(), source);
  if (!fs.existsSync(resolved)) throw new Error(`GYM database not found: ${resolved}`);
  return resolved;
}

function openSource(source) {
  return new Database(resolveSource(source), { readonly: true, fileMustExist: true });
}

function previewGymMigration(source) {
  const sourceDb = openSource(source);
  try {
    assertGymTables(sourceDb);
    const mealGroups = sourceDb.prepare('SELECT logical_date, meal_type, COUNT(*) AS items, SUM(calories) AS calories, SUM(protein_g) AS protein FROM meals GROUP BY logical_date, meal_type').all();
    return {
      source: resolveSource(source),
      weights: count(sourceDb, 'weight_logs'),
      meal_groups: mealGroups.length,
      meal_items: count(sourceDb, 'meals'),
      workouts: count(sourceDb, 'workouts'),
      exercise_sets: count(sourceDb, 'exercise_sets')
    };
  } finally {
    sourceDb.close();
  }
}

function migrateGym(source, { confirmed = false } = {}) {
  const preview = previewGymMigration(source);
  if (!confirmed) return { preview: true, ...preview };

  const sourceDb = openSource(source);
  try {
    const weights = sourceDb.prepare('SELECT * FROM weight_logs ORDER BY logical_date, id').all();
    const meals = sourceDb.prepare('SELECT * FROM meals ORDER BY logical_date, meal_type, id').all();
    const workouts = sourceDb.prepare('SELECT * FROM workouts ORDER BY logical_date, id').all();
    const sets = sourceDb.prepare('SELECT * FROM exercise_sets ORDER BY workout_id, set_number, id').all();

    const result = withDb(targetDb => {
      const tx = targetDb.transaction(() => {
        const weightCount = migrateWeights(targetDb, weights);
        const mealResult = migrateMeals(targetDb, meals);
        const workoutResult = migrateWorkouts(targetDb, workouts, sets);
        targetDb.prepare('INSERT OR REPLACE INTO app_meta(key, value) VALUES (?, ?)').run('last_gym_migration_at', new Date().toISOString());
        targetDb.prepare('INSERT OR REPLACE INTO app_meta(key, value) VALUES (?, ?)').run('last_gym_migration_source', preview.source);
        return { weights: weightCount, ...mealResult, ...workoutResult };
      });
      return tx();
    });

    return { imported: true, source: preview.source, ...result };
  } finally {
    sourceDb.close();
  }
}

function migrateWeights(db, rows) {
  const stmt = db.prepare('INSERT INTO weight_logs(date, weight_kg, note, created_at) VALUES (?, ?, ?, ?)');
  for (const row of rows) stmt.run(row.logical_date, row.weight_kg, 'migrated from GYM', safeCreatedAt(row.recorded_at));
  return rows.length;
}

function migrateMeals(db, rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.logical_date}::${row.meal_type}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const mealStmt = db.prepare(`
    INSERT INTO meals(date, meal_type, source, image_path, estimated_calories, estimated_protein_g, estimated_carbs_g, estimated_fat_g, confidence, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const itemStmt = db.prepare(`
    INSERT INTO meal_items(meal_id, name, estimated_amount, estimated_calories, estimated_protein_g, estimated_carbs_g, estimated_fat_g)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  let mealCount = 0;
  let itemCount = 0;
  for (const items of groups.values()) {
    const first = items[0];
    const totals = items.reduce((acc, item) => {
      acc.calories += Number(item.calories || 0);
      acc.protein += Number(item.protein_g || 0);
      acc.carbs += Number(item.carbs_g || 0);
      acc.fat += Number(item.fat_g || 0);
      return acc;
    }, { calories: 0, protein: 0, carbs: 0, fat: 0 });
    const meal = mealStmt.run(first.logical_date, first.meal_type, 'gym_migration', null, totals.calories, totals.protein, totals.carbs, totals.fat, 'estimated', 'migrated from GYM', safeCreatedAt(first.recorded_at));
    mealCount++;
    for (const item of items) {
      itemStmt.run(meal.lastInsertRowid, item.item_name, item.amount || null, item.calories || 0, item.protein_g || 0, item.carbs_g ?? null, item.fat_g ?? null);
      itemCount++;
    }
  }
  return { meals: mealCount, meal_items: itemCount };
}

function migrateWorkouts(db, workouts, sets) {
  const workoutStmt = db.prepare(`
    INSERT INTO workouts(date, workout_type, status, rpe, duration_min, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const setStmt = db.prepare(`
    INSERT INTO exercise_sets(workout_id, exercise_name, weight, reps, set_index, note)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const setGroups = new Map();
  for (const set of sets) {
    if (!setGroups.has(set.workout_id)) setGroups.set(set.workout_id, []);
    setGroups.get(set.workout_id).push(set);
  }

  let workoutCount = 0;
  let setCount = 0;
  for (const workout of workouts) {
    const notes = [workout.workout_name, workout.grade ? `grade: ${workout.grade}` : null, workout.notes].filter(Boolean).join(' | ') || null;
    const inserted = workoutStmt.run(workout.logical_date, workout.workout_type, 'done', workout.rpe_score || null, workout.total_duration_min || null, notes, safeCreatedAt(workout.recorded_at));
    workoutCount++;
    for (const set of setGroups.get(workout.id) || []) {
      setStmt.run(inserted.lastInsertRowid, set.exercise_name, set.weight_kg ?? null, set.reps ?? null, set.set_number ?? null, set.notes || null);
      setCount++;
    }
  }
  return { workouts: workoutCount, exercise_sets: setCount };
}


function safeCreatedAt(value) {
  return value || new Date().toISOString();
}

function assertGymTables(db) {
  for (const table of ['weight_logs', 'meals', 'workouts', 'exercise_sets']) {
    const row = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table);
    if (!row) throw new Error(`Source database is missing table: ${table}`);
  }
}

function count(db, table) {
  return db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count;
}

module.exports = { previewGymMigration, migrateGym };

