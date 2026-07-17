const { remember, relevantByCategory, forget } = require('./conversation-memory-service');
const { isPaused } = require('./memory-control-service');
const { logicalDate, addDays } = require('../utils/date');

const COACHING_CATEGORIES = ['preferred_strategy', 'follow_up_preference', 'tone_preference', 'recurring_barrier', 'strategy_evidence'];

function observeCoachingMemory(text, date, config = {}) {
  if (isPaused(config)) return [];
  const value = String(text || '').trim();
  const observations = [overtimeStrategy(value), followUpPreference(value), tonePreference(value), recurringBarrier(value, config)].filter(Boolean);
  for (const observation of observations) remember(observation.key, observation.category, observation.content, date, observation.expires_at || null, config);
  return observations;
}

function relevantCoachingMemory(limit = 8, config = {}) {
  return COACHING_CATEGORIES
    .flatMap(category => relevantByCategory(category, limit, config))
    .sort((left, right) => String(right.updated_at || '').localeCompare(String(left.updated_at || '')))
    .slice(0, limit);
}

function findMemory(memory = [], category, predicate = () => true) {
  return memory.find(item => item.category === category && predicate(item.content || {})) || null;
}

function overtimeStrategy(text) {
  if (!isExplicit(text) || !/加班|没时间|赶时间/.test(text)) return null;
  if (/(改期|顺延|挪到)/.test(text) && !/(别|不要|不).{0,4}(改期|顺延|挪到)/.test(text)) return memory('preference.overtime_strategy', 'preferred_strategy', { trigger: 'overtime', strategy: 'reschedule', label: '加班时优先改期' });
  if (/短版|短练|二十分钟|20分钟/.test(text)) return memory('preference.overtime_strategy', 'preferred_strategy', { trigger: 'overtime', strategy: 'short_workout', label: '加班时优先短版训练' });
  return null;
}

function followUpPreference(text) {
  if (!/(提醒|催)/.test(text)) return null;
  const match = text.match(/(?:每天|一天).{0,4}(?:最多|只).{0,8}?([0-9一二两三四五六七八九十])\s*次/);
  if (!match) return null;
  const limit = chineseNumber(match[1]);
  if (!Number.isFinite(limit) || limit < 1 || limit > 5) return null;
  return memory('preference.follow_up_limit', 'follow_up_preference', { daily_nudge_limit: limit, label: `每天最多提醒 ${limit} 次` });
}

function tonePreference(text) {
  if (!/别毒舌|不要毒舌|温柔一点|别凶/.test(text)) return null;
  return memory('preference.tone', 'tone_preference', { style: 'gentle', label: '偏好温和、不毒舌的督促' });
}

function recurringBarrier(text, config = {}) {
  const match = text.match(/(?:总是|经常|每次|一到).{0,10}(加班|出差|周末)/);
  if (!match) return null;
  return memory(`barrier.${match[1]}`, 'recurring_barrier', { kind: match[1], label: `${match[1]}是近期反复出现的执行障碍` }, expiryInDays(30, config));
}

// A short workout is only considered useful after the user actually logs a workout.
// The pending marker is scoped to today and expires with the logical day.
function stageShortWorkout(date, config = {}) {
  remember('pending_strategy.short_workout', 'strategy_pending', { strategy: 'short_workout', date }, date, `${date} 23:59:59`, config);
}

function recordCompletedStrategy(date, config = {}) {
  const pending = relevantByCategory('strategy_pending', 1, config)[0];
  if (!pending || pending.content?.strategy !== 'short_workout' || pending.content?.date !== date) return null;
  const previous = relevantByCategory('strategy_evidence', 10, config)
    .find(item => item.memory_key === 'strategy.short_workout');
  const successCount = Number(previous?.content?.success_count || 0) + 1;
  const evidence = {
    strategy: 'short_workout',
    success_count: successCount,
    last_success_date: date,
    label: `短版训练已帮助完成 ${successCount} 次`
  };
  remember('strategy.short_workout', 'strategy_evidence', evidence, date, expiryInDays(60, config), config);
  forget('pending_strategy.short_workout');
  return evidence;
}

function memory(key, category, content, expiresAt = null) { return { key, category, content, expires_at: expiresAt }; }
function isExplicit(text) { return /更愿意|更喜欢|优先|最好|适合我|以后|每次.*就/.test(text); }
function expiryInDays(days, config = {}) { return `${addDays(logicalDate(new Date(), config), days)} 23:59:59`; }
function chineseNumber(value) { const map = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }; return /^\d+$/.test(String(value)) ? Number(value) : map[value]; }

module.exports = { observeCoachingMemory, relevantCoachingMemory, findMemory, stageShortWorkout, recordCompletedStrategy };
