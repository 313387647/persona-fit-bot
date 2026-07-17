# persona-fit-bot

A local, config-driven personal fitness assistant framework for WeChat-style chat bots. It runs on your machine, stores data in SQLite, supports swappable channels, and keeps LLM usage optional.

中文完整介绍、配置教学、接口契约、数据库、微信接入、测试和部署请见 [产品介绍与配置手册](docs/product-guide-zh-CN.md)。

Catgirl fitness is only the default skill. The core app is persona-neutral.

## Quick Start

```bash
npm install
npm run setup
npm run configure
npm run init-db
npm run doctor
npm run test:smoke
```

Without WeChat configuration, replies go to console.

## Commands

- `npm run setup`: copy example configs to editable configs without overwriting user files.
- `npm run configure`: interactively update basic profile, goals, reminder times, and persona without editing JSON; existing configs are backed up first.
- `npm run doctor`: check config, database, channel, active skill, installed skills, and LLM mode.
- `npm run config:validate`: validate local JSON config shape.
- `npm run schedule:list`: show scheduler events and cron expressions.
- `npm run channel:status`: inspect selected channel configuration and fallback status.
- `npm run channel:test`: send a test message through the selected channel with console fallback.
- `npm run start`: start resident Node scheduler from `config/schedule.json`.
- `npm run macos:install-agent`: install a macOS LaunchAgent that keeps `npm run start` running after login.
- `npm run macos:uninstall-agent`: remove the macOS LaunchAgent.
- `npm run init-db`: initialize SQLite.
- `npm run test:message`: test weight, meal, and workout messages.
- `npm run test:incoming`: test generic incoming-message wrappers.
- `npm run test:vision`: run the virtual-user image-recording flow with the deterministic food-vision mock.
- `npm run test:persona`: validate Skill-owned reply templates and WeChat line layout.
- `npm run test:state`: validate SQLite-backed state-aware coaching context.
- `npm run test:llm`: validate the optional LLM adapter and deterministic fallback without network access.
- `npm run test:all`: run the complete isolated suite.
- `npm run test:llm-live`: call the configured LLM with a temporary database and Console channel.
- `npm run test:wechat-live`: send one virtual-user reply through the real configured WeChat channel while keeping data in `tmp/`.
- `npm run test:reminder`: test reminder rendering.
- `npm run test:smoke`: run the full local smoke test against `tmp/smoke-test.db`.
- `npm run db:counts`: print SQLite table counts.
- `npm run db:summary`: print a compact SQLite data summary.
- `npm run db:backup`: copy the active SQLite DB into `backups/`.
- `npm run db:export`: export records to JSON in `exports/`.
- `node src/index.js db import <export.json>`: preview an import.
- `node src/index.js db import <export.json> --yes`: replace current records with an export.
- `node src/index.js migrate gym --source <gym_coach.db>`: preview migration from a legacy GYM SQLite database.
- `node src/index.js migrate gym --source <gym_coach.db> --yes`: append migrated GYM records to the active database. See `docs/migration-gym.md`.
- `npm run db:reset -- --yes`: reset the active SQLite DB.
- `npm run skill:list`: list skill IDs.
- `npm run skill:info`: show skill metadata.
- `npm run skill:validate`: validate every installed skill.
- `npm run skill:create -- calm-coach --title "Calm Coach"`: scaffold a new skill.
- `npm run skill:use -- gentle-sister`: switch persona skill.

## Runtime Model

- SQLite is the source of truth.
- Channels are adapters.
- Scheduler is Node-resident by default.
- The configured IANA timezone and `logical_day_start` govern reminders, commitments, daily budgets, and date-based records.
- LLM and food vision are optional.
- Console fallback always works.
- Skills affect tone and scene rendering, not persistence or scheduling.
- Each skill owns `SKILL.md` plus optional `skill.json` metadata.

See [food vision setup](docs/food-vision.md) for the optional image adapter and its development-only mock.
See [optional LLM setup](docs/llm.md) for OpenAI-compatible reply polishing and the GYM MiMo migration command.

## Test Isolation

Every `npm run test:*` command uses an isolated SQLite file under `tmp/` and forces the Console channel, so validation does not pollute the user's database or send real WeChat messages.

GitHub Actions repeats setup, configuration validation, Skill validation, migration safety, and `npm run test:all` on Node.js 20 for every push to `main` and pull request.

## Project Layout

```text
config/       Example and local JSON configs
skills/       Persona skills, each with SKILL.md and skill.json
src/core/     CLI orchestration, intent routing, skill rendering
src/services/ Business logic for weight, meals, workouts, reminders, summaries
src/channels/ Console and WeChat adapters
src/scheduler Node cron scheduler
src/db/       SQLite schema and connection helpers
docs/         Architecture and deployment notes
tests/        Smoke test entrypoints
```

## Sharing This Project

Share the repository without `config/*.json`, `data/*.db`, `tmp/*.db`, `logs/`, `backups/`, `exports/`, or `.env`. New users run `npm run setup` to generate their own local configs.
