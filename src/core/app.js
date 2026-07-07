const { logicalDate } = require('../utils/date');
const { loadConfig, setupConfig } = require('../utils/config');
const { initDb, dbPath, withDb } = require('../db/db');
const { route } = require('./intent-router');
const { render } = require('./response-renderer');
const weight = require('../services/weight-service');
const meals = require('../services/meal-service');
const workouts = require('../services/workout-service');
const reminders = require('../services/reminder-service');
const channel = require('../channels');
const skills = require('./skill-manager');

async function setup() {
  const created = setupConfig();
  return `Setup complete. Created: ${created.length ? created.join(', ') : 'none'}`;
}

function doctor() {
  const config = loadConfig();
  let database = 'missing';
  try {
    withDb(db => db.prepare('SELECT value FROM app_meta WHERE key = ?').get('schema_version'));
    database = 'ok';
  } catch (error) {
    database = error.message;
  }
  return [
    'config: ok',
    `database: ${database}`,
    `channel: ${config.channels.default || 'console'}`,
    `active_skill: ${config.persona.active_skill}`
  ].join('\n');
}

function initDatabase() {
  return `Database initialized: ${initDb()}`;
}

async function handleMessage(text) {
  const config = loadConfig();
  const date = logicalDate();
  const intent = route(text);
  let reply;
  if (intent.type === 'weight_log') {
    reply = render('weight_logged', weight.logWeight({ date, weightKg: intent.weightKg, note: text }), config);
  } else if (intent.type === 'meal_text') {
    reply = render('meal_logged', meals.logMeal({ date, mealType: intent.mealType, items: meals.estimateText(intent.text), note: text }), config);
  } else if (intent.type === 'workout_done') {
    reply = render('workout_logged', workouts.logWorkout({ date, workoutType: null, exercises: intent.exercises, rpe: intent.rpe, notes: text }), config);
  } else if (intent.type === 'ask_plan') {
    reply = workouts.workoutCard(config, date, true);
  } else {
    reply = render('chat', {}, config);
  }
  withDb(db => db.prepare(`
    INSERT INTO chat_events(direction, event_type, text, parsed_intent)
    VALUES (?, ?, ?, ?)
  `).run('in', 'message', text, JSON.stringify(intent)));
  channel.send(reply, config);
  return reply;
}

async function handleReminder(eventType, force = false) {
  const config = loadConfig();
  const result = reminders.sendReminder({ eventType, date: logicalDate(), config, force });
  channel.send(result.message, config);
  return result.message;
}

module.exports = { setup, doctor, initDatabase, handleMessage, handleReminder, skills, dbPath };
