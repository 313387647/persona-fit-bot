# Food Vision Adapter

Food image analysis is optional. It never becomes the source of truth without an explicit SQLite record, and every image estimate is presented as an estimate.

## Development Mock

Use the deterministic local mock only in development or tests:

```bash
PERSONA_FIT_FOOD_VISION=mock node src/index.js incoming --json '{"type":"image","image_path":"/tmp/lunch-chicken-rice.jpg","text":"lunch"}'
```

The mock writes `source=image_mock` and `confidence=mock`, and the user-facing reply says it is a test estimate. It does not read or interpret the photo.

## Production Adapter Contract

Set `llm.food_vision.enabled` and choose a supported provider only after adding its adapter. The adapter must return itemized estimates with calories, protein, carbs, fat, and a confidence label. When no adapter is configured, image messages fail softly and invite a short text description instead of guessing.

## Channel Boundary

The channel must provide a readable local `image_path`. An iLink image payload without one is acknowledged but not analyzed. Downloading and media storage belong in the channel adapter, never in the meal service.
