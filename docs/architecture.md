# Architecture

`src/index.js` routes CLI commands into `src/core/app.js`.

Core responsibilities:
- setup and doctor commands
- config validation
- intent routing
- service orchestration
- response rendering
- chat event persistence
- channel dispatch

Services own business logic:
- `weight-service`: weight logs and trend facts
- `meal-service`: text estimates and meal persistence
- `workout-service`: workout cards and workout logs
- `reminder-service`: duplicate-proof reminder generation
- `summary-service`: daily summary facts and database summary output

Channels only send messages. Scheduler only injects reminder events. SQLite is the only durable state.

Skills influence tone through `src/core/skill-manager.js` and `src/core/response-renderer.js`. Skills do not own database writes, scheduling, or channel behavior.

## Flow

```text
CLI / channel event
  -> intent-router
  -> core app
  -> service
  -> SQLite
  -> response-renderer(skill-aware)
  -> channel adapter
```

