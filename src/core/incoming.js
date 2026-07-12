function normalizeIncomingPayload(input = {}) {
  const payload = typeof input === 'string' ? parseInput(input) : input;
  const text = firstText(payload, ['text', 'content', 'message', 'msg', 'body']);
  const imagePath = payload.image_path || payload.imagePath || payload.file_path || payload.filePath || null;
  const event = payload.event || payload.event_type || payload.eventType || null;
  const type = payload.type || (event ? 'reminder' : imagePath ? 'image' : 'text');
  return {
    source: payload.source || payload.channel || 'wechat',
    type,
    text: text || '',
    image_path: imagePath,
    event,
    channel_context: payload.channel_context || payload.channelContext || null,
    timestamp: payload.timestamp || payload.created_at || new Date().toISOString(),
    raw: payload
  };
}

function parseInput(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : { text: trimmed };
  } catch (_) {
    return { text: trimmed };
  }
}

function firstText(payload, keys) {
  for (const key of keys) {
    if (typeof payload[key] === 'string' && payload[key].trim()) return payload[key].trim();
  }
  return '';
}

module.exports = { normalizeIncomingPayload };
