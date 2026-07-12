# Smoke Test

Run:

```bash
npm install
npm run setup
npm run init-db
npm run doctor
npm run config:validate
npm run schedule:list
npm run channel:test
npm run test:smoke
```

The smoke test verifies:

- config generation
- DB initialization
- config validation
- scheduler config listing
- console fallback channel
- skill listing and switching
- weight logging
- meal logging
- workout logging
- reminder generation
- DB count and summary commands
## Isolated Acceptance Tests

`npm run test:message`, `npm run test:reminder`, `npm run test:incoming`, and `npm run test:smoke` each set `PERSONA_FIT_DB_PATH` to a separate file under `tmp/` and force the Console channel. They are safe to run on a configured local installation without modifying its active SQLite database or sending a real message.
