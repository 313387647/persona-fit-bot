const consoleChannel = require('./console');
const wechat = require('./wechat');
function send(message, config) { const channels = config.channels || {}; if (channels.default === 'wechat') { const result = wechat.send(message, channels.wechat); if (result.ok) return result; } return consoleChannel.send(message); }
module.exports = { send };

