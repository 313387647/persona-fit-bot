const { withDb } = require('../db/db');

const estimates = [
  { re: /beef|牛肉/, name: 'beef', cal: 280, pro: 28, carbs: 0, fat: 17 },
  { re: /chicken|鸡/, name: 'chicken meal', cal: 550, pro: 35, carbs: 45, fat: 22 },
  { re: /rice|饭/, name: 'rice', cal: 280, pro: 6, carbs: 60, fat: 1 },
  { re: /latte|拿铁/, name: 'latte', cal: 120, pro: 7, carbs: 12, fat: 4 },
  { re: /egg|蛋/, name: 'egg', cal: 80, pro: 7, carbs: 1, fat: 5 }
];

function estimateText(text) {
  const items = estimates.filter(entry => entry.re.test(text)).map(entry => normalizeItem({
    name: entry.name,
    estimated_amount: '1 serving',
    estimated_calories: entry.cal,
    estimated_protein_g: entry.pro,
    estimated_carbs_g: entry.carbs,
    estimated_fat_g: entry.fat
  }));
  return items.length ? items : [normalizeItem({
    name: text.slice(0, 40) || 'meal',
    estimated_amount: 'estimated serving',
    estimated_calories: 500,
    estimated_protein_g: 25,
    estimated_carbs_g: 50,
    estimated_fat_g: 18
  })];
}

function inferMealType(text = '') {
  return /dinner|晚饭|晚餐|夜宵/i.test(String(text)) ? 'dinner' : 'lunch';
}

function logMeal({ date, mealType, source = 'text', imagePath = null, items, confidence = 'estimated', note }) {
  const normalizedItems = (items || []).map(normalizeItem);
  if (!normalizedItems.length) throw new Error('Meal must include at least one item.');
  const totals = sumItems(normalizedItems);
  return withDb(db => {
    const tx = db.transaction(() => {
      const meal = db.prepare(`
        INSERT INTO meals(date, meal_type, source, image_path, estimated_calories, estimated_protein_g, estimated_carbs_g, estimated_fat_g, confidence, note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(date, mealType || 'lunch', source, imagePath, totals.calories, totals.protein, totals.carbs, totals.fat, confidence, note || null);
      const statement = db.prepare(`
        INSERT INTO meal_items(meal_id, name, estimated_amount, estimated_calories, estimated_protein_g, estimated_carbs_g, estimated_fat_g)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const current of normalizedItems) {
        statement.run(meal.lastInsertRowid, current.name, current.estimated_amount, current.estimated_calories, current.estimated_protein_g, current.estimated_carbs_g, current.estimated_fat_g);
      }
      return meal.lastInsertRowid;
    });
    const mealId = tx();
    return { mealId, source, confidence, totals, daily: getDailyNutrition(date) };
  });
}

function getDailyNutrition(date) {
  return withDb(db => db.prepare(`
    SELECT COALESCE(SUM(estimated_calories), 0) AS calories,
           COALESCE(SUM(estimated_protein_g), 0) AS protein,
           COALESCE(SUM(estimated_carbs_g), 0) AS carbs,
           COALESCE(SUM(estimated_fat_g), 0) AS fat
    FROM meals WHERE date = ?
  `).get(date));
}

function estimateReplacement(text) {
  const name = String(text || 'meal item');
  if (/牛肉饭|beef rice/i.test(name)) return normalizeItem({ name, estimated_amount: '1 serving', estimated_calories: 650, estimated_protein_g: 32, estimated_carbs_g: 75, estimated_fat_g: 22 });
  if (/鸡腿饭|鸡肉饭|chicken rice/i.test(name)) return normalizeItem({ name, estimated_amount: '1 serving', estimated_calories: 720, estimated_protein_g: 38, estimated_carbs_g: 78, estimated_fat_g: 26 });
  return estimateText(name)[0];
}

function recalculateMealTotals(db, mealId) {
  const totals = db.prepare(`SELECT COALESCE(SUM(estimated_calories), 0) AS calories, COALESCE(SUM(estimated_protein_g), 0) AS protein, COALESCE(SUM(estimated_carbs_g), 0) AS carbs, COALESCE(SUM(estimated_fat_g), 0) AS fat FROM meal_items WHERE meal_id = ?`).get(mealId);
  db.prepare('UPDATE meals SET estimated_calories = ?, estimated_protein_g = ?, estimated_carbs_g = ?, estimated_fat_g = ? WHERE id = ?').run(totals.calories, totals.protein, totals.carbs, totals.fat, mealId);
  return totals;
}

function normalizeItem(item) {
  return {
    name: String(item.name || 'meal item'),
    estimated_amount: item.estimated_amount || null,
    estimated_calories: number(item.estimated_calories),
    estimated_protein_g: number(item.estimated_protein_g),
    estimated_carbs_g: number(item.estimated_carbs_g),
    estimated_fat_g: number(item.estimated_fat_g)
  };
}

function sumItems(items) {
  return items.reduce((totals, current) => ({
    calories: totals.calories + current.estimated_calories,
    protein: totals.protein + current.estimated_protein_g,
    carbs: totals.carbs + current.estimated_carbs_g,
    fat: totals.fat + current.estimated_fat_g
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
}

function number(value) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

module.exports = { estimateText, inferMealType, logMeal, getDailyNutrition, estimateReplacement, recalculateMealTotals, normalizeItem, sumItems };
