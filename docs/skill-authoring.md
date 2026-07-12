# Skill Authoring

A skill is a folder under `skills/` with two files:

- `SKILL.md`: human-readable voice, tone, and scene policy.
- `skill.json`: machine-readable metadata used by the renderer.

Skills describe presentation only. They must not own database writes, scheduling, channel delivery, or business rules.

## Built-In Skills

- `catgirl-fitness`
- `ceo-coach`
- `gentle-sister`

## Commands

```bash
npm run skill:list
npm run skill:info
npm run skill:validate
npm run skill:use -- ceo-coach
node src/index.js skill show ceo-coach
```

Create a new skill:

```bash
npm run skill:create -- calm-coach --title "Calm Coach" --label "Coach" --tone calm --language en
npm run skill:validate
npm run skill:use -- calm-coach
```

Skill names must be kebab-case: lowercase letters, numbers, and dashes only.

## skill.json

```json
{
  "id": "calm-coach",
  "title": "Calm Coach",
  "description": "Quiet, practical accountability coach.",
  "language": "en",
  "label": "Coach",
  "tone": "calm",
  "max_reply_chars": 500,
  "scenes": [
    "weight_logged",
    "meal_logged",
    "workout_logged",
    "chat"
  ]
}
```

Required scenes:

- `weight_logged`
- `meal_logged`
- `workout_logged`
- `chat`

## Boundaries

A skill can say how replies should feel. It should not say how to write SQLite records, parse reminders, call WeChat, or analyze food images. Those belong in `src/services`, `src/core`, `src/channels`, and `src/llm`.

## Reply Templates

`skill.json` can include `reply_templates` so the renderer can apply a personality without embedding user-visible wording in business code. Each scene maps to one or more variants; each variant is a list of WeChat lines.

```json
{
  "reply_templates": {
    "weight_logged": [
      ["{{weightKg}}kg，收到。", "{{weightTrend}}", "{{weightNextAction}}"]
    ]
  }
}
```

The current renderer provides facts such as `weightKg`, `weightTrend`, `calories`, `protein`, `dailyCalories`, `calorieTarget`, `proteinStatus`, `rpe`, `recoveryNudge`, and `workoutCard`. Templates never write data or make calculations. `npm run skill:validate` checks that every configured variant is a non-empty array of strings.
