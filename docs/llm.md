# Optional LLM Reply Polishing

The core fitness workflow does not require an LLM. SQLite writes, intent routing, nutrition totals, reminders, workout cards, scores, and deterministic Skill templates run locally.

The optional LLM layer runs after the deterministic Coach Decision and Persona Renderer. The default scenes are `chat`, `casual_greeting`, and `user_anxious`. It receives only verified coaching state, the already-approved decision, selected persona metadata, relevant memory labels, and a deterministic draft. Workout cards, short workouts, recovery guidance, reminders, and all record confirmations stay deterministic by default.

It cannot write SQLite, choose a Coach Move, change a plan, alter numbers or times, or change safety guidance. For a short workout it must preserve every configured exercise name and target literally. If the request fails, times out, returns an incomplete reply, drops protected facts, or adds/removes a number, the deterministic Skill reply is sent instead. Outbound event logs record whether the final reply came from `llm` or `deterministic` rendering.

## Configuration

```json
{
  "enabled": true,
  "provider": "openai_compatible",
  "base_url": "https://api.example.com/v1",
  "api_key_env": "MIMO_API_KEY",
  "model": "model-name",
  "timeout_ms": 12000,
  "temperature": 0.65,
  "max_tokens": 240,
  "render_max_tokens": 800,
  "polish_scenes": ["chat", "casual_greeting", "user_lazy", "user_anxious"]
}
```

`max_tokens` is the general client budget. `render_max_tokens` is used only by the optional final renderer: reasoning-capable models may need more completion budget to produce a short visible reply after internal reasoning. Core recording, reminders, and decision making never require it.

Secrets belong in `.env`, never in `config/llm.json`:

```bash
MIMO_API_KEY=...
MIMO_API_BASE=https://api.xiaomimimo.com/v1
MIMO_MODEL=mimo-v2.5
```

To migrate only the MiMo settings from a local legacy GYM checkout:

```bash
npm run migrate:gym-api -- --source ../GYM/.env
```

The migration copies three MiMo variables into the ignored `.env`, updates the ignored local `config/llm.json`, and never prints the key.

## Verification

```bash
npm run llm:status
npm run llm:test
npm run test:llm
npm run test:llm-live
```

`test:llm` uses a fake local provider and checks the number-preservation guard. `test:llm-live` uses a temporary database and Console channel but calls the configured provider. Its output explicitly shows `renderer.mode`; `deterministic` with a reason means the safety fallback was selected rather than silently treating a failed model response as success.

Set `PERSONA_FIT_LLM=off` to force deterministic replies for tests or troubleshooting. Set `PERSONA_FIT_LLM=on` to temporarily enable the configured provider.
