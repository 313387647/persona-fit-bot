const { complete, isEnabled } = require('./client');
const logger = require('../utils/logger');

const DEFAULT_SCENES = new Set(['chat', 'casual_greeting', 'user_anxious', 'user_lazy', 'ask_plan', 'user_fatigued', 'daily_checkin', 'reschedule_request', 'workout_log', 'meal_log', 'weight_log']);
const RENDERABLE_MOVES = new Set(['ask_for_missing_context', 'acknowledge_and_continue', 'request_record', 'offer_full_workout', 'offer_short_workout', 'offer_reschedule', 'recommend_recovery', 'suggest_next_meal', 'celebrate_consistency', 'review_and_restart']);

async function polishReply({ scene, draft, userText, state, decision, persona, config, fetchImpl } = {}) {
  const contract = buildRenderContract({ scene, draft, state, decision, persona });
  if (!isEnabled(config) || !allowedScene(scene, config)) return { text: draft, used: false, reason: 'disabled_or_scene', contract };
  if (!isPolishableDecision(contract)) return { text: draft, used: false, reason: 'guarded_decision', contract };
  const result = await complete({
    config,
    fetchImpl,
    maxTokens: Number(config.llm?.render_max_tokens || 800),
    messages: [
      {
        role: 'system',
        content: [
          '你是本地私人健身助理的受限中文表达渲染器，不是教练决策器。',
          '只能改写 deterministic_draft 的语气和句式；不能新增、删除或改变训练计划、动作、数字、时间、健康结论、下一步或跟进安排。',
          'required_literal_fragments 中的每一项必须原样保留。若不能满足，直接原样返回 deterministic_draft。',
          '人格遵循 contract.persona：自然、简洁、有陪伴感；不要过度卖萌、不要夹子音、不要解释系统工作。猫娘语气整条最多一个“喵”。',
          '回复适合微信，不使用 Markdown 表格或代码块，只返回最终回复。'
        ].join('\n')
      },
      {
        role: 'user',
        content: JSON.stringify({ ...contract, user_text: userText || '' }, null, 2)
      }
    ]
  });
  if (!result.ok) {
    logger.error('llm polish fallback', { scene, reason: result.reason, detail: result.detail });
    return { text: draft, used: false, reason: result.reason, contract };
  }
  const text = sanitize(result.text);
  if (!text || !isCompleteReply(text) || text.length > contract.persona.max_reply_chars || !factsPreserved(draft, text, contract) || !toneWithinPolicy(text, contract.persona)) {
    const reason = !isCompleteReply(text) ? 'incomplete_reply' : text.length > contract.persona.max_reply_chars ? 'length_guard' : !factsPreserved(draft, text, contract) ? 'fact_guard' : 'tone_guard';
    logger.error('llm polish rejected', { scene, reason });
    return { text: draft, used: false, reason, contract };
  }
  return { text, used: true, provider: result.provider, model: result.model, contract };
}

function allowedScene(scene, config) {
  const configured = config.llm?.polish_scenes;
  return Array.isArray(configured) ? configured.includes(scene) : DEFAULT_SCENES.has(scene);
}

function numbersPreserved(draft, output) {
  return JSON.stringify(numberTokens(draft)) === JSON.stringify(numberTokens(output));
}

function sanitize(text) {
  return String(text || '').replace(/^```(?:\w+)?\s*|\s*```$/g, '').trim();
}

function isCompleteReply(text) {
  const value = String(text || '').trim();
  if (!value) return false;
  const last = value.at(-1);
  if (!/[。！？.!?~～）)]/.test(last)) return false;
  return !/(?:做完|完成|然后|因为|所以|但是|如果|可以|需要|记得|先去|回来|一下|再来)$/.test(value);
}

function buildRenderContract({ scene, draft, state = {}, decision = {}, persona = {} } = {}) {
  const plan = decision.options?.find(option => option?.exercises) || null;
  const profile = {
    label: persona.label || 'Coach',
    tone: persona.tone || 'neutral',
    language: persona.language || 'zh-CN',
    max_reply_chars: Number(persona.max_reply_chars || 500)
  };
  const protectedFragments = unique([
    ...(decision.must_include || []),
    ...(decision.options || []).filter(option => typeof option === 'string'),
    ...(plan ? [plan.type, ...plan.exercises.flatMap(exercise => [exercise.name, exercise.target])] : [])
  ]);
  return {
    scene,
    persona: profile,
    deterministic_draft: draft || '',
    coach_decision: {
      goal: decision.goal || null,
      move: decision.move || null,
      reason: decision.reason || null,
      must_include: decision.must_include || [],
      must_avoid: decision.must_avoid || [],
      follow_up: decision.follow_up || null
    },
    verified_state: {
      journey_stage: state.journey_stage || null,
      priority: state.priority || null,
      readiness: pickReadiness(state.readiness),
      risk_flags: state.risk_flags || {},
      recent_adherence: pickAdherence(state.recent_adherence),
      relevant_memory: (state.relevant_memory || []).map(item => ({ category: item.category, label: item.content?.label || null })).filter(item => item.label)
    },
    verified_plan: plan ? { type: plan.type || null, exercises: plan.exercises.map(exercise => ({ name: exercise.name, target: exercise.target })) } : null,
    required_literal_fragments: protectedFragments
  };
}

function factsPreserved(draft, output, contract) {
  return numbersPreserved(draft, output) && contract.required_literal_fragments.every(fragment => output.includes(fragment));
}

function isPolishableDecision(contract) { return RENDERABLE_MOVES.has(contract.coach_decision.move); }

function numberTokens(value) {
  return (String(value || '').match(/\d+(?:\.\d+)?/g) || []).sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
}

function pickReadiness(readiness = {}) {
  const fields = ['sleep_hours', 'energy', 'soreness', 'pain', 'available_minutes', 'work_stress'];
  return Object.fromEntries(fields.filter(field => readiness[field] != null).map(field => [field, readiness[field]]));
}

function pickAdherence(adherence = {}) {
  return { interruption_days: adherence.interruption_days ?? null, training_days_7: adherence.training_days_7 ?? null };
}

function unique(values) {
  return [...new Set(values.map(value => String(value || '').trim()).filter(Boolean))];
}

function toneWithinPolicy(text, persona = {}) {
  if (!String(persona.tone || '').includes('cute')) return true;
  return (String(text).match(/喵/g) || []).length <= 1;
}

module.exports = { polishReply, allowedScene, numbersPreserved, sanitize, isCompleteReply, buildRenderContract, factsPreserved, isPolishableDecision, toneWithinPolicy };
