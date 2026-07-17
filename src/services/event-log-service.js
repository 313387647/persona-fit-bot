const { withDb } = require('../db/db');
const { formatDateTime } = require('../utils/date');

function recordEvent({ correlationId = null, direction, eventType, payload = {}, status = 'recorded', config = {} }) {
  return withDb(db => db.prepare(`
    INSERT INTO action_events(correlation_id, direction, event_type, payload_json, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(correlationId, direction, eventType, JSON.stringify(payload), status, formatDateTime(new Date(), config)));
}

function recordDecision({ correlationId = null, date, state, decision, safety = {}, config = {} }) {
  return withDb(db => db.prepare(`
    INSERT INTO coach_decisions(correlation_id, logical_date, state_snapshot_json, decision_json, safety_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(correlationId, date, JSON.stringify(state), JSON.stringify(decision), JSON.stringify(safety), formatDateTime(new Date(), config)));
}

function recordChat({ direction, eventType, text, parsedIntent = null, imagePath = null, config = {} }) {
  return withDb(db => db.prepare(`INSERT INTO chat_events(direction, event_type, text, image_path, parsed_intent, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(direction, eventType, text || '', imagePath, parsedIntent ? JSON.stringify(parsedIntent) : null, formatDateTime(new Date(), config)));
}

module.exports = { recordEvent, recordDecision, recordChat };
