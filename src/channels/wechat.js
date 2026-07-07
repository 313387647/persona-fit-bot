const { execFileSync } = require('child_process');

function send(message, channelConfig = {}) {
  if (!channelConfig.enabled || !channelConfig.send_command) {
    return { ok: false, fallback: true, reason: 'wechat adapter not configured' };
  }
  const [command, ...args] = channelConfig.send_command.split(' ');
  execFileSync(command, [...args, message], { stdio: 'pipe' });
  return { ok: true, channel: 'wechat' };
}

function contract() {
  return {
    input: 'final text message string',
    config: ['enabled', 'send_command', 'inbox_dir'],
    behavior: 'send text and return { ok, channel }. Never run business logic here.'
  };
}

module.exports = { send, contract };

