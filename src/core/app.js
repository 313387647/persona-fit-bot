const { logicalDate } = require('../utils/date');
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
const { polishReply } = require('../llm/reply-polisher');
const channel = require('../channels');
const skills = require('./skill-manager');

async function setup() {
  const created = setupConfig();
  return `Setup complete. Created: ${created.length ? created.join(', ') : 'none'}`;
}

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
    checks.push({ name: 'channel', ok: channelInfo.selected_status.ok || channelInfo.console_available, detail: `${channelInfo.selected}${channelInfo.selected_status.ok ? '' : ' -> console fallback'}` });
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
      const date = logicalDate();
      const facts = meals.logMeal({
        date,
        mealType: meals.inferMealType(payload.text),
        source: analysis.source,
        imagePath: payload.image_path,
        items: analysis.items,
        confidence: analysis.confidence,
        note: payload.text || analysis.note
      });
      const reply = render('meal_logged', { ...facts, context: buildContext(date, config) }, config);
      withDb(db => db.prepare(`
        INSERT INTO chat_events(direction, event_type, text, image_path, parsed_intent)
        VALUES (?, ?, ?, ?, ?)
      `).run('in', 'image', payload.text || '', payload.image_path, JSON.stringify({ type: 'meal_photo', provider: analysis.provider, confidence: analysis.confidence })));
      await channel.send(reply, config);
      return { reply, actions: [{ type: 'meal_logged', source: analysis.source, confidence: analysis.confidence }], payload };
    }
    const reply = imageFailureReply(analysis.status);
    withDb(db => db.prepare(`
      INSERT INTO chat_events(direction, event_type, text, image_path, parsed_intent)
      VALUES (?, ?, ?, ?, ?)
    `).run('in', 'image', payload.text || '', payload.image_path, JSON.stringify({ type: 'meal_photo', status: analysis.status || 'vision_not_configured' })));
    await channel.send(reply, config);
    return { reply, actions: [{ type: 'image_received', status: analysis.status || 'vision_not_configured' }], payload };
  }
  const reply = await handleMessage(payload.text || '', { channelContext: payload.channel_context });
  return { reply, actions: [{ type: 'message_handled' }], payload };
}

async function handleMessage(text, { channelContext = null } = {}) {
  const config = withRuntimeContext(loadConfig(), channelContext);
  const date = logicalDate();
  const context = buildContext(date, config);
  const intent = route(text);
  let scene;
  let facts;
  if (intent.type === 'weight_log') {
    scene = 'weight_logged';
    facts = { ...weight.logWeight({ date, weightKg: intent.weightKg, note: text }), context };
  } else if (intent.type === 'meal_text') {
    scene = 'meal_logged';
    facts = { ...meals.logMeal({ date, mealType: intent.mealType, items: meals.estimateText(intent.text), note: text }), context };
  } else if (intent.type === 'workout_done') {
    scene = 'workout_logged';
    facts = { ...workouts.logWorkout({ date, workoutType: context.workoutType, exercises: intent.exercises, rpe: intent.rpe, notes: text }), context };
  } else if (intent.type === 'ask_plan') {
    scene = 'training_card';
    facts = { workoutCard: workouts.workoutCard(config, date, true), context };
  } else if (['user_lazy', 'user_anxious', 'casual_greeting', 'chat'].includes(intent.type)) {
    scene = intent.type;
    facts = { text, context };
  } else {
    scene = 'chat';
    facts = { text, context };
  }
  const draft = render(scene, facts, config);
  const polished = await polishReply({ scene, draft, userText: text, facts, config });
  const reply = polished.text;
  withDb(db => db.prepare(`
    INSERT INTO chat_events(direction, event_type, text, parsed_intent)
    VALUES (?, ?, ?, ?)
  `).run('in', 'message', text, JSON.stringify(intent)));
  await channel.send(reply, config);
  return reply;
}

async function handleReminder(eventType, force = false) {
  const config = loadConfig();
  const date = logicalDate();
  const context = buildContext(date, config);
  const prepared = reminders.prepareReminder({ eventType, date, config, context, force });
  const message = render(prepared.scene, prepared.facts, config);
  const result = reminders.finalizeReminder({ eventType, date, message, skipped: prepared.skipped });
  await channel.send(result.message, config);
  return result.message;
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

module.exports = { setup, validate, doctor, initDatabase, counts, databaseSummary, backupDatabase, resetDatabase, exportDatabase, importDatabase, migrateGym, testChannel, channelStatus, llmStatus, testLlm, validateSkills, createSkill, handleIncoming, handleMessage, handleReminder, startChannelListener, skills, dbPath };
