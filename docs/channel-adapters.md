# Channel Adapters

Adapters live in `src/channels`.

- `console.js`: always available fallback.
- `wechat.js`: command-based adapter for Clawbot, wechat-acp, or a local wrapper script.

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
{ ok: false, fallback: true, reason: 'wechat adapter command not configured' }
```

Adapters receive final text and send it. Do not put fitness logic, SQL, reminders, or skill decisions in channel adapters.

## WeChat Command Adapter

Preferred config shape:

```json
{
  "default": "wechat",
  "console": { "enabled": true },
  "wechat": {
    "enabled": true,
    "command": "/absolute/path/to/send-wrapper",
    "args": ["--to", "filehelper", "--text", "{{message}}"],
    "timeout_ms": 10000,
    "status_command": {
      "command": "/absolute/path/to/send-wrapper",
      "args": ["--status"]
    }
  }
}
```

`{{message}}` is replaced with the final text. If no placeholder is present, the message is appended as the last argument.

The legacy `send_command` string remains supported for simple cases, but `command` plus `args` is safer for paths and messages containing spaces.

## Diagnostics

```bash
npm run channel:status
npm run channel:test
```

`channel:status` checks the selected adapter configuration. `channel:test` sends a short test message through the selected channel and falls back to console if needed.

## Incoming Messages

A production WeChat integration should call:

```bash
node src/index.js message "user text"
```

or invoke the same core app entrypoint from a wrapper. The channel adapter must stay transport-only.
