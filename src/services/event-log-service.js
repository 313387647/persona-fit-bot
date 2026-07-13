const { withDb } = require('../db/db');

function recordEvent({ correlationId = null, direction, eventType, payload = {}, status = 'recorded' }) {
  return withDb(db => db.prepare(`
    INSERT INTO action_events(correlation_id, direction, event_type, payload_json, status)
    VALUES (?, ?, ?, ?, ?)
  `).run(correlationId, direction, eventType, JSON.stringify(payload), status));
}

function recordDecision({ correlationId = null, date, state, decision, safety = {} }) {
  return withDb(db => db.prepare(`
    INSERT INTO coach_decisions(correlation_id, logical_date, state_snapshot_json, decision_json, safety_json)
    VALUES (?, ?, ?, ?, ?)
  `).run(correlationId, date, JSON.stringify(state), JSON.stringify(decision), JSON.stringify(safety)));
}

function recordChat({ direction, eventType, text, parsedIntent = null, imagePath = null }) {
  return withDb(db => db.prepare(`INSERT INTO chat_events(direction, event_type, text, image_path, parsed_intent) VALUES (?, ?, ?, ?, ?)`).run(direction, eventType, text || '', imagePath, parsedIntent ? JSON.stringify(parsedIntent) : null));
}

module.exports = { recordEvent, recordDecision, recordChat };
