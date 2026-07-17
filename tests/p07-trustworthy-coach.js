const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'p07-trustworthy-coach.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'off';

const { setupConfig, loadConfig } = require('../src/utils/config');
const { resetDb, withDb } = require('../src/db/db');
const { logicalDate, addDays } = require('../src/utils/date');
const { handleText } = require('../src/core/orchestrator');
const app = require('../src/core/app');
const { workoutCard, todayWorkout } = require('../src/services/workout-service');
const memoryControl = require('../src/memory/memory-control-service');
const { remember } = require('../src/memory/conversation-memory-service');
const { inQuietHours } = require('../src/reminders/proactive-message-policy');
const { buildBasicConfig, validTimezone } = require('../src/core/config-wizard');

(async () => {
  setupConfig();
  resetDb({ confirmed: true });
  const config = loadConfig();
  const today = logicalDate();

  const restDate = nextRestDate(config, today);
  const noPlanCard = workoutCard(config, restDate);
  assert(noPlanCard.includes('没有已确认训练') && !noPlanCard.includes('Dumbbell bench press'), 'A no-plan date must never fall back to the first configured workout.');
  const configured = buildBasicConfig(config, { display_name: 'Test User', timezone: 'Asia/Tokyo', logical_day_start: '05:00', height_cm: 180, current_weight_kg: 90, target_weight_kg: 80, calories: 2200, protein_g: 160, feeding_start: '11:30', feeding_end: '19:30', training_start: '18:00', morning_checkin: '07:00', training_card: '18:10', evening_summary: '21:30', daily_nudge_limit: 2, active_skill: 'gentle-sister' });
  assert(configured.app.timezone === 'Asia/Tokyo' && configured.app.logical_day_start === '05:00' && configured['fitness.goal'].target_weight_kg === 80 && configured.schedule.reminders.find(item => item.event_type === 'training_card').time === '18:10' && configured.persona.active_skill === 'gentle-sister', 'The configuration wizard must update basic settings without direct JSON editing.');
  assert(validTimezone('Asia/Shanghai') && !validTimezone('Mars/Olympus'), 'The configuration wizard must reject invalid IANA timezones.');

  let result = await handleText({ text: '加班时我更愿意做短版，别直接让我改期。' });
  assert(memoryControl.listMemories().some(item => item.key === 'preference.overtime_strategy'), 'An explicit preference must be visible through memory control.');
  assert(withDb(db => db.prepare('SELECT COUNT(*) AS count FROM daily_checkins').get().count) === 0, 'A general overtime preference must not be miswritten as today\'s work pressure.');
  result = await handleText({ text: '你记得我什么？' });
  assert(result.action.type === 'list_memory' && result.reply.includes('加班时优先短版训练'), 'The user must be able to inspect saved coaching memory in natural language.');
  result = await handleText({ text: '忘掉我加班时喜欢短版。' });
  assert(result.action.result.deleted === 1 && !memoryControl.listMemories().some(item => item.key === 'preference.overtime_strategy'), 'The user must be able to delete a specific coaching preference.');

  await handleText({ text: '以后不要记我的偏好。' });
  await handleText({ text: '加班时我更愿意做短版，别直接让我改期。' });
  assert(!memoryControl.listMemories().some(item => item.key === 'preference.overtime_strategy'), 'Paused memory capture must block new preference observations.');
  await handleText({ text: '恢复记忆。' });
  await handleText({ text: '加班时我更愿意做短版，别直接让我改期。' });
  assert(memoryControl.listMemories().some(item => item.key === 'preference.overtime_strategy'), 'Resumed memory capture must accept later explicit preferences.');

  ensureTrainingDay(today, config);
  await handleText({ text: '今天加班，只有20分钟。' });
  result = await handleText({ text: '为什么今天给我短版？' });
  assert(result.action.type === 'explain_latest_decision' && result.reply.includes('因为') && result.reply.includes('加班'), 'A coaching decision must expose its verified reason and relevant memory.');

  resetDb({ confirmed: true });
  remember('preference.follow_up_limit', 'follow_up_preference', { daily_nudge_limit: 1, label: '每天最多提醒 1 次' }, today);
  withDb(db => {
    db.prepare("INSERT INTO reminder_logs(event_type, logical_date, status, message) VALUES ('seed', ?, 'sent', 'seed')").run(today);
    db.prepare("INSERT INTO commitments(commitment_type, target_date, due_at, payload_json, next_followup_at) VALUES ('workout', ?, datetime('now','localtime','-1 minute'), '{}', datetime('now','localtime','-1 minute'))").run(today);
  });
  let followups = await app.handleDueFollowups();
  assert(followups[0]?.status === 'deferred' && followups[0]?.reason === 'daily_nudge_limit', 'Commitment follow-ups must obey the same remembered daily nudge limit as scheduled reminders.');

  resetDb({ confirmed: true });
  withDb(db => {
    db.prepare("INSERT INTO commitments(commitment_type, target_date, due_at, payload_json, next_followup_at) VALUES ('workout', ?, datetime('now','localtime','-1 minute'), '{}', datetime('now','localtime','-1 minute'))").run(today);
    db.prepare("INSERT INTO action_events(direction, event_type, payload_json) VALUES ('in', 'message_understood', '{}')").run();
  });
  followups = await app.handleDueFollowups();
  assert(followups[0]?.status === 'deferred' && followups[0]?.reason === 'recent_conversation', 'A commitment follow-up must stay quiet immediately after an inbound conversation.');
  assert(inQuietHours('23:00', { start: '22:30', end: '07:00' }) && !inQuietHours('12:00', { start: '22:30', end: '07:00' }), 'Quiet hours must work across midnight.');

  console.log('P0.7 trustworthy daily coach test passed.');
})().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });

function nextRestDate(config, start) {
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addDays(start, offset);
    if (!todayWorkout(config, date).type) return date;
  }
  throw new Error('Test fixture requires one rest day in the weekly plan.');
}

function ensureTrainingDay(today, config) {
  if (todayWorkout(config, today).type) return;
  withDb(db => db.prepare(`INSERT INTO plan_adjustments(
    logical_date, from_date, to_date, workout_type, adjustment_type,
    reason, original_plan_json, new_plan_json, confirmation_status, confirmed_at
  ) VALUES (?, ?, ?, 'Upper A', 'reschedule', 'test fixture', '{}', '{}', 'confirmed', datetime('now','localtime'))`).run(
    addDays(today, -1), addDays(today, -1), today
  ));
}

function assert(value, message) { if (!value) throw new Error(message); }
