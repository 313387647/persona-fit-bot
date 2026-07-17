const { withDb } = require('../db/db');
const { formatDateTime, createClock } = require('../utils/date');

function completeCommitments(date, commitmentType, config = {}) {
  return withDb(db => db.prepare("UPDATE commitments SET status = 'completed', updated_at = ? WHERE commitment_type = ? AND target_date = ? AND status = 'active'").run(formatDateTime(new Date(), config), commitmentType, date));
}

function completeWorkoutCommitments(date) { return completeCommitments(date, 'workout'); }

function dueFollowups({ now, max = 2, config = {} } = {}) {
  const current = now || formatDateTime(new Date(), config);
  return withDb(db => db.prepare("SELECT * FROM commitments WHERE status = 'active' AND due_at IS NOT NULL AND due_at <= ? AND (next_followup_at IS NULL OR next_followup_at <= ?) AND follow_up_count < ? ORDER BY due_at, id").all(current, current, max));
}

function expireExhaustedFollowups({ now, max = 2, config = {} } = {}) {
  const current = now || formatDateTime(new Date(), config);
  return withDb(db => db.prepare("UPDATE commitments SET status = 'closed', refusal_reason = 'followup_limit', updated_at = ? WHERE status = 'active' AND due_at IS NOT NULL AND due_at <= ? AND follow_up_count >= ?").run(current, current, max));
}

function markFollowup(id, status, detail = {}, { config = {} } = {}) {
  const now = new Date();
  const current = formatDateTime(now, config);
  const next = createClock(config).addMinutes(180, now);
  return withDb(db => {
    db.prepare("INSERT INTO followup_events(commitment_id, event_type, status, detail_json, created_at) VALUES (?, 'commitment_followup', ?, ?, ?)").run(id, status, JSON.stringify(detail), current);
    return db.prepare("UPDATE commitments SET follow_up_count = follow_up_count + 1, next_followup_at = ?, updated_at = ? WHERE id = ?").run(next, current, id);
  });
}

function deferFollowup(id, reason = 'daily_nudge_limit', { config = {} } = {}) {
  const now = new Date();
  const current = formatDateTime(now, config);
  const next = createClock(config).addMinutes(180, now);
  return withDb(db => {
    db.prepare("INSERT INTO followup_events(commitment_id, event_type, status, detail_json, created_at) VALUES (?, 'commitment_followup', 'deferred', ?, ?)").run(id, JSON.stringify({ reason }), current);
    return db.prepare("UPDATE commitments SET next_followup_at = ?, updated_at = ? WHERE id = ?").run(next, current, id);
  });
}

function closeCommitment(id, reason = 'user_declined', config = {}) { return withDb(db => db.prepare("UPDATE commitments SET status = 'closed', refusal_reason = ?, updated_at = ? WHERE id = ?").run(reason, formatDateTime(new Date(), config), id)); }
module.exports = { completeCommitments, completeWorkoutCommitments, dueFollowups, expireExhaustedFollowups, markFollowup, deferFollowup, closeCommitment };
