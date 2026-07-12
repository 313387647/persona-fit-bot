function analyzeFoodImage({ imagePath, hint = '', config = {} } = {}) {
  if (!imagePath) return { ok: false, status: 'missing_image_path' };
  const settings = resolveSettings(config);
  if (!settings.enabled) return { ok: false, status: 'not_configured' };
  if (settings.provider === 'mock') return mockAnalysis({ imagePath, hint });
  return { ok: false, status: 'unsupported_provider', provider: settings.provider };
}

function resolveSettings(config = {}) {
  const forcedProvider = process.env.PERSONA_FIT_FOOD_VISION;
  if (forcedProvider === 'mock') return { enabled: true, provider: 'mock' };
  if (forcedProvider === 'off') return { enabled: false, provider: '' };
  return {
    enabled: Boolean(config.enabled),
    provider: String(config.provider || '').trim().toLowerCase()
  };
}

function mockAnalysis({ imagePath, hint }) {
  const matcher = `${imagePath} ${hint}`.toLowerCase();
  const items = /chicken|鸡|rice|饭|lunch|午/.test(matcher)
    ? [
        item('chicken thigh', '150g', 320, 32, 0, 20),
        item('rice', '180g cooked', 300, 6, 68, 1),
        item('latte', '1 cup', 120, 7, 12, 4)
      ]
    : [
        item('Greek yogurt', '200g', 160, 20, 12, 3),
        item('banana', '1 medium', 105, 1, 27, 0),
        item('mixed nuts', '20g', 120, 4, 4, 11)
      ];
  return {
    ok: true,
    provider: 'mock',
    source: 'image_mock',
    confidence: 'mock',
    items,
    totals: sumItems(items),
    note: 'Deterministic development mock. Not a real image analysis.'
  };
}

function item(name, amount, calories, protein, carbs, fat) {
  return {
    name,
    estimated_amount: amount,
    estimated_calories: calories,
    estimated_protein_g: protein,
    estimated_carbs_g: carbs,
    estimated_fat_g: fat
  };
}

function sumItems(items) {
  return items.reduce((totals, current) => ({
    calories: totals.calories + Number(current.estimated_calories || 0),
    protein: totals.protein + Number(current.estimated_protein_g || 0),
    carbs: totals.carbs + Number(current.estimated_carbs_g || 0),
    fat: totals.fat + Number(current.estimated_fat_g || 0)
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
}

function analyze(imagePath, config) {
  return analyzeFoodImage({ imagePath, config });
}

module.exports = { analyzeFoodImage, analyze, resolveSettings, mockAnalysis, sumItems };
