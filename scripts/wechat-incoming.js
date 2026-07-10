#!/usr/bin/env node
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const app = require('../src/core/app');

function valueAfter(args, flag) {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : null;
}

function payloadFromArgs(args) {
  const payloadText = valueAfter(args, '--payload');
  if (payloadText) return parsePayload(payloadText);

  const file = valueAfter(args, '--file');
  if (file) return parsePayload(fs.readFileSync(path.resolve(file), 'utf8'));

  const text = valueAfter(args, '--text');
  const imagePath = valueAfter(args, '--image-path');
  if (text || imagePath) return { source: 'wechat', type: imagePath ? 'image' : 'text', text: text || '', image_path: imagePath || null };

  const stdin = fs.readFileSync(0, 'utf8');
  return parsePayload(stdin);
}

function parsePayload(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : { source: 'wechat', type: 'text', text: trimmed };
  } catch (_) {
    return { source: 'wechat', type: 'text', text: trimmed };
  }
}

async function main() {
  const payload = payloadFromArgs(process.argv.slice(2));
  const result = await app.handleIncoming(payload);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

main().catch(error => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
