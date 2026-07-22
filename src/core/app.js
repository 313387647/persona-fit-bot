const { logicalDate, formatDateTime } = require('../utils/date');
const { loadConfig, setupConfig, configStatus } = require('../utils/config');
const { validateConfig } = require('../utils/validators');
const { initDb, dbPath, withDb, tableCounts, backupDb, resetDb } = require('../db/db');
const { route } = require('./intent-router');
const { render } = require('./response-renderer');
const { normalizeIncomingPayload } = require('./incoming');
const { buildContext } = require('./context-builder');
const weight = require('../services/weight-service');
const meals = require('../services/meal-service');
const workouts = require('../services/workout-service');
const reminders = require('../services/reminder-service');
const summary = require('../services/summary-service');
const exporter = require('../services/export-service');
const gymMigration = require('../services/gym-migration-service');
const foodVision = require('../llm/food-vision');
const llm = require('../llm/client');
const channel = require('../channels');
const skills = require('./skill-manager');
const orchestrator = require('./orchestrator');
const { buildCoachingState } = require('../state/coaching-state-service');
const { evaluateSafety } = require('../coaching/safety-policy');
const { planReminder } = require('../reminders/reminder-planner');
const { renderDecision } = require('../persona/persona-renderer');
const commitments = require('../memory/commitment-service');
const { evaluateProactiveMessage } = require('../reminders/proactive-message-policy');
const { configureInteractive } = require('./config-wizard');
const logger = require('../utils/logger');

async function setup() {
  const created = setupConfig();
  return `Setup complete. Created: ${created.length ? created.join(', ') : 'none'}`;
}

async function configure() { return configureInteractive(); }

function validate() {
  const config = loadConfig();
  const issues = validateConfig(config);
  return issues.length ? `Config issues:\n${issues.map(x => `- ${x}`).join('\n')}` : 'Config valid.';
}

function doctor({ json = false } = {}) {
  const checks = [];
  const configs = configStatus();
  checks.push({ name: 'config', ok: configs.every(c => c.exists), detail: configs.filter(c => !c.exists).map(c => c.name).join(', ') || 'ok' });

  let config = null;
  try {
    config = loadConfig();
    const issues = validateConfig(config);
    checks.push({ name: 'config_schema', ok: issues.length === 0, detail: issues.length ? issues.join('; ') : 'ok' });
  } catch (error) {
    checks.push({ name: 'config_load', ok: false, detail: error.message });
  }

  try {
    withDb(db => db.prepare('SELECT value FROM app_meta WHERE key = ?').get('schema_version'));
    checks.push({ name: 'database', ok: true, detail: dbPath() });
  } catch (error) {
    checks.push({ name: 'database', ok: false, detail: error.message });
  }

  if (config) {
    const channelInfo = channel.status(config);
    checks.push({ name: 'channel', ok: channelInfo.selected_status.ok, detail: channelInfo.selected_status.ok ? channelInfo.selected : `${channelInfo.selected}: ${channelInfo.selected_status.reason || 'unavailable'}; console fallback is diagnostic only` });
    checks.push({ name: 'active_skill', ok: true, detail: config.persona.active_skill });
    checks.push({ name: 'skills', ok: true, detail: `${skills.listSkills().length} installed` });
    const llmInfo = llm.status(config);
    checks.push({ name: 'llm', ok: !llmInfo.enabled || llmInfo.configured, detail: llmInfo.enabled ? `${llmInfo.provider}/${llmInfo.model || 'model missing'}` : 'disabled' });
  }

  if (json) return JSON.stringify(checks, null, 2);
  return checks.map(c => `${c.ok ? 'OK' : 'WARN'} ${c.name}: ${c.detail}`).join('\n');
}

function initDatabase() {
  return `Database initialized: ${initDb()}`;
}

function counts() {
  return JSON.stringify(tableCounts(), null, 2);
}

function databaseSummary() {
  return JSON.stringify(summary.databaseSummary(), null, 2);
}

function backupDatabase() {
  return `Database backed up: ${backupDb()}`;
}

function resetDatabase({ confirmed = false } = {}) {
  return `Database reset: ${resetDb({ confirmed })}`;
}

function exportDatabase() {
  return JSON.stringify(exporter.exportData(), null, 2);
}

function importDatabase(file, { confirmed = false } = {}) {
  return JSON.stringify(exporter.importData(file, { confirmed }), null, 2);
}

function migrateGym(source, { confirmed = false } = {}) {
  return JSON.stringify(gymMigration.migrateGym(source, { confirmed }), null, 2);
}

async function testChannel() {
  const config = loadConfig();
  return JSON.stringify(await channel.test(config), null, 2);
}

function channelStatus() {
  const config = loadConfig();
  return JSON.stringify(channel.status(config), null, 2);
}

function llmStatus() {
  return JSON.stringify(llm.status(loadConfig()), null, 2);
}

async function testLlm() {
  const config = loadConfig();
  const result = await llm.complete({ config, messages: [{ role: 'user', content: '只回复：LLM_OK' }] });
  return JSON.stringify(result.ok ? { ok: true, provider: result.provider, model: result.model, text: result.text } : result, null, 2);
}

function validateSkills() {
  return JSON.stringify(skills.validateSkills(), null, 2);
}

function createSkill(name, options = {}) {
  return JSON.stringify(skills.createSkill(name, options), null, 2);
}


async function handleIncoming(input) {
  const payload = normalizeIncomingPayload(input);
  if (payload.type === 'reminder') {
    const reply = await handleReminder(payload.event, false);
    return { reply, actions: [{ type: 'reminder', event: payload.event }], payload };
  }
  if (payload.type === 'image') {
    const config = withRuntimeContext(loadConfig(), payload.channel_context);
    const analysis = foodVision.analyzeFoodImage({
      imagePath: payload.image_path,
      hint: payload.text,
      config: config.llm?.food_vision || {}
    });
    if (analysis.ok) {
      const result = await orchestrator.handleImage({ text: payload.text || '', imagePath: payload.image_path, analysis, channelContext: payload.channel_context });
      return { reply: result.reply, actions: [{ type: result.action.type || 'meal_image_processed', source: analysis.source, confidence: analysis.confidence, pending_confirmation: result.understanding.requires_confirmation }], payload };
    }
    const reply = imageFailureReply(analysis.status);
    withDb(db => db.prepare(`
      INSERT INTO chat_events(direction, event_type, text, image_path, parsed_intent, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('in', 'image', payload.text || '', payload.image_path, JSON.stringify({ type: 'meal_photo', status: analysis.status || 'vision_not_configured' }), formatDateTime(new Date(), config)));
    await channel.send(reply, config);
    return { reply, actions: [{ type: 'image_received', status: analysis.status || 'vision_not_configured' }], payload };
  }
  const reply = await handleMessage(payload.text || '', { channelContext: payload.channel_context });
  return { reply, actions: [{ type: 'message_handled' }], payload };
}

async function handleDueFollowups() {
  const config = loadConfig();
  const max = Number(config.persona?.coaching_policy?.follow_up_limit_per_day || 2);
  commitments.expireExhaustedFollowups({ max, config });
  const due = commitments.dueFollowups({ max, config });
  const results = [];
  for (const commitment of due) {
    if (commitmentSatisfied(commitment)) {
      commitments.completeCommitments(commitment.target_date, commitment.commitment_type, config);
      results.push({ commitmentId: commitment.id, status: 'completed' });
      continue;
    }
    const date = logicalDate(new Date(), config);
    const state = buildCoachingState({ date, config });
    state.safety = evaluateSafety(state);
    const proactive = evaluateProactiveMessage({ date, state, config, eventType: 'commitment_followup' });
    if (!proactive.allow) {
      commitments.deferFollowup(commitment.id, proactive.reason, { config });
      results.push({ commitmentId: commitment.id, status: 'deferred', reason: proactive.reason });
      continue;
    }
    const message = followupMessage(commitment, state);
    const delivery = await channel.send(message, config);
    if (delivery.ok) {
      commitments.markFollowup(commitment.id, 'sent', { message, delivery }, { config });
      withDb(db => db.prepare("INSERT INTO chat_events(direction, event_type, text, parsed_intent, created_at) VALUES ('out', 'commitment_followup', ?, ?, ?)").run(message, JSON.stringify({ commitment_id: commitment.id, delivery: 'sent' }), formatDateTime(new Date(), config)));
      results.push({ commitmentId: commitment.id, status: 'sent', message });
    } else {
      commitments.deferFollowup(commitment.id, 'delivery_failed', { config });
      logger.error('commitment follow-up delivery failed', { commitment_id: commitment.id, reason: delivery.reason || delivery.fallback_reason });
      results.push({ commitmentId: commitment.id, status: 'deferred', reason: 'delivery_failed' });
    }
  }
  return results;
}

function commitmentSatisfied(commitment) {
  return withDb(db => {
    if (commitment.commitment_type === 'workout') return Boolean(db.prepare('SELECT id FROM workouts WHERE date = ? LIMIT 1').get(commitment.target_date));
    if (commitment.commitment_type === 'weight') return Boolean(db.prepare('SELECT id FROM weight_logs WHERE date = ? LIMIT 1').get(commitment.target_date));
    return Boolean(db.prepare('SELECT id FROM meals WHERE date = ? LIMIT 1').get(commitment.target_date));
  });
}

function followupMessage(commitment, state = {}) {
  if (commitment.commitment_type === 'weight') return '你之前说今天会称重。还没来得及也没关系，明早补一次就行；要改时间直接告诉我。';
  if (commitment.commitment_type === 'record') return '你之前说会补记录。现在方便补一条吗？不方便就改时间，我不会追着催。';
  if (state.safety?.pain || state.safety?.high_rpe) return '你之前约了训练，但当前恢复状态不适合硬顶。今天可以改成恢复、短版或改期，告诉我你的选择。';
  return '你之前说会去训练。现在还方便吗？可以做短版、改期，或者今天恢复，直接选一个就行。';
}

async function handleMessage(text, { channelContext = null } = {}) {
  return (await orchestrator.handleText({ text, channelContext })).reply;
}

async function handleReminder(eventType, force = false) {
  const config = loadConfig();
  const date = logicalDate(new Date(), config);
  const state = buildCoachingState({ date, config });
  state.safety = evaluateSafety(state);
  const planned = planReminder({ eventType, state, date, config });
  if (!planned.send && !force) return `提醒已跳过：${planned.reason}`;
  if (planned.reason === 'duplicate' && !force) {
    const duplicate = reminders.prepareReminder({ eventType, date, config, context: state.context, force: false });
    const message = render(duplicate.scene, duplicate.facts, config);
    // The CLI still shows the duplicate reason during a manual test, while the
    // scheduled WeChat path stays silent and never sends a duplicate nudge.
    if (channel.status(config).selected === 'console') console.log(message);
    return message;
  }
  if (planned.reason === 'commitment' && !force) {
    const message = '你之前说今天会训练。现在还方便去吗？\n不方便就直接说改期或今天不练，我会按你的选择调整，不追着催。';
    await deliverReminder({ eventType, date, message, config, reason: 'commitment' });
    return message;
  }
  if (planned.scene === 'recovery_reminder') {
    const message = renderDecision({ decision: planned.decision, state });
    await deliverReminder({ eventType, date, message, config, reason: 'recovery' });
    return message;
  }
  const context = state.context;
  const prepared = reminders.prepareReminder({ eventType, date, config, context, force });
  const message = render(prepared.scene, prepared.facts, config);
  if (prepared.skipped) return message;
  await deliverReminder({ eventType, date, message, config, reason: 'scheduled' });
  return message;
}

async function deliverReminder({ eventType, date, message, config, reason = 'scheduled' }) {
  const delivery = await channel.send(message, config);
  reminders.recordDelivery(eventType, date, message, delivery, config);
  withDb(db => db.prepare("INSERT INTO chat_events(direction, event_type, text, parsed_intent, created_at) VALUES ('out', ?, ?, ?, ?)")
    .run(`reminder:${eventType}`, message, JSON.stringify({ reason, delivery: delivery.ok ? 'sent' : 'failed' }), formatDateTime(new Date(), config)));
  if (delivery.ok) logger.reminder('reminder delivered', { eventType, date, reason, channel: delivery.channel });
  else logger.error('reminder delivery failed', { eventType, date, reason, error: delivery.reason || delivery.fallback_reason });
  return delivery;
}

async function retryFailedReminders() {
  const config = loadConfig();
  const date = logicalDate(new Date(), config);
  const failed = reminders.failedReminders(date, { maxAttempts: 3 });
  const results = [];
  for (const reminder of failed) {
    const delivery = await channel.send(reminder.message, config);
    reminders.recordDelivery(reminder.event_type, date, reminder.message, delivery, config);
    if (delivery.ok) logger.reminder('reminder retry delivered', { eventType: reminder.event_type, date, attempt: Number(reminder.delivery_attempts || 0) + 1 });
    else logger.error('reminder retry failed', { eventType: reminder.event_type, date, attempt: Number(reminder.delivery_attempts || 0) + 1, error: delivery.reason || delivery.fallback_reason });
    results.push({ eventType: reminder.event_type, status: delivery.ok ? 'sent' : 'failed' });
  }
  return results;
}

function startChannelListener() {
  const config = loadConfig();
  return channel.start(config, handleIncoming);
}

function withRuntimeContext(config, channelContext) {
  if (channelContext && config.channels?.wechat) config.channels.wechat.runtime_context = channelContext;
  return config;
}

function imageFailureReply(status) {
  if (status === 'missing_image_path') return '收到图片了，但接入端没有提供可读取的图片路径。我先不乱估，补一句文字描述也可以。';
  return '收到图片了。图片识别还没有配置，我先不乱估。可以补一句文字描述，我会按文字记录。';
}

module.exports = { setup, configure, validate, doctor, initDatabase, counts, databaseSummary, backupDatabase, resetDatabase, exportDatabase, importDatabase, migrateGym, testChannel, channelStatus, llmStatus, testLlm, validateSkills, createSkill, handleIncoming, handleMessage, handleReminder, handleDueFollowups, retryFailedReminders, startChannelListener, skills, dbPath };
