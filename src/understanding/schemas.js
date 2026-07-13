const OPERATIONS = new Set(['none', 'create', 'query', 'update', 'correct', 'undo']);

function validateUnderstanding(value) {
  const issues = [];
  if (!value || typeof value !== 'object') issues.push('result must be an object');
  if (!value?.intent || typeof value.intent !== 'string') issues.push('intent is required');
  if (!OPERATIONS.has(value?.operation)) issues.push('operation is invalid');
  if (!Number.isFinite(value?.confidence) || value.confidence < 0 || value.confidence > 1) issues.push('confidence must be 0-1');
  if (!value?.entities || typeof value.entities !== 'object') issues.push('entities is required');
  if (!value?.state_signals || typeof value.state_signals !== 'object') issues.push('state_signals is required');
  if (value?.write_operation != null && typeof value.write_operation !== 'object') issues.push('write_operation must be an object or null');
  if (typeof value?.requires_confirmation !== 'boolean') issues.push('requires_confirmation is required');
  return { ok: issues.length === 0, issues };
}

function understanding(input = {}) {
  const result = {
    intent: input.intent || 'unknown', operation: input.operation || 'none', confidence: input.confidence ?? 0,
    entities: input.entities || {}, state_signals: input.state_signals || input.user_state_signals || {},
    write_operation: input.write_operation || null, requires_confirmation: Boolean(input.requires_confirmation), source: input.source || 'rule'
  };
  result.user_state_signals = result.state_signals; // Deprecated compatibility alias for existing callers.
  const checked = validateUnderstanding(result);
  return checked.ok ? result : { ...result, intent: 'unknown', operation: 'none', confidence: 0, write_operation: null, requires_confirmation: false, validation_issues: checked.issues };
}

module.exports = { OPERATIONS, validateUnderstanding, understanding };
