const path = require('path');
process.env.PERSONA_FIT_DB_PATH = path.join('tmp', 'p1-temporal.db');
process.env.PERSONA_FIT_CHANNEL = 'console';
process.env.PERSONA_FIT_LLM = 'off';

const { setupConfig, loadConfig } = require('../src/utils/config');
const { parseTemporalReference } = require('../src/utils/date');
const { parseRuleMessage } = require('../src/understanding/rule-parser');

setupConfig();
const fixedThursday = new Date(2026, 6, 16, 10, 0, 0);

assertTemporal('下周一晚上七点去练', fixedThursday, 'workout', '2026-07-20', '19:00:00');
assertTemporal('这周末去练', fixedThursday, 'workout', '2026-07-18', '18:30:00');
assertTemporal('7月20日晚上七点去练', fixedThursday, 'workout', '2026-07-20', '19:00:00');
assertTemporal('下个月第一周去练', fixedThursday, 'workout', '2026-08-03', '18:30:00');
assertTemporal('十一点去练', fixedThursday, 'workout', '2026-07-16', '23:00:00');
assertTemporal('中午一点记录饮食', fixedThursday, 'record', '2026-07-16', '13:00:00');
assertTemporal('两小时后去练', fixedThursday, 'workout', '2026-07-16', '12:00:00');
assertTemporal('下班以后去练', fixedThursday, 'workout', '2026-07-16', '18:30:00');
assertTemporal('两小时后去练', new Date(2026, 6, 16, 5, 59, 0), 'workout', '2026-07-16', '07:59:00');
assertTemporal('下班以后去练', new Date(2026, 6, 16, 19, 0, 0), 'workout', '2026-07-17', '18:30:00');

const config = loadConfig();
let parsed = parseRuleMessage('下周一晚上七点去练。');
assert(parsed.intent === 'commitment' && parsed.write_operation.target_date && /19:00:00$/.test(parsed.write_operation.due_at), 'Extended future commitments must enter the existing structured write path.');
parsed = parseRuleMessage('今天改期到下周一。');
assert(parsed.intent === 'reschedule_request' && parsed.requires_confirmation && parsed.write_operation.target_date, 'Extended reschedule dates must remain confirmation-gated.');
parsed = parseRuleMessage('可能下班以后去练。');
assert(parsed.intent !== 'commitment', 'Uncertain temporal language must not be converted into a commitment.');
void config;

console.log('P1 temporal parsing test passed.');

function assertTemporal(text, now, commitmentType, date, time) {
  const result = parseTemporalReference(text, { now, commitmentType });
  assert(result.target_date === date && result.due_at === `${date} ${time}`, `${text} should resolve to ${date} ${time}; got ${JSON.stringify(result)}`);
}

function assert(value, message) { if (!value) throw new Error(message); }
