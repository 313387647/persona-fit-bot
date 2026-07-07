# macOS Deployment

Default deployment is a resident Node process:

```bash
npm run start
```

For production, create a LaunchAgent that runs `npm run start` in the project directory. System-level timers are optional; the app scheduler reads `config/schedule.json`.

