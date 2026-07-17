const { withDb } = require('../db/db');
const reminders = require('../services/reminder-service');
const { formatDateTime, formatTime } = require('../utils/date');

function evaluateProactiveMessage({ date, state, config, eventType, now = new Date(), ignoreRecentConversation = false }) {
  const rememberedLimit = state?.relevant_memory
    ?.find(item => item.category === 'follow_up_preference')?.content?.daily_nudge_limit;
  const configuredLimit = Number(config?.persona?.coaching_policy?.daily_nudge_limit || 4);
  const dailyLimit = Math.min(configuredLimit, Number(rememberedLimit || Infinity));

  if (!reminders.canSendProactiveNudge(date, dailyLimit, config)) return blocked('daily_nudge_limit', { dailyLimit });
  if (inQuietHours(formatTime(now, config), config?.schedule?.quiet_hours)) return blocked('quiet_hours', { eventType });
  if (!ignoreRecentConversation && recentlyInteracted(formatDateTime(now, config))) return blocked('recent_conversation', { eventType });
  return { allow: true, reason: 'allowed', dailyLimit };
}

function recentlyInteracted(nowText) {
  return withDb(db => Boolean(db.prepare("SELECT id FROM action_events WHERE direction = 'in' AND created_at >= datetime(?, '-30 minutes') LIMIT 1").get(nowText)));
}

function inQuietHours(time, quietHours) {
  if (!quietHours?.start || !quietHours?.end) return false;
  const start = quietHours.start;
  const end = quietHours.end;
  return start < end ? time >= start && time < end : time >= start || time < end;
}

function blocked(reason, detail = {}) { return { allow: false, reason, ...detail }; }

module.exports = { evaluateProactiveMessage, recentlyInteracted, inQuietHours };
