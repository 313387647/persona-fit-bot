process.env.PERSONA_FIT_DB_PATH = 'tmp/reminder-delivery-test.db';

const { setupConfig, loadConfig } = require('../src/utils/config');
const { resetDb, withDb } = require('../src/db/db');
const reminders = require('../src/services/reminder-service');

setupConfig();
resetDb({ confirmed: true });
const config = loadConfig();
const date = '2026-07-22';
const message = '提醒投递测试。';

reminders.recordDelivery('lunch', date, message, { ok: false, reason: 'transport_unavailable' }, config);
assert(!reminders.alreadySent('lunch', date), 'A failed WeChat delivery must not suppress a retry.');
assert(reminders.failedReminders(date).length === 1, 'Failed reminder must remain eligible for limited retry.');

reminders.recordDelivery('lunch', date, message, { ok: true, channel: 'wechat' }, config);
assert(reminders.alreadySent('lunch', date), 'A successful WeChat delivery must close the retry path.');
const row = withDb(db => db.prepare('SELECT status, delivery_attempts, last_error FROM reminder_logs WHERE event_type = ? AND logical_date = ?').get('lunch', date));
assert(row.status === 'sent' && row.delivery_attempts === 2 && row.last_error == null, 'Delivery history should retain attempts and clear the final error after success.');

console.log('Reminder delivery state test passed.');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
