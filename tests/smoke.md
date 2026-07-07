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
