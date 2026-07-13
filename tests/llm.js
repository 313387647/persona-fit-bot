process.env.PERSONA_FIT_LLM = 'on';
process.env.TEST_LLM_KEY = 'test-key';

const { complete, status } = require('../src/llm/client');
const { polishReply } = require('../src/llm/reply-polisher');

const config = {
  llm: {
    enabled: true,
    provider: 'openai_compatible',
    base_url: 'https://example.test/v1',
    api_key_env: 'TEST_LLM_KEY',
    model: 'test-model',
    polish_scenes: ['user_lazy']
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

(async () => {
  const info = status(config);
  assert(info.configured && info.api_key_set, 'LLM status should be configured without exposing the key.');
  const raw = await complete({ config, messages: [{ role: 'user', content: 'test' }], fetchImpl: okFetch });
  assert(raw.ok && raw.text.includes('20'), 'OpenAI-compatible response parsing failed.');
  const polished = await polishReply({ scene: 'user_lazy', draft: '先走 20 分钟。', userText: '不想练', facts: {}, config, fetchImpl: okFetch });
  assert(polished.used && polished.text.includes('20'), 'Allowed polish should use a fact-preserving response.');
  const rejected = await polishReply({ scene: 'user_lazy', draft: '先走 20 分钟。', userText: '不想练', facts: {}, config, fetchImpl: badFetch });
  assert(!rejected.used && rejected.text === '先走 20 分钟。', 'Fact guard should fall back to the deterministic draft.');
  const incomplete = await polishReply({ scene: 'user_lazy', draft: '先去健身房，完成前三个动作。', userText: '不想练', facts: {}, config, fetchImpl: incompleteFetch });
  assert(!incomplete.used && incomplete.reason === 'incomplete_reply', 'Incomplete LLM text should fall back to the deterministic draft.');
  console.log('LLM adapter and fallback test passed.');
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
