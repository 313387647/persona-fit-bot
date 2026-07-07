# persona-fit-bot

A local, config-driven personal fitness assistant framework for WeChat-style chat bots. It runs on your machine, stores data in SQLite, supports swappable channels, and keeps LLM usage optional.

Catgirl fitness is only the default skill. The core app is persona-neutral.

## Quick Start

```bash
npm install
npm run setup
npm run init-db
npm run doctor
npm run test:message
npm run test:reminder
```

Without WeChat configuration, replies go to console.

## Commands

- `npm run setup`: copy example configs to editable configs.
- `npm run doctor`: check config, database, channel, active skill.
- `npm run start`: start resident Node scheduler from `config/schedule.json`.
- `npm run init-db`: initialize SQLite.
- `npm run skill:list`: list skills.
- `npm run skill:use -- gentle-sister`: switch persona skill.

## Principles

- SQLite is the source of truth.
- Channels are adapters.
- Scheduler is Node-resident by default.
- LLM and food vision are optional.
- Console fallback always works.

