const consoleChannel = require('./console');
const wechat = require('./wechat');
const wechatIlink = require('./wechat-ilink');

function resolveChannel(config) {
  const channels = config.channels || {};
  const selected = process.env.PERSONA_FIT_CHANNEL || channels.default || 'console';
  if (selected === 'wechat') {
    const config = channels.wechat || {};
    return { name: 'wechat', adapter: config.adapter === 'ilink' ? wechatIlink : wechat, config };
  }
  return { name: 'console', adapter: consoleChannel, config: channels.console || {} };
}

async function send(message, config) {
  const selected = resolveChannel(config);
  if (selected.name === 'wechat') {
    const result = await selected.adapter.send(message, selected.config);
    if (result.ok) return result;
    const fallback = consoleChannel.send(message, config.channels?.console || {});
    // Console output is useful for diagnosis, but it must never be mistaken for
    // a delivered WeChat message by reminders or follow-up logic.
    return { ok: false, channel: 'wechat', adapter: result.adapter, console_fallback: fallback.ok, fallback_from: 'wechat', fallback_reason: result.reason };
  }
  return consoleChannel.send(message, config.channels?.console || {});
}

async function test(config) {
  return send('persona-fit-bot channel test: if you can read this, the channel is working.', config);
}

function status(config) {
  const selected = resolveChannel(config);
  const selectedStatus = selected.adapter.status ? selected.adapter.status(selected.config) : { ok: true, enabled: true };
  return {
    selected: selected.name,
    selected_status: selectedStatus,
    console_available: true,
    fallback: selected.name !== 'console'
  };
}

function start(config, onIncoming) {
  const selected = resolveChannel(config);
  if (selected.name !== 'wechat' || typeof selected.adapter.start !== 'function') {
    return { ok: true, channel: selected.name, started: false };
  }
  return selected.adapter.start(selected.config, onIncoming);
}

module.exports = { send, test, status, start, resolveChannel };
