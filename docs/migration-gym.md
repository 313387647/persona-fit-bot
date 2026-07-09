# Migrating From Legacy GYM

`persona-fit-bot` can import useful records from a legacy GYM SQLite database without copying private config or persona hardcoding. The migration only reads the source database and appends normalized records into the active `persona-fit-bot` database.

## What Migrates

- `weight_logs` -> weight records
- legacy meal rows grouped by `logical_date + meal_type` -> meals and meal items
- `workouts` -> workout sessions
- `exercise_sets` -> workout sets

The migration does not import LaunchAgent files, model settings, WeChat credentials, prompts, local logs, or personal config.

## Preview First

```bash
node src/index.js migrate gym --source ../GYM/gym_coach.db
```

This prints counts only. No data is written.

## Import

```bash
node src/index.js migrate gym --source ../GYM/gym_coach.db --yes
```

The import is append-only. If you run it twice, records may be duplicated. Back up or reset the target database first if you want a clean import.

## Test With A Temporary Target DB

```bash
PERSONA_FIT_DB_PATH=tmp/gym-import-test.db node src/index.js db reset --yes
PERSONA_FIT_DB_PATH=tmp/gym-import-test.db node src/index.js migrate gym --source ../GYM/gym_coach.db --yes
PERSONA_FIT_DB_PATH=tmp/gym-import-test.db npm run db:counts
```

## Safety Notes

- The source GYM database is opened read-only.
- The active `persona-fit-bot` DB is selected by `PERSONA_FIT_DB_PATH` or `config/app.json`.
- Private user profile values should be recreated through config examples and `npm run setup`, not migrated blindly.
