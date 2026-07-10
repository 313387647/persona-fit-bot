#!/usr/bin/env node
const message = process.argv.slice(2).join(' ');
process.stdout.write(`${message}\n`);
