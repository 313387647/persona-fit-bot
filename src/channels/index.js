const consoleChannel = require('./console');
const wechat = require('./wechat');

function resolveChannel(config) {
  const channels = config.channels || {};
  const selected = channels.default || 'console';
  if (selected === 'wechat') return { name: 'wechat', adapter: wechat, config: channels.wechat || {} };
  return { name: 'console', adapter: consoleChannel, config: channels.console || {} };
}

function send(message, config) {
  const selected = resolveChannel(config);
  if (selected.name === 'wechat') {
    const result = selected.adapter.send(message, selected.config);
    if (result.ok) return result;
  }
  return consoleChannel.send(message, config.channels?.console || {});
}

function test(config) {
  return send('persona-fit-bot channel test: if you can read this, fallback is working.', config);
}

module.exports = { send, test, resolveChannel };

