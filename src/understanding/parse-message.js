const { parseRuleMessage } = require('./rule-parser');
const { parseWithLlm } = require('./llm-parser');
async function parseMessage({ text, config }) { const rule = parseRuleMessage(text); return rule.confidence >= 0.8 || rule.write_operation ? rule : parseWithLlm({ text, config, fallback: rule }); }
module.exports = { parseMessage };
