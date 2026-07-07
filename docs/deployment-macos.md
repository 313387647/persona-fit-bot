# macOS Deployment

Default deployment is a resident Node process:

```bash
npm run start
```

The Node scheduler reads `config/schedule.json`; system-level timers are optional.

Useful checks:

```bash
npm run doctor
npm run schedule:list
npm run channel:test
```

For production, create a LaunchAgent that runs `npm run start` in the project directory. Keep `config/`, `data/`, and `logs/` outside source control.

