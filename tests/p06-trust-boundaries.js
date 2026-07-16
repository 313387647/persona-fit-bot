const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'p06-trust-boundaries.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'off';

const { setupConfig, loadConfig } = require('../src/utils/config');
const { resetDb, withDb } = require('../src/db/db');
const { logicalDate, addDays } = require('../src/utils/date');
const { handleText } = require('../src/core/orchestrator');
const { buildCoachingState } = require('../src/state/coaching-state-service');
const { evaluateSafety } = require('../src/coaching/safety-policy');
const { planReminder } = require('../src/reminders/reminder-planner');
const reminders = require('../src/services/reminder-service');
const app = require('../src/core/app');

(async () => {
  setupConfig();
  const config = loadConfig();
  const today = logicalDate();
  const tomorrow = addDays(today, 1);

  resetDb({ confirmed: true });
  prepareTrainingDay(today, config);
  let result = await handleText({ text: '今天改期到明天。' });
  assert(result.action.result.staged, 'A reschedule should stage before conflict validation.');
  withDb(db => db.prepare(`INSERT INTO plan_adjustments(logical_date, from_date, to_date, workout_type, adjustment_type, reason, original_plan_json, new_plan_json, confirmation_status, confirmed_at)
    VALUES (?, ?, ?, 'Lower', 'reschedule', 'existing move', '{}', '{}', 'confirmed', datetime('now','localtime'))`).run(today, addDays(today, -7), tomorrow));
  result = await handleText({ text: '确认改期' });
  assert(!result.action.result.confirmed && result.action.result.reason === 'target_has_training' && result.action.result.workoutType === 'Lower', 'A target date with an incoming rescheduled workout must reject another move.');

  resetDb({ confirmed: true });
  const limit = Number(config.persona?.coaching_policy?.daily_nudge_limit || 4);
  withDb(db => {
    const insertReminder = db.prepare("INSERT INTO reminder_logs(event_type, logical_date, status, message) VALUES (?, ?, 'sent', 'seed')");
    for (let index = 0; index < Math.max(0, limit - 1); index += 1) insertReminder.run(`seed_${index}`, today);
    const commitment = db.prepare("INSERT INTO commitments(commitment_type, target_date, due_at, payload_json, next_followup_at) VALUES ('workout', ?, datetime('now','localtime','-1 minute'), '{}', datetime('now','localtime','-1 minute'))").run(today);
    db.prepare("INSERT INTO followup_events(commitment_id, event_type, status) VALUES (?, 'commitment_followup', 'sent')").run(commitment.lastInsertRowid);
  });
  assert(reminders.proactiveNudgeCount(today) === limit, 'Static reminders and commitment follow-ups must share one daily count.');
  let state = buildCoachingState({ date: today, config });
  state.safety = evaluateSafety(state);
  assert(planReminder({ eventType: 'evening_summary', state, date: today }).reason === 'daily_nudge_limit', 'Scheduled reminders must respect the shared daily nudge budget.');

  resetDb({ confirmed: true });
  withDb(db => {
    const insertReminder = db.prepare("INSERT INTO reminder_logs(event_type, logical_date, status, message) VALUES (?, ?, 'sent', 'seed')");
    for (let index = 0; index < limit; index += 1) insertReminder.run(`budget_${index}`, today);
    db.prepare("INSERT INTO commitments(commitment_type, target_date, due_at, payload_json, next_followup_at) VALUES ('workout', ?, datetime('now','localtime','-1 minute'), '{}', datetime('now','localtime','-1 minute'))").run(today);
  });
  const due = await app.handleDueFollowups();
  assert(due.length === 1 && due[0].status === 'deferred', 'A due commitment must defer when the shared budget is exhausted.');
  const followup = withDb(db => ({ event: db.prepare("SELECT status FROM followup_events ORDER BY id DESC LIMIT 1").get(), commitment: db.prepare('SELECT follow_up_count FROM commitments').get() }));
  assert(followup.event.status === 'deferred' && followup.commitment.follow_up_count === 0, 'Deferred follow-ups must not consume a commitment follow-up attempt.');

  resetDb({ confirmed: true });
  withDb(db => {
    const commitment = db.prepare("INSERT INTO commitments(commitment_type, target_date, payload_json) VALUES ('workout', '2040-07-13', '{}')").run();
    const add = db.prepare("INSERT INTO followup_events(commitment_id, event_type, status, created_at) VALUES (?, 'commitment_followup', 'sent', ?)");
    add.run(commitment.lastInsertRowid, '2040-07-14 05:59:00');
  });
  assert(reminders.proactiveNudgeCount('2040-07-13') === 1 && reminders.proactiveNudgeCount('2040-07-14') === 0, 'A 05:59 follow-up must count toward the previous logical day.');
  withDb(db => db.prepare("INSERT INTO followup_events(commitment_id, event_type, status, created_at) VALUES (1, 'commitment_followup', 'sent', '2040-07-14 06:00:00')").run());
  assert(reminders.proactiveNudgeCount('2040-07-13') === 1 && reminders.proactiveNudgeCount('2040-07-14') === 1, 'A 06:00 follow-up must count toward the new logical day.');

  console.log('P0.6 trust-boundaries test passed.');
})().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });

function assert(value, message) { if (!value) throw new Error(message); }

function prepareTrainingDay(today, config) {
  if (require('../src/services/workout-service').todayWorkout(config, today).type) return;
  withDb(db => db.prepare(`INSERT INTO plan_adjustments(
    logical_date, from_date, to_date, workout_type, adjustment_type,
    reason, original_plan_json, new_plan_json, confirmation_status, confirmed_at
  ) VALUES (?, ?, ?, 'Upper A', 'reschedule', 'test fixture', '{}', '{}', 'confirmed', datetime('now','localtime'))`).run(
    addDays(today, -1), addDays(today, -1), today
  ));
}
