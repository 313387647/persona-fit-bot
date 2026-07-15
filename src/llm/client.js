function isEnabled(config = {}) {
  if (process.env.PERSONA_FIT_LLM === 'off') return false;
  if (process.env.PERSONA_FIT_LLM === 'on') return true;
  return Boolean(config.llm?.enabled ?? config.enabled);
}

function resolveSettings(config = {}) {
  const llm = config.llm || config;
  const apiKeyEnv = llm.api_key_env || 'LLM_API_KEY';
  return {
    enabled: isEnabled(config),
    provider: llm.provider || 'openai_compatible',
    baseUrl: llm.base_url || process.env.MIMO_API_BASE || '',
    apiKeyEnv,
    apiKey: process.env[apiKeyEnv] || '',
    model: llm.model || process.env.MIMO_MODEL || '',
    timeoutMs: Number(llm.timeout_ms || 12000),
    temperature: Number(llm.temperature ?? 0.65),
    maxTokens: Number(llm.max_tokens || 240)
  };
}

function status(config = {}) {
  const settings = resolveSettings(config);
  return {
    enabled: settings.enabled,
    configured: Boolean(settings.baseUrl && settings.apiKey && settings.model),
    provider: settings.provider,
    base_url: settings.baseUrl || null,
    model: settings.model || null,
    api_key_env: settings.apiKeyEnv,
    api_key_set: Boolean(settings.apiKey)
  };
}

async function complete({ messages, config = {}, fetchImpl = globalThis.fetch, maxTokens } = {}) {
  const settings = resolveSettings(config);
  if (!settings.enabled) return { ok: false, reason: 'disabled' };
  if (!settings.baseUrl || !settings.apiKey || !settings.model) return { ok: false, reason: 'not_configured' };
  if (settings.provider !== 'openai_compatible') return { ok: false, reason: 'unsupported_provider' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), settings.timeoutMs);
  try {
    const response = await fetchImpl(`${settings.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
      body: JSON.stringify({
        model: settings.model,
        messages,
        temperature: settings.temperature,
        max_tokens: Number(maxTokens || settings.maxTokens),
        stream: false
      }),
      signal: controller.signal
    });
    const raw = await response.text();
    if (!response.ok) return { ok: false, reason: 'http_error', status: response.status, detail: safeDetail(raw) };
    const payload = JSON.parse(raw);
    const choice = payload.choices?.[0] || {};
    const text = choice.message?.content?.trim();
    if (!text) return { ok: false, reason: 'empty_response', detail: emptyResponseDetail(choice) };
    return { ok: true, text, provider: settings.provider, model: settings.model };
  } catch (error) {
    return { ok: false, reason: error.name === 'AbortError' ? 'timeout' : 'request_failed', detail: error.message };
  } finally {
    clearTimeout(timer);
  }
}

function safeDetail(value) {
  return String(value || '').replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').slice(0, 300);
}

function emptyResponseDetail(choice = {}) {
  return [
    `finish_reason=${choice.finish_reason || 'unknown'}`,
    `has_reasoning=${Boolean(choice.message?.reasoning_content)}`,
    `has_tool_calls=${Boolean(choice.message?.tool_calls?.length)}`
  ].join(';');
}

module.exports = { isEnabled, resolveSettings, status, complete, emptyResponseDetail };
