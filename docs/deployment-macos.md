# macOS Deployment

Default deployment is a resident Node process:

```bash
npm run start
```

The Node scheduler reads `config/schedule.json`; system-level timers are optional. The recommended macOS deployment is one LaunchAgent that keeps the resident Node process alive. Individual reminders are still scheduled by Node, not by launchd.

## Install As Login Service

```bash
npm install
npm run setup
npm run init-db
npm run doctor
npm run macos:install-agent
```

This creates `~/Library/LaunchAgents/com.persona-fit-bot.plist` by default and starts the service immediately.

## Check Status

```bash
launchctl print gui/$(id -u)/com.persona-fit-bot
tail -f logs/launchagent.out.log
tail -f logs/launchagent.err.log
tail -f logs/reminder.log
```

Useful app checks:

```bash
npm run doctor
npm run schedule:list
npm run channel:test
```

## Stop Temporarily

```bash
launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.persona-fit-bot.plist
```

## Start Again

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.persona-fit-bot.plist
launchctl kickstart -k gui/$(id -u)/com.persona-fit-bot
```

## Uninstall

```bash
npm run macos:uninstall-agent
```

## Custom Label

Set `PERSONA_FIT_LAUNCH_LABEL` if you want multiple local checkouts with different service names:

```bash
PERSONA_FIT_LAUNCH_LABEL=com.example.my-fit-bot npm run macos:install-agent
PERSONA_FIT_LAUNCH_LABEL=com.example.my-fit-bot npm run macos:uninstall-agent
```

## Notes

- Keep `config/`, `data/`, and `logs/` out of source control.
- The LaunchAgent runs `npm run start` in this project directory.
- If WeChat is not configured, the app continues to use console fallback and writes logs locally.
- Codex, Claude, or any editor does not need to stay open after the LaunchAgent is installed.
