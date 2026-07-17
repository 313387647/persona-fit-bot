const { withDb } = require('../db/db');
const { remember, forget } = require('./conversation-memory-service');
const { formatDateTime } = require('../utils/date');

const VISIBLE_CATEGORIES = ['preferred_strategy', 'follow_up_preference', 'tone_preference', 'recurring_barrier', 'strategy_evidence'];

function listMemories(config = {}) {
  const placeholders = VISIBLE_CATEGORIES.map(() => '?').join(', ');
  const now = formatDateTime(new Date(), config);
  return withDb(db => db.prepare(`SELECT memory_key, category, content_json, relevance_date
    FROM conversation_memory
    WHERE category IN (${placeholders}) AND (expires_at IS NULL OR expires_at > ?)
    ORDER BY updated_at DESC`).all(...VISIBLE_CATEGORIES, now).map(row => ({
      key: row.memory_key,
      category: row.category,
      relevance_date: row.relevance_date,
      content: safeJson(row.content_json)
    })));
}

function forgetMatching(text, config = {}) {
  const keys = matchingKeys(String(text || ''));
  if (!keys.length) return { deleted: 0, reason: 'no_supported_target' };
  const existing = listMemories(config).filter(item => keys.includes(item.key));
  for (const key of keys) forget(key);
  return { deleted: existing.length, items: existing };
}

function setPaused(paused, date, config = {}) {
  remember('control.memory_capture', 'memory_control', { paused: Boolean(paused) }, date, null, config);
  return { paused: Boolean(paused) };
}

function isPaused(config = {}) {
  return withDb(db => {
    const row = db.prepare("SELECT content_json FROM conversation_memory WHERE memory_key = 'control.memory_capture'").get();
    return Boolean(row && safeJson(row.content_json).paused);
  });
}

function explainLatestDecision() {
  return withDb(db => {
    const row = db.prepare('SELECT logical_date, decision_json, state_snapshot_json FROM coach_decisions ORDER BY id DESC LIMIT 1').get();
    if (!row) return { found: false };
    const decision = safeJson(row.decision_json);
    const state = safeJson(row.state_snapshot_json);
    const memory = (state.relevant_memory || []).map(item => item.content?.label).filter(Boolean);
    return { found: true, date: row.logical_date, move: decision.move, reason: decision.reason, memory };
  });
}

function matchingKeys(text) {
  const keys = [];
  if (/加班/.test(text) && /短版|偏好|喜欢|策略/.test(text)) keys.push('preference.overtime_strategy');
  if (/加班/.test(text) && /障碍|总是|经常/.test(text)) keys.push('barrier.加班');
  if (/出差/.test(text)) keys.push('barrier.出差');
  if (/周末/.test(text)) keys.push('barrier.周末');
  if (/提醒|催/.test(text)) keys.push('preference.follow_up_limit');
  if (/语气|毒舌|温柔/.test(text)) keys.push('preference.tone');
  if (/短版/.test(text) && /有效|完成|证据/.test(text)) keys.push('strategy.short_workout');
  return [...new Set(keys)];
}

function safeJson(value) { try { return JSON.parse(value || '{}'); } catch (_) { return {}; } }

module.exports = { listMemories, forgetMatching, setPaused, isPaused, explainLatestDecision };
