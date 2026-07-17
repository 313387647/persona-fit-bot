const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'p07-clock-test.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'off';

const { setupConfig, loadConfig } = require('../src/utils/config');
const { resetDb, withDb } = require('../src/db/db');
const { createClock, logicalDate, formatDateTime, parseTemporalReference } = require('../src/utils/date');
const reminders = require('../src/services/reminder-service');
const commitments = require('../src/memory/commitment-service');

setupConfig();
resetDb({ confirmed: true });

const newYork = { app: { timezone: 'America/New_York', logical_day_start: '04:00' } };
const beforeBoundary = new Date('2026-07-01T06:30:00Z'); // 02:30 EDT
const afterBoundary = new Date('2026-07-01T08:30:00Z'); // 04:30 EDT
const clock = createClock(newYork, { now: () => beforeBoundary });

assert(clock.date() === '2026-07-01' && clock.logicalDate() === '2026-06-30', 'Configured timezone and 04:00 logical boundary must roll 02:30 into the prior logical date.');
assert(logicalDate(afterBoundary, newYork) === '2026-07-01', 'Configured logical day must begin exactly at the configured boundary.');
assert(formatDateTime(afterBoundary, newYork) === '2026-07-01 04:30:00', 'Configured time formatting must not use the Mac system timezone.');
const nextMonday = parseTemporalReference('下周一晚上七点去练', { now: afterBoundary, commitmentType: 'workout', config: newYork });
assert(nextMonday.target_date === '2026-07-06' && nextMonday.due_at === '2026-07-06 19:00:00', 'Calendar expressions must use date-only arithmetic instead of the Mac system timezone.');

const shanghai = { app: { timezone: 'Asia/Shanghai', logical_day_start: '06:00' } };
const promise = parseTemporalReference('明天七点去练', { now: new Date('2026-07-01T15:30:00Z'), commitmentType: 'workout', config: shanghai });
assert(promise.target_date === '2026-07-02' && promise.due_at === '2026-07-02 19:00:00', 'Natural-language commitment time must use the configured user timezone.');

withDb(db => {
  db.prepare("INSERT INTO followup_events(commitment_id, event_type, status, detail_json, created_at) VALUES (NULL, 'commitment_followup', 'sent', '{}', ?)").run('2026-07-01 03:59:00');
  db.prepare("INSERT INTO followup_events(commitment_id, event_type, status, detail_json, created_at) VALUES (NULL, 'commitment_followup', 'sent', '{}', ?)").run('2026-07-01 04:00:00');
});
assert(reminders.proactiveNudgeCount('2026-06-30', newYork) === 1, 'A pre-boundary follow-up must consume the prior logical day budget.');
assert(reminders.proactiveNudgeCount('2026-07-01', newYork) === 1, 'A boundary follow-up must consume the new logical day budget.');

resetDb({ confirmed: true });
const config = loadConfig();
const dueAt = formatDateTime(new Date(Date.now() - 60 * 1000), config);
withDb(db => db.prepare("INSERT INTO commitments(commitment_type, target_date, due_at, payload_json, next_followup_at) VALUES ('workout', ?, ?, '{}', ?)").run(logicalDate(new Date(), config), dueAt, dueAt));
assert(commitments.dueFollowups({ config }).length === 1, 'Due commitment polling must compare against the same configured clock used to create commitments.');

console.log('P0.7 clock consistency test passed.');

function assert(value, message) { if (!value) throw new Error(message); }
