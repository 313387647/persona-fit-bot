const fs = require('fs');
const { execFileSync } = require('child_process');

function send(message, channelConfig = {}) {
  const normalized = normalizeConfig(channelConfig);
  if (!normalized.enabled) return notConfigured('wechat adapter disabled');
  if (!normalized.command) return notConfigured('wechat adapter command not configured');

  try {
    const args = buildArgs(normalized.args, message);
    execFileSync(normalized.command, args, {
      stdio: 'pipe',
      timeout: normalized.timeoutMs,
      env: { ...process.env, ...(normalized.env || {}) }
    });
    return { ok: true, channel: 'wechat', adapter: 'command' };
  } catch (error) {
    return {
      ok: false,
      fallback: true,
      channel: 'wechat',
      reason: shortError(error)
    };
  }
}

function status(channelConfig = {}) {
  const normalized = normalizeConfig(channelConfig);
  if (!normalized.enabled) return { ok: false, enabled: false, reason: 'wechat adapter disabled' };
  if (!normalized.command) return { ok: false, enabled: true, reason: 'wechat adapter command not configured' };
  if (looksLikePath(normalized.command) && !fs.existsSync(normalized.command)) {
    return { ok: false, enabled: true, command: normalized.command, reason: 'command path does not exist' };
  }
  if (normalized.statusCommand) {
    try {
      execFileSync(normalized.statusCommand.command, normalized.statusCommand.args || [], {
        stdio: 'pipe',
        timeout: normalized.timeoutMs,
        env: { ...process.env, ...(normalized.env || {}) }
      });
    } catch (error) {
      return { ok: false, enabled: true, command: normalized.command, reason: shortError(error) };
    }
  }
  return { ok: true, enabled: true, command: normalized.command, adapter: 'command' };
}

function normalizeConfig(config = {}) {
  const legacy = normalizeLegacySendCommand(config.send_command);
  return {
    enabled: Boolean(config.enabled),
    command: config.command || legacy.command || '',
    args: Array.isArray(config.args) ? config.args : legacy.args,
    timeoutMs: Number(config.timeout_ms || 10000),
    env: isObject(config.env) ? config.env : {},
    statusCommand: normalizeStatusCommand(config.status_command)
  };
}

function buildArgs(args, message) {
  const input = Array.isArray(args) ? args : [];
  const hasPlaceholder = input.some(arg => String(arg).includes('{{message}}'));
  const rendered = input.map(arg => String(arg).replaceAll('{{message}}', message));
  return hasPlaceholder ? rendered : [...rendered, message];
}

function normalizeLegacySendCommand(value) {
  if (!value) return { command: '', args: [] };
  const parts = String(value).trim().split(/\s+/).filter(Boolean);
  return { command: parts[0] || '', args: parts.slice(1) };
}

function normalizeStatusCommand(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    const parts = value.trim().split(/\s+/).filter(Boolean);
    return parts.length ? { command: parts[0], args: parts.slice(1) } : null;
  }
  if (isObject(value) && value.command) return { command: value.command, args: Array.isArray(value.args) ? value.args : [] };
  return null;
}

function contract() {
  return {
    input: 'final text message string',
    config: ['enabled', 'command', 'args', 'timeout_ms', 'status_command', 'inbox_dir'],
    behavior: 'send text and return { ok, channel }. Never run business logic here.',
    placeholders: ['{{message}}']
  };
}

function notConfigured(reason) {
  return { ok: false, fallback: true, channel: 'wechat', reason };
}

function shortError(error) {
  const stderr = error.stderr ? String(error.stderr).trim() : '';
  return stderr || error.message || 'wechat adapter command failed';
}

function looksLikePath(value) {
  return String(value).startsWith('/') || String(value).startsWith('./') || String(value).startsWith('../');
}

function isObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

module.exports = { send, status, contract, normalizeConfig, buildArgs };
