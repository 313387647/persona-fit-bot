const crypto = require('crypto');
const { logicalDate } = require('../utils/date');
const { loadConfig } = require('../utils/config');
const { canWrite, needsClarification } = require('../understanding/confidence-policy');
const { understanding: makeUnderstanding } = require('../understanding/schemas');
const { parseMessage } = require('../understanding/parse-message');
const { execute } = require('../actions/action-executor');
const { buildCoachingState } = require('../state/coaching-state-service');
const { evaluateSafety } = require('../coaching/safety-policy');
const { decide } = require('../coaching/decision-engine');
const { validateDecision } = require('../coaching/decision-validator');
const { renderDecision } = require('../persona/persona-renderer');
const { polishReply } = require('../llm/reply-polisher');
const { activeSkill } = require('./skill-manager');
const events = require('../services/event-log-service');
const { remember, relevantByCategory, forget } = require('../memory/conversation-memory-service');
const { observeCoachingMemory, stageShortWorkout, recordCompletedStrategy } = require('../memory/coaching-memory-service');
const { completeCommitments } = require('../memory/commitment-service');
const channel = require('../channels');

async function handleText({ text, channelContext = null, fetchImpl } = {}) {
  const config = loadConfig();
  const parsed = await parseMessage({ text, config });
  return handleUnderstanding({ text, channelContext, config, understanding: continuePendingMeal(text, parsed, config), fetchImpl });
}

async function handleImage({ text = '', imagePath, analysis, channelContext = null, fetchImpl } = {}) {
  const config = loadConfig();
  const confidence = imageConfidence(analysis.confidence);
  const parsed = makeUnderstanding({
    intent: 'meal_photo', operation: 'create', confidence,
    entities: { text, meal_type: /晚饭|晚餐|dinner/i.test(text) ? 'dinner' : 'lunch', image_path: imagePath, vision_confidence: analysis.confidence },
    write_operation: { type: 'log_meal_image', meal_type: /晚饭|晚餐|dinner/i.test(text) ? 'dinner' : 'lunch', source: analysis.source, image_path: imagePath, items: analysis.items, confidence: analysis.confidence, note: text || analysis.note },
    requires_confirmation: confidence < 0.8, source: 'vision'
  });
  return handleUnderstanding({ text, imagePath, channelContext, config, understanding: parsed, eventType: 'image', fetchImpl });
}

async function handleUnderstanding({ text, imagePath = null, channelContext = null, config, understanding, eventType = 'message', fetchImpl } = {}) {
  const date = logicalDate(new Date(), config); const correlationId = crypto.randomUUID();
  const memoryObservations = observeCoachingMemory(text, date, config);
  if (memoryObservations.length) {
    understanding.memory_observations = memoryObservations;
    events.recordEvent({ correlationId, direction: 'system', eventType: 'coaching_memory_updated', payload: memoryObservations, status: 'done', config });
  }
  events.recordChat({ direction: 'in', eventType, text, imagePath, parsedIntent: understanding, config });
  events.recordEvent({ correlationId, direction: 'in', eventType: 'message_understood', payload: understanding, config });
  let state = withSignals(buildCoachingState({ date, config }), understanding.state_signals); const stateBeforeAction = state;
  let action = { executed: false };
  let strategyOutcome = null;
  const shouldStageConfirmation = understanding.intent === 'reschedule_request' && Number(understanding.confidence) >= 0.8;
  const observation = observationWrite(understanding);
  const executableUnderstanding = observation || understanding;
  if (observation || canWrite(understanding) || shouldStageConfirmation) {
    action = execute({ understanding: executableUnderstanding, date, workoutType: state.context.workoutType, config });
    if (action.type === 'log_workout') {
      strategyOutcome = recordCompletedStrategy(date, config);
      completeCommitments(date, 'workout', config);
    }
    if (understanding.intent === 'weight_log') completeCommitments(date, 'weight', config);
    events.recordEvent({ correlationId, direction: 'system', eventType: 'action_executed', payload: action, status: action.executed ? 'done' : 'skipped', config });
    if (strategyOutcome) events.recordEvent({ correlationId, direction: 'system', eventType: 'strategy_outcome_recorded', payload: strategyOutcome, status: 'done', config });
    state = withSignals(buildCoachingState({ date, config }), understanding.state_signals);
    state.interruption_days_before_action = stateBeforeAction.interruption_days;
    state.had_active_workout_commitment = stateBeforeAction.active_commitment?.commitment_type === 'workout';
  }
  let decision = needsClarification(understanding) ? clarificationDecision(understanding) : decide({ understanding, state, config });
  const checked = validateDecision(decision, state.safety); decision = checked.decision;
  if (decision.move === 'offer_short_workout' && decision.options?.[0]?.exercises?.length) {
    stageShortWorkout(date, config);
    events.recordEvent({ correlationId, direction: 'system', eventType: 'strategy_staged', payload: { strategy: 'short_workout', date }, status: 'done', config });
  }
  events.recordDecision({ correlationId, date, state, decision, safety: { issues: checked.issues, ...state.safety }, config });
  const draft = renderDecision({ decision, state, action, understanding, config, styleSeed: correlationId });
  const renderer = await polishReply({ scene: renderingScene(understanding, decision), draft, userText: text, state, decision, persona: activeSkill(config).profile, config, fetchImpl });
  const reply = renderer.text;
  const rendererMeta = { mode: renderer.used ? 'llm' : 'deterministic', reason: renderer.reason || null, provider: renderer.provider || null, model: renderer.model || null };
  events.recordChat({ direction: 'out', eventType: 'reply', text: reply, parsedIntent: { decision: decision.move, renderer: rendererMeta }, config });
  events.recordEvent({ correlationId, direction: 'out', eventType: 'reply_sent', payload: { reply, decision, renderer: rendererMeta }, config });
  remember('latest_interaction', 'interaction', { intent: understanding.intent, decision: decision.move }, date, null, config);
  if (needsClarification(understanding) && understanding.intent === 'meal_log') remember('pending_meal_text', 'pending_meal', { date }, date, `${date} 23:59:59`, config);
  if (needsClarification(understanding) && understanding.intent === 'meal_photo') remember('pending_meal_image', 'pending_meal', { date, operation: understanding.write_operation }, date, `${date} 23:59:59`, config);
  if (action.type === 'log_meal_text' || action.type === 'log_meal_image') { forget('pending_meal_text'); forget('pending_meal_image'); }
  await channel.send(reply, channelContext ? { ...config, channels: { ...config.channels, wechat: { ...config.channels.wechat, runtime_context: channelContext } } } : config);
  return { reply, understanding, state, decision, action, renderer: rendererMeta, correlationId };
}

// A question can still be a reliable report of today's readiness. Persist only
// explicitly parsed check-in fields; the query itself never becomes a workout or meal record.
function observationWrite(understanding) {
  if (understanding.operation !== 'query' || !Object.keys(understanding.state_signals || {}).length) return null;
  return {
    ...understanding,
    confidence: 0.99,
    requires_confirmation: false,
    write_operation: { type: 'upsert_checkin', values: understanding.state_signals }
  };
}

function withSignals(state, signals = {}) {
  if (!Object.keys(signals).length) { state.safety = evaluateSafety(state); return state; }
  state.readiness = { ...(state.readiness || {}), ...signals };
  state.risk_flags = { ...state.risk_flags, pain: Number(state.readiness.pain || 0) >= 4 };
  state.safety = evaluateSafety(state);
  return state;
}

function clarificationDecision(understanding) {
  const image = understanding.intent === 'meal_photo';
  return { goal: '避免误记', move: 'ask_for_missing_context', reason: image ? '图片识别把握不够，先确认再记录。' : '识别置信度不足，先确认再写入。', options: [], must_include: [image ? '确认图片中的食物' : '确认食物或数值'], must_avoid: ['写入数据库'], follow_up: null };
}

function imageConfidence(value) { if (typeof value === 'number') return value; if (value === 'high' || value === 'mock') return 0.9; if (value === 'medium') return 0.65; return 0.45; }
function renderingScene(understanding, decision) {
  if (decision.move === 'offer_short_workout') return 'user_lazy';
  return understanding.intent || 'chat';
}

function continuePendingMeal(text, parsed, config = {}) {
  const pending = relevantByCategory('pending_meal', 1, config)[0];
  if (!pending) return parsed;
  if (pending.content.operation && /^(?:确认|对|是|没错|可以)[。！!]?$/.test(String(text).trim())) return makeUnderstanding({ intent: 'meal_photo', operation: 'create', confidence: 0.95, entities: { text, meal_type: pending.content.operation.meal_type }, write_operation: pending.content.operation, source: 'pending_confirmation' });
  if (pending.content.date && parsed.intent === 'chat' && String(text).trim().length >= 2) return makeUnderstanding({ intent: 'meal_log', operation: 'create', confidence: 0.9, entities: { text, meal_type: 'lunch' }, write_operation: { type: 'log_meal_text', text }, source: 'pending_confirmation' });
  return parsed;
}
module.exports = { handleText, handleImage, handleUnderstanding, withSignals, imageConfidence, observationWrite, renderingScene };
