const fs = require('fs');
const path = require('path');
const { rootPath, ensureDir } = require('./paths');
const { formatDateTime } = require('./date');
function logDir() { return rootPath('logs'); }
function write(file, level, message, meta) { ensureDir(logDir()); const line = `[${formatDateTime()}] ${level} ${message}${meta ? ` ${JSON.stringify(meta)}` : ''}
`; fs.appendFileSync(path.join(logDir(), file), line); }
module.exports = { info: (m, meta) => write('app.log', 'INFO', m, meta), reminder: (m, meta) => write('reminder.log', 'INFO', m, meta), error: (m, meta) => write('error.log', 'ERROR', m, meta) };

