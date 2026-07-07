# Channel Adapters

Adapters live in `src/channels`.

- `console.js`: always available fallback.
- `wechat.js`: command-based placeholder for Clawbot/wechat-acp integration.

`config/channels.json` selects the default channel. If WeChat is unavailable or disabled, the framework should still complete all core flows through console.

## Adapter Contract

Input:

```js
send(message, channelConfig)
```

Output:

```js
{ ok: true, channel: 'console' }
```

or a failure result that lets the dispatcher fall back to console:

```js
{ ok: false, fallback: true, reason: 'wechat adapter not configured' }
```

Adapters receive final text and send it. Do not put fitness logic, SQL, reminders, or skill decisions in channel adapters.

Test the selected route:

```bash
npm run channel:test
```

