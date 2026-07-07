const { execFileSync } = require('child_process');
function send(message, channelConfig = {}) { if (!channelConfig.enabled || !channelConfig.send_command) return { ok: false, fallback: true, reason: 'wechat adapter not configured' }; const [cmd, ...args] = channelConfig.send_command.split(' '); execFileSync(cmd, [...args, message], { stdio: 'pipe' }); return { ok: true, channel: 'wechat' }; }
module.exports = { send };

