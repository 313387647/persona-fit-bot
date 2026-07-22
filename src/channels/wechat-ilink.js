const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const logger = require('../utils/logger');

const DEFAULT_CREDENTIALS_PATH = path.join(os.homedir(), '.claude', 'channels', 'weixin', 'credentials.json');
const DEFAULT_STATE_DIR = path.join(os.homedir(), '.persona-fit-bot', 'wechat-ilink');
const contexts = new Map();
let polling = false;

function normalizeConfig(config = {}) {
  return {
    enabled: Boolean(config.enabled),
    credentialsPath: expandHome(config.credentials_path || process.env.PERSONA_FIT_WECHAT_CREDENTIALS || DEFAULT_CREDENTIALS_PATH),
    stateDir: expandHome(config.state_dir || process.env.PERSONA_FIT_WECHAT_STATE_DIR || DEFAULT_STATE_DIR),
    timeoutMs: Number(config.timeout_ms || 35000)
  };
}

function status(config = {}) {
  const normalized = normalizeConfig(config);
  if (!normalized.enabled) return { ok: false, enabled: false, reason: 'wechat iLink adapter disabled' };
  try {
    const credentials = readCredentials(normalized.credentialsPath);
    return {
      ok: true,
      enabled: true,
      adapter: 'ilink',
      account_id: credentials.accountId || null,
      credentials_path: normalized.credentialsPath,
      polling
    };
  } catch (error) {
    return { ok: false, enabled: true, adapter: 'ilink', reason: shortError(error) };
  }
}

async function send(message, config = {}) {
  const normalized = normalizeConfig(config);
  if (!normalized.enabled) return notConfigured('wechat iLink adapter disabled');

  try {
    const credentials = readCredentials(normalized.credentialsPath);
    const context = config.runtime_context || {};
    const savedContexts = readContexts(normalized.stateDir);
    const userId = resolveRecipient({ context, config, credentials, savedContexts });
    const contextToken = context.context_token || contexts.get(userId) || savedContexts[userId];
    if (!userId) return notConfigured('wechat iLink recipient is not available');
    if (!contextToken) return notConfigured('wechat iLink needs a prior inbound message before it can reply');
    await sendMessage(credentials, userId, message, contextToken, normalized.timeoutMs);
    logger.info('wechat iLink message sent', { user_id: userId, length: String(message).length });
    return { ok: true, channel: 'wechat', adapter: 'ilink', recipient: userId };
  } catch (error) {
    logger.error('wechat iLink send failed', { error: shortError(error) });
    return { ok: false, fallback: true, channel: 'wechat', adapter: 'ilink', reason: shortError(error) };
  }
}

function resolveRecipient({ context = {}, config = {}, credentials = {}, savedContexts = {} } = {}) {
  const configured = config.recipient_id || config.user_id;
  if (context.user_id) return context.user_id;
  if (configured) return configured;
  if (credentials.userId) return credentials.userId;
  const recipients = Object.keys(savedContexts);
  // A single-user local bot may safely use the only paired conversation for
  // scheduled messages. Ambiguous pairings must be configured explicitly.
  return recipients.length === 1 ? recipients[0] : null;
}

function start(config = {}, onIncoming) {
  const normalized = normalizeConfig(config);
  const current = status(config);
  if (!current.ok || polling) return { ...current, started: false };
  const credentials = readCredentials(normalized.credentialsPath);
  polling = true;
  void pollLoop({ credentials, normalized, onIncoming }).finally(() => { polling = false; });
  logger.info('wechat iLink listener started', { account_id: credentials.accountId || null });
  return { ...current, started: true };
}

async function pollLoop({ credentials, normalized, onIncoming }) {
  let cursor = readCursor(normalized.stateDir);
  let failures = 0;

  while (true) {
    try {
      const response = await apiFetch(credentials, 'ilink/bot/getupdates', {
        get_updates_buf: cursor,
        base_info: { channel_version: 'persona-fit-bot/0.1.0' }
      }, normalized.timeoutMs);
      if (response.ret !== undefined && response.ret !== 0) throw new Error(`getupdates ret=${response.ret} ${response.errmsg || ''}`.trim());

      failures = 0;
      if (response.get_updates_buf) {
        cursor = response.get_updates_buf;
        writeCursor(normalized.stateDir, cursor);
      }
      for (const message of response.msgs || []) {
        if (message.message_type !== 1 || !message.from_user_id) continue;
        const text = extractText(message);
        const contextToken = message.context_token || '';
        if (contextToken) {
          contexts.set(message.from_user_id, contextToken);
          saveContext(normalized.stateDir, message.from_user_id, contextToken);
        }
        if (!text && !hasImage(message)) continue;
        const imagePath = extractImagePath(message);
        const payload = {
          source: 'wechat',
          type: hasImage(message) ? 'image' : 'text',
          text,
          image_path: imagePath,
          timestamp: message.create_time_ms ? new Date(message.create_time_ms).toISOString() : new Date().toISOString(),
          channel_context: { user_id: message.from_user_id, context_token: contextToken },
          raw: message
        };
        logger.info('wechat iLink incoming message', { user_id: message.from_user_id, type: payload.type });
        await onIncoming(payload);
      }
    } catch (error) {
      failures += 1;
      logger.error('wechat iLink poll failed', { failures, error: shortError(error) });
      await delay(failures >= 3 ? 30000 : 2000);
      if (failures >= 3) failures = 0;
    }
  }
}

async function sendMessage(credentials, userId, text, contextToken, timeoutMs) {
  const response = await apiFetch(credentials, 'ilink/bot/sendmessage', {
    msg: {
      from_user_id: '',
      to_user_id: userId,
      client_id: `persona-fit-bot-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
      message_type: 2,
      message_state: 2,
      item_list: [{ type: 1, text_item: { text: String(text) } }],
      context_token: contextToken
    },
    base_info: { channel_version: 'persona-fit-bot/0.1.0' }
  }, timeoutMs);
  if (response.ret !== undefined && response.ret !== 0) {
    throw new Error(`sendmessage ret=${response.ret} ${response.errmsg || ''}`.trim());
  }
  return response;
}

async function apiFetch(credentials, endpoint, body, timeoutMs) {
  const baseUrl = credentials.baseUrl.endsWith('/') ? credentials.baseUrl : `${credentials.baseUrl}/`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(new URL(endpoint, baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        AuthorizationType: 'ilink_bot_token',
        Authorization: `Bearer ${credentials.token}`,
        'X-WECHAT-UIN': Buffer.from(String(crypto.randomBytes(4).readUInt32BE(0)), 'utf8').toString('base64')
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${endpoint} ${response.status}: ${text}`);
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

function readCredentials(file) {
  if (!fs.existsSync(file)) throw new Error(`iLink credentials not found: ${file}`);
  const credentials = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!credentials.token || !credentials.baseUrl) throw new Error('iLink credentials are incomplete');
  return credentials;
}

function extractText(message) {
  return (message.item_list || []).flatMap(item => {
    if (item.type === 1 && item.text_item?.text) return [item.text_item.text];
    return [];
  }).join('\n').trim();
}

function hasImage(message) {
  return (message.item_list || []).some(item => item.type === 2 || item.image_item);
}

function extractImagePath(message) {
  const item = (message.item_list || []).find(current => current.type === 2 || current.image_item);
  if (!item) return null;
  const image = item.image_item || item;
  return image.image_path || image.file_path || image.path || image.url || null;
}

function stateFile(stateDir, name) {
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  return path.join(stateDir, name);
}

function readCursor(stateDir) {
  try { return fs.readFileSync(stateFile(stateDir, 'cursor.txt'), 'utf8').trim(); } catch (_) { return ''; }
}

function writeCursor(stateDir, value) {
  fs.writeFileSync(stateFile(stateDir, 'cursor.txt'), value, { mode: 0o600 });
}

function readContexts(stateDir) {
  try { return JSON.parse(fs.readFileSync(stateFile(stateDir, 'contexts.json'), 'utf8')); } catch (_) { return {}; }
}

function saveContext(stateDir, userId, contextToken) {
  const values = readContexts(stateDir);
  values[userId] = contextToken;
  fs.writeFileSync(stateFile(stateDir, 'contexts.json'), JSON.stringify(values), { mode: 0o600 });
}

function notConfigured(reason) {
  return { ok: false, fallback: true, channel: 'wechat', adapter: 'ilink', reason };
}

function shortError(error) {
  return error?.message || String(error);
}

function expandHome(value) {
  return String(value).startsWith('~/') ? path.join(os.homedir(), String(value).slice(2)) : String(value);
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = { normalizeConfig, status, send, start, extractText, hasImage, extractImagePath, readCredentials, resolveRecipient };
