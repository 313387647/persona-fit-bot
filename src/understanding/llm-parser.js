const { complete, isEnabled } = require('../llm/client');
const { understanding, validateUnderstanding } = require('./schemas');

async function parseWithLlm({ text, config, fallback }) {
  if (!isEnabled(config)) return fallback;
  const response = await complete({ config, messages: [{ role: 'system', content: 'Return JSON only with intent, operation, confidence, entities, user_state_signals, write_operation, requires_confirmation. Never invent measurements.' }, { role: 'user', content: text }] });
  if (!response.ok) return fallback;
  try {
    const parsed = JSON.parse(response.text.replace(/^```json|```$/g, '').trim());
    return validateUnderstanding(parsed).ok ? understanding({ ...parsed, source: 'llm' }) : fallback;
  } catch { return fallback; }
}
module.exports = { parseWithLlm };
