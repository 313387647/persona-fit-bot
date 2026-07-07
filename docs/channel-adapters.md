# Channel Adapters

Adapters live in `src/channels`.

- `console.js`: always available fallback.
- `wechat.js`: command-based placeholder for Clawbot/wechat-acp integration.

`config/channels.json` selects the default channel. If WeChat is unavailable or disabled, the framework should still complete all core flows through console.

Adapters receive final text and send it. Do not put fitness logic, SQL, reminders, or skill decisions in channel adapters.

