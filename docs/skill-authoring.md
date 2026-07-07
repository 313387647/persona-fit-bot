# Skill Authoring

A skill is a folder under `skills/` with a `SKILL.md` file.

Skills describe voice, tone, and scene policies. They must not own database writes, scheduling, or channel logic.

Use:

```bash
npm run skill:list
npm run skill:use -- ceo-coach
```

