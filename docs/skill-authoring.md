# Skill Authoring

A skill is a folder under `skills/` with a `SKILL.md` file.

Skills describe voice, tone, and scene policies. They must not own database writes, scheduling, or channel logic.

Current built-in skills:

- `catgirl-fitness`
- `ceo-coach`
- `gentle-sister`

Use:

```bash
npm run skill:list
npm run skill:use -- ceo-coach
node src/index.js skill show ceo-coach
```

The current implementation maps built-in skills to tone profiles in `src/core/skill-manager.js`. A future version can make this fully declarative with per-skill metadata.

