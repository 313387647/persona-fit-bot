# Optional LLM Reply Polishing

The core fitness workflow does not require an LLM. SQLite writes, intent routing, nutrition totals, reminders, workout cards, scores, and deterministic Skill templates run locally.

The optional LLM layer only polishes selected conversational scenes. The default scenes are `chat`, `casual_greeting`, `user_lazy`, and `user_anxious`. If the request fails, times out, changes a number, or returns empty content, the deterministic Skill reply is sent instead.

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
  "polish_scenes": ["chat", "casual_greeting", "user_lazy", "user_anxious"]
}
```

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

`test:llm` uses a fake local provider and checks the number-preservation guard. `test:llm-live` uses a temporary database and Console channel but calls the configured provider.

Set `PERSONA_FIT_LLM=off` to force deterministic replies for tests or troubleshooting. Set `PERSONA_FIT_LLM=on` to temporarily enable the configured provider.
