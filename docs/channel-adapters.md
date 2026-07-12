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

For a local smoke-style outgoing wrapper, you can point to `scripts/send-stdout.js`; it writes the final message to stdout and is useful when testing a WeChat command bridge.

## Diagnostics

```bash
npm run channel:status
npm run channel:test
```

`channel:status` checks the selected adapter configuration. `channel:test` sends a short test message through the selected channel and falls back to console if needed.

## Incoming Messages

A production WeChat integration should call the generic incoming entrypoint:

```bash
node src/index.js incoming "user text"
node src/index.js incoming --json '{"source":"wechat","type":"text","text":"97.8"}'
node src/index.js incoming --file payload.json
```

For command-style robot hooks, use the wrapper script:

```bash
node scripts/wechat-incoming.js --text "97.8"
node scripts/wechat-incoming.js --payload '{"content":"lunch chicken rice and latte"}'
node scripts/wechat-incoming.js --image-path /absolute/path/to/photo.jpg --text "lunch"
```

The wrapper accepts common Clawbot/wechat-acp-ish keys like `text`, `content`, `message`, `msg`, `image_path`, and `imagePath`. It normalizes them before handing off to the core app.

The channel adapter must stay transport-only. Incoming wrappers should only translate transport payloads into core payloads.
# WeChat iLink Bot

After connecting with the WeChat iLink plugin, select the built-in long-poll adapter in local `config/channels.json`:

```json
{
  "default": "wechat",
  "wechat": {
    "enabled": true,
    "adapter": "ilink",
    "credentials_path": "~/.claude/channels/weixin/credentials.json",
    "state_dir": "~/.persona-fit-bot/wechat-ilink"
  }
}
```

Run `npm run start`. The process receives messages through iLink, normalizes them through the core incoming boundary, and replies in the same WeChat conversation. iLink replies require the context of an inbound message, so send the bot a message first after startup. Do not run a second iLink long-poll consumer for the same bot at the same time.
