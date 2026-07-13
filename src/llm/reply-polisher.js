const { complete, isEnabled } = require('./client');
const logger = require('../utils/logger');

const DEFAULT_SCENES = new Set(['chat', 'casual_greeting', 'user_lazy', 'user_anxious']);

async function polishReply({ scene, draft, userText, facts, config, fetchImpl } = {}) {
  if (!isEnabled(config) || !allowedScene(scene, config)) return { text: draft, used: false, reason: 'disabled_or_scene' };
  const result = await complete({
    config,
    fetchImpl,
    messages: [
      {
        role: 'system',
        content: [
          '你是本地私人健身助理的中文表达层。',
          '人格：聪明、可靠、温柔但会督促的猫娘；自然，不要每句都加喵，不要夹子音。',
          '只润色表达，不新增、删除或修改任何事实、数字、计划和健康结论。',
          '回复适合微信，2-4 个短行，不使用 Markdown 表格，不解释自己的工作过程。',
          '只返回最终回复，最多 300 个中文字符。'
        ].join('\n')
      },
      {
        role: 'user',
        content: JSON.stringify({ scene, userText: userText || '', draft, state: publicFacts(facts) }, null, 2)
      }
    ]
  });
  if (!result.ok) {
    logger.error('llm polish fallback', { scene, reason: result.reason, detail: result.detail });
    return { text: draft, used: false, reason: result.reason };
  }
  const text = sanitize(result.text);
  if (!text || !numbersPreserved(draft, text) || !isCompleteReply(text)) {
    const reason = !isCompleteReply(text) ? 'incomplete_reply' : 'fact_guard';
    logger.error('llm polish rejected', { scene, reason });
    return { text: draft, used: false, reason };
  }
  return { text, used: true, provider: result.provider, model: result.model };
}

function allowedScene(scene, config) {
  const configured = config.llm?.polish_scenes;
  return Array.isArray(configured) ? configured.includes(scene) : DEFAULT_SCENES.has(scene);
}

function numbersPreserved(draft, output) {
  const numbers = String(draft).match(/\d+(?:\.\d+)?/g) || [];
  return numbers.every(number => output.includes(number));
}

function sanitize(text) {
  return String(text || '').replace(/^```(?:\w+)?\s*|\s*```$/g, '').trim().slice(0, 500);
}

function isCompleteReply(text) {
  const value = String(text || '').trim();
  if (!value) return false;
  const last = value.at(-1);
  if (!/[。！？.!?~～）)]/.test(last)) return false;
  return !/(?:做完|完成|然后|因为|所以|但是|如果|可以|需要|记得|先去|回来|一下|再来)$/.test(value);
}

function publicFacts(facts = {}) {
  const context = facts.context || {};
  return {
    date: context.date || null,
    isTrainingDay: context.isTrainingDay ?? null,
    workoutType: context.workoutType || null,
    missedWeight: context.missedWeight ?? null,
    missedMeal: context.missedMeal ?? null
  };
}

module.exports = { polishReply, allowedScene, numbersPreserved, sanitize, isCompleteReply };
