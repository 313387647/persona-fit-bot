const fs = require('fs');
const path = require('path');
function rootPath(...parts) { return path.resolve(__dirname, '..', '..', ...parts); }
function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }
module.exports = { rootPath, ensureDir };

