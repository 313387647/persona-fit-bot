# QUICKSTART

1. Install dependencies:

```bash
npm install
```

2. Create local configs:

```bash
npm run setup
```

3. Initialize DB:

```bash
npm run init-db
```

4. Check system:

```bash
npm run doctor
npm run config:validate
```

5. Try messages:

```bash
node src/index.js message "97.8"
node src/index.js message "lunch chicken rice and latte"
node src/index.js reminder morning_checkin --force
```

6. Inspect scheduler and channel fallback:

```bash
npm run schedule:list
npm run channel:test
```

7. Switch skill:

```bash
npm run skill:list
npm run skill:use -- ceo-coach
```

