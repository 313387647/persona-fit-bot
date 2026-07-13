const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'p0-experience-test.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'off';
const { setupConfig, loadConfig } = require('../src/utils/config'); const { resetDb, withDb } = require('../src/db/db'); const { parseRuleMessage } = require('../src/understanding/rule-parser'); const { handleText } = require('../src/core/orchestrator'); const { buildCoachingState } = require('../src/state/coaching-state-service'); const { evaluateSafety } = require('../src/coaching/safety-policy'); const { planReminder } = require('../src/reminders/reminder-planner');

(async () => {
  setupConfig(); resetDb({ confirmed: true }); const config = loadConfig();
  let parsed = parseRuleMessage('昨晚只睡了5小时，腿还很酸，今天最多练半小时。'); assert(parsed.intent === 'daily_checkin' && parsed.state_signals.sleep_hours === 5 && parsed.state_signals.soreness === 6 && parsed.state_signals.available_minutes === 30, 'Natural check-in ParseResult is incomplete.');
  let result = await handleText({ text: '昨晚只睡了5小时，腿还很酸，今天最多练半小时。' }); assert(result.action.executed && withDb(db => db.prepare('SELECT sleep_hours, soreness, available_minutes, notes FROM daily_checkins').get()).sleep_hours === 5, 'Check-in should persist structured values.');
  result = await handleText({ text: '今天累死了，不想练。' }); assert(result.decision.move === 'offer_short_workout', 'Fatigue/lazy message should offer a short workout.');
  result = await handleText({ text: '今天加班，只能练20分钟。' }); assert(result.decision.move === 'offer_short_workout' && result.decision.options[0].exercises.length <= 3, '20-minute plan must be priority-cropped.');
  result = await handleText({ text: '膝盖有点刺痛，但今天是腿日。' }); assert(result.decision.move === 'recommend_recovery' && result.decision.must_avoid.includes('加重量'), 'Pain must override leg-day progression.');
  withDb(db => db.prepare('DELETE FROM daily_checkins').run());
  result = await handleText({ text: '我七点下班后去练。' }); assert(result.understanding.intent === 'commitment' && count('commitments') === 1, 'Definite workout promise must create a commitment.');
  parsed = parseRuleMessage('可能晚点去健身房。'); assert(parsed.intent !== 'commitment', 'Tentative language must not become a commitment.');
  result = await handleText({ text: '我已经练完了，别再提醒。' }); let state = buildCoachingState({ date: result.state.date, config }); state.safety = evaluateSafety(state); assert(planReminder({ eventType: 'training_card', state, date: state.date }).reason === 'workout_completed', 'Completed workout should suppress training reminder.');
  await handleText({ text: '午饭：鸡腿饭' }); await handleText({ text: '刚才不是鸡腿饭，是牛肉饭' }); assert(withDb(db => db.prepare('SELECT name FROM meal_items ORDER BY id DESC LIMIT 1').get().name) === '牛肉饭', 'Meal correction should update the prior item.'); await handleText({ text: '撤销刚才的午饭' }); assert(count('meals') === 0, 'Meal undo should remove prior meal.');
  parsed = parseRuleMessage('卧推怎么发力？'); assert(parsed.operation === 'query' && !parsed.write_operation, 'Exercise question must never write a workout.');
  await handleText({ text: '练完了 RPE 9' }); result = await handleText({ text: '练完了 RPE 9' }); assert(result.state.safety.high_rpe && result.decision.move === 'recommend_recovery', 'Two RPE 9 records must block progression.');
  await handleText({ text: '刚才训练 RPE 改成 8' }); assert(withDb(db => db.prepare('SELECT rpe FROM workouts ORDER BY id DESC LIMIT 1').get().rpe) === 8, 'RPE correction should update the latest workout.');
  assert(process.env.PERSONA_FIT_LLM === 'off' && count('coach_decisions') >= 10, 'LLM-off core path and audit trail must remain operational.');
  resetDb({ confirmed: true });
  withDb(db => db.prepare("INSERT INTO weight_logs(date, weight_kg) VALUES (date('now','localtime','-3 day'), 88)").run());
  result = await handleText({ text: '午饭：鸡胸肉和米饭' }); assert(count('meals') === 1 && result.decision.move === 'review_and_restart', 'After three inactive days, record the current meal and restart without asking for backfill.');
  console.log('P0 private coach experience test passed.');
})().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
function count(table) { return withDb(db => db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count); }
function assert(value, message) { if (!value) throw new Error(message); }
