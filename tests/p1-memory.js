const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'p1-memory.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'off';

const { setupConfig, loadConfig } = require('../src/utils/config');
const { resetDb, withDb } = require('../src/db/db');
const { logicalDate } = require('../src/utils/date');
const { handleText } = require('../src/core/orchestrator');
const { buildCoachingState } = require('../src/state/coaching-state-service');
const { evaluateSafety } = require('../src/coaching/safety-policy');
const { planReminder } = require('../src/reminders/reminder-planner');
const { remember } = require('../src/memory/conversation-memory-service');

(async () => {
  setupConfig();
  resetDb({ confirmed: true });
  const config = loadConfig();
  const today = logicalDate();
  seedCurrentPlan(today);

  let result = await handleText({ text: '加班时我更愿意做短版，别直接让我改期。' });
  assert(result.reply.includes('加班时优先短版训练') && result.state.relevant_memory.some(item => item.category === 'preferred_strategy'), 'An explicit overtime preference must persist and be acknowledged.');
  result = await handleText({ text: '今天加班，不想练。' });
  assert(result.decision.move === 'offer_short_workout' && result.decision.reason.includes('之前说加班时短版') && result.reply.includes('按你之前的习惯'), 'A later overtime reluctance must use the stored short-workout preference.');

  result = await handleText({ text: '以后别毒舌，温柔一点。今天加班只有20分钟。' });
  assert(result.decision.move === 'offer_short_workout' && result.reply.includes('短版'), 'Saving a preference in the same message must not suppress its concrete workout request.');

  result = await handleText({ text: '以后别毒舌，温柔一点。' });
  assert(result.reply.includes('偏好温和、不毒舌的督促'), 'An explicit tone preference must be acknowledged.');
  result = await handleText({ text: '今天不想练。' });
  assert(result.reply.includes('今天没电也正常') && !result.reply.includes('别直接消失'), 'A gentle preference must change the future short-workout wording.');

  result = await handleText({ text: '每天最多提醒我一次。' });
  assert(result.state.relevant_memory.some(item => item.category === 'follow_up_preference'), 'A stated nudge limit must become coaching memory.');
  withDb(db => { db.prepare('DELETE FROM action_events').run(); db.prepare("INSERT INTO reminder_logs(event_type, logical_date, status, message) VALUES ('memory_seed', ?, 'sent', 'seed')").run(today); });
  let state = buildCoachingState({ date: today, config }); state.safety = evaluateSafety(state);
  assert(planReminder({ eventType: 'evening_summary', state, date: today }).reason === 'daily_nudge_limit', 'Stored daily nudge preference must constrain reminder planning.');

  resetDb({ confirmed: true });
  await handleText({ text: '吃了点东西' });
  for (let index = 0; index < 8; index += 1) remember(`preference.test_${index}`, 'preferred_strategy', { trigger: 'test', strategy: 'short_workout' }, today);
  await handleText({ text: '牛肉饭' });
  assert(withDb(db => db.prepare('SELECT COUNT(*) AS count FROM meals').get().count) === 1, 'Long-term memory must not displace a pending meal confirmation.');

  resetDb({ confirmed: true });
  seedCurrentPlan(today);
  result = await handleText({ text: '我经常因为加班断训练。' });
  assert(result.state.relevant_memory.some(item => item.category === 'recurring_barrier' && item.content.kind === '加班'), 'A recurring overtime barrier must persist as bounded coaching memory.');
  result = await handleText({ text: '今天加班，不想去。' });
  assert(result.decision.move === 'offer_short_workout' && result.decision.reason.includes('反复遇到') && result.reply.includes('加班这关不硬扛'), 'A known recurring overtime barrier must make a later short-workout decision more concrete.');

  resetDb({ confirmed: true });
  seedCurrentPlan(today);
  result = await handleText({ text: '今天加班，只有20分钟。' });
  assert(result.decision.move === 'offer_short_workout', 'A concrete time constraint must stage a short-workout strategy.');
  assert(withDb(db => db.prepare("SELECT COUNT(*) AS count FROM conversation_memory WHERE memory_key = 'pending_strategy.short_workout'").get().count) === 1, 'A short-workout offer must create a same-day pending strategy marker.');
  result = await handleText({ text: '练完了，深蹲 70kg 8 8 8，RPE 7' });
  assert(result.action.type === 'log_workout', 'A completed workout must use the normal workout action.');
  const evidence = JSON.parse(withDb(db => db.prepare("SELECT content_json FROM conversation_memory WHERE memory_key = 'strategy.short_workout'").get().content_json));
  assert(evidence.success_count === 1 && evidence.last_success_date === today, 'Only a completed workout may turn a short-workout offer into strategy evidence.');
  assert(withDb(db => db.prepare("SELECT COUNT(*) AS count FROM conversation_memory WHERE memory_key = 'pending_strategy.short_workout'").get().count) === 0, 'Completed strategy evidence must close its pending marker.');

  resetDb({ confirmed: true });
  seedCurrentPlan(today);
  remember('strategy.short_workout', 'strategy_evidence', { strategy: 'short_workout', success_count: 2, last_success_date: today, label: '短版训练已帮助完成 2 次' }, today);
  result = await handleText({ text: '今天加班，只有20分钟。' });
  assert(result.decision.reason.includes('已验证有效') && result.reply.includes('上次短版有效'), 'Proven short-workout evidence must influence a later overtime decision.');

  resetDb({ confirmed: true });
  await handleText({ text: '我经常因为出差打乱训练。' });
  result = await handleText({ text: '今天出差，在酒店。' });
  assert(result.decision.move === 'ask_for_missing_context' && result.reply.includes('酒店、附近有健身房，还是想改期'), 'A recurring travel barrier must ask for real constraints instead of inventing a workout.');

  console.log('P1 bounded coaching memory test passed.');
})().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });

function assert(value, message) { if (!value) throw new Error(message); }

function seedCurrentPlan(today) {
  withDb(db => db.prepare(`INSERT INTO plan_adjustments(
    logical_date, from_date, to_date, workout_type, adjustment_type,
    reason, original_plan_json, new_plan_json, confirmation_status, confirmed_at
  ) VALUES (?, ?, ?, 'Upper A', 'reschedule', 'test fixture', '{}', '{}', 'confirmed', datetime('now','localtime'))`).run(
    require('../src/utils/date').addDays(today, -1), require('../src/utils/date').addDays(today, -1), today
  ));
}
