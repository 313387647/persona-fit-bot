const { withDb } = require('../db/db');
const { formatDateTime } = require('../utils/date');

function completeCommitments(date, commitmentType) {
  return withDb(db => db.prepare("UPDATE commitments SET status = 'completed', updated_at = datetime('now','localtime') WHERE commitment_type = ? AND target_date = ? AND status = 'active'").run(commitmentType, date));
}

function completeWorkoutCommitments(date) { return completeCommitments(date, 'workout'); }

function dueFollowups({ now = formatDateTime(), max = 2 } = {}) {
  return withDb(db => db.prepare("SELECT * FROM commitments WHERE status = 'active' AND due_at IS NOT NULL AND due_at <= ? AND (next_followup_at IS NULL OR next_followup_at <= ?) AND follow_up_count < ? ORDER BY due_at, id").all(now, now, max));
}

function expireExhaustedFollowups({ now = formatDateTime(), max = 2 } = {}) {
  return withDb(db => db.prepare("UPDATE commitments SET status = 'closed', refusal_reason = 'followup_limit', updated_at = datetime('now','localtime') WHERE status = 'active' AND due_at IS NOT NULL AND due_at <= ? AND follow_up_count >= ?").run(now, max));
}

function markFollowup(id, status, detail = {}) {
  return withDb(db => {
    db.prepare("INSERT INTO followup_events(commitment_id, event_type, status, detail_json) VALUES (?, 'commitment_followup', ?, ?)").run(id, status, JSON.stringify(detail));
    return db.prepare("UPDATE commitments SET follow_up_count = follow_up_count + 1, next_followup_at = datetime('now','localtime','+3 hours'), updated_at = datetime('now','localtime') WHERE id = ?").run(id);
  });
}

function deferFollowup(id, reason = 'daily_nudge_limit') {
  return withDb(db => {
    db.prepare("INSERT INTO followup_events(commitment_id, event_type, status, detail_json) VALUES (?, 'commitment_followup', 'deferred', ?)").run(id, JSON.stringify({ reason }));
    return db.prepare("UPDATE commitments SET next_followup_at = datetime('now','localtime','+3 hours'), updated_at = datetime('now','localtime') WHERE id = ?").run(id);
  });
}

function closeCommitment(id, reason = 'user_declined') { return withDb(db => db.prepare("UPDATE commitments SET status = 'closed', refusal_reason = ?, updated_at = datetime('now','localtime') WHERE id = ?").run(reason, id)); }
module.exports = { completeCommitments, completeWorkoutCommitments, dueFollowups, expireExhaustedFollowups, markFollowup, deferFollowup, closeCommitment };
