# Architecture

`src/index.js` routes CLI commands into `src/core/app.js`.

Core responsibilities:
- intent routing
- service orchestration
- response rendering
- chat event persistence

Services own business logic. Channels only send messages. Scheduler only injects reminder events. SQLite is the only durable state.

