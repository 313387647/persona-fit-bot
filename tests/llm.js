process.env.PERSONA_FIT_LLM = 'on';
process.env.TEST_LLM_KEY = 'test-key';
process.env.PERSONA_FIT_DB_PATH = 'tmp/llm-renderer-test.db';
process.env.PERSONA_FIT_CHANNEL = 'console';

const { complete, status } = require('../src/llm/client');
const { polishReply, buildRenderContract } = require('../src/llm/reply-polisher');
const { setupConfig, loadConfig } = require('../src/utils/config');
const { resetDb, withDb } = require('../src/db/db');
const { handleUnderstanding } = require('../src/core/orchestrator');
const { understanding } = require('../src/understanding/schemas');

const config = {
  llm: {
    enabled: true,
    provider: 'openai_compatible',
    base_url: 'https://example.test/v1',
    api_key_env: 'TEST_LLM_KEY',
    model: 'test-model',
    polish_scenes: ['chat', 'user_lazy']
  }
};

const okFetch = async () => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify({ choices: [{ message: { content: '可以不想练。\n先走 20 分钟，再回来报到。' } }] })
});

const badFetch = async () => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify({ choices: [{ message: { content: '今天彻底休息吧。' } }] })
});

const incompleteFetch = async () => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify({ choices: [{ message: { content: '先去健身房，做完' } }] })
});

const chatFetch = async () => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify({ choices: [{ message: { content: '我在。今天先不用急着把所有事都解决。\n说说现在最挂心的那一件。' } }] })
});

const tooCuteFetch = async () => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify({ choices: [{ message: { content: '喵，今天先慢一点喵。' } }] })
});

const shortDecision = {
  goal: '降低开始门槛',
  move: 'offer_short_workout',
  reason: '今天不想练也可以降级，不需要硬撑完整计划。',
  options: [{ type: 'Lower', exercises: [{ name: 'Squat', target: '6-10 x 2' }] }],
  must_include: [],
  must_avoid: [],
  follow_up: null
};
const safeState = { risk_flags: {}, readiness: {}, recent_adherence: {}, relevant_memory: [] };
const shortDraft = '今天没电也正常。做短版就够：\nLower\n1. Squat 6-10 x 2\n完成就算赢，别补作业。';
const persona = { label: '猫猫', tone: 'cute_strict', language: 'zh-CN', max_reply_chars: 500 };

(async () => {
  setupConfig();
  resetDb({ confirmed: true });
  const info = status(config);
  assert(info.configured && info.api_key_set, 'LLM status should be configured without exposing the key.');
  const raw = await complete({ config, messages: [{ role: 'user', content: 'test' }], fetchImpl: okFetch });
  assert(raw.ok && raw.text.includes('20'), 'OpenAI-compatible response parsing failed.');
  const planFetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: '今天就做降级版。\nLower\n1. Squat 6-10 x 2\n完成就算赢，别补作业。' } }] }) });
  const polished = await polishReply({ scene: 'user_lazy', draft: shortDraft, userText: '不想练', state: safeState, decision: shortDecision, persona, config, fetchImpl: planFetch });
  assert(polished.used && polished.text.includes('Squat'), 'Allowed polish should preserve the verified short workout.');
  const rejected = await polishReply({ scene: 'user_lazy', draft: shortDraft, userText: '不想练', state: safeState, decision: shortDecision, persona, config, fetchImpl: badFetch });
  assert(!rejected.used && rejected.text === shortDraft && rejected.reason === 'fact_guard', 'Fact guard should reject a reply that drops the plan.');
  const incomplete = await polishReply({ scene: 'user_lazy', draft: shortDraft, userText: '不想练', state: safeState, decision: shortDecision, persona, config, fetchImpl: incompleteFetch });
  assert(!incomplete.used && incomplete.reason === 'incomplete_reply', 'Incomplete LLM text should fall back to the deterministic draft.');

  const contract = buildRenderContract({ scene: 'user_lazy', draft: shortDraft, state: safeState, decision: shortDecision, persona });
  assert(contract.required_literal_fragments.includes('Squat') && contract.required_literal_fragments.includes('6-10 x 2'), 'Rendering contract must protect plan names and targets.');

  const chatDecision = { goal: '陪伴', move: 'ask_for_missing_context', reason: '先听用户说。', options: [], must_include: [], must_avoid: [], follow_up: null };
  const chatDraft = '我在。\n今天先慢一点。';
  const toneRejected = await polishReply({ scene: 'chat', draft: chatDraft, userText: '今天有点烦', state: safeState, decision: chatDecision, persona, config, fetchImpl: tooCuteFetch });
  assert(!toneRejected.used && toneRejected.reason === 'tone_guard', 'Overly cute catgirl phrasing must fall back to the deterministic draft.');

  const runtimeConfig = loadConfig();
  runtimeConfig.llm = { ...config.llm, polish_scenes: ['chat'] };
  const result = await handleUnderstanding({
    text: '今天有点烦。',
    config: runtimeConfig,
    fetchImpl: chatFetch,
    understanding: understanding({ intent: 'chat', operation: 'none', confidence: 0.9, entities: { text: '今天有点烦。' } })
  });
  assert(result.renderer.mode === 'llm' && result.reply.includes('最挂心'), 'Orchestrator must use the constrained LLM renderer on an allowed live reply path.');
  const outbound = withDb(db => db.prepare("SELECT parsed_intent FROM chat_events WHERE direction = 'out' ORDER BY id DESC LIMIT 1").get());
  assert(JSON.parse(outbound.parsed_intent).renderer.mode === 'llm', 'Outbound event metadata must record the renderer that produced the reply.');
  console.log('LLM adapter and fallback test passed.');
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
