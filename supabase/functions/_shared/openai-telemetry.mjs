// Observes provider requests without changing model, prompt, retry or response behavior.
export function requestMetadata(init = {}) {
 let body = {};
 try {
  if (typeof init.body === 'string') body = JSON.parse(init.body);
  else if (typeof FormData !== 'undefined' && init.body instanceof FormData) body = { model: init.body.get('model'), prompt: init.body.get('prompt') };
 } catch { /* telemetry cannot block an operational request */ }
 const texts = [];
 if (typeof body.instructions === 'string') texts.push(body.instructions);
 if (typeof body.prompt === 'string') texts.push(body.prompt);
 for (const message of [...(Array.isArray(body.messages) ? body.messages : []), ...(Array.isArray(body.input) ? body.input : [])]) {
  if (!['system', 'developer'].includes(message?.role)) continue;
  if (typeof message.content === 'string') texts.push(message.content);
  else if (Array.isArray(message.content)) texts.push(...message.content.filter(c => typeof c.text === 'string').map(c => c.text));
 }
 return { requested_model: String(body.model || 'unknown').slice(0, 150), instructions: texts.join('\n\n').replace(/sk-[A-Za-z0-9_-]{12,}/g, '[REDACTED]').slice(0, 60000) };
}
export function createObservedFetch({ fetchImpl, moduleId, record, waitUntil, now = () => Date.now(), uuid = () => crypto.randomUUID() }) {
 const schedule = (promise) => { const safe = promise.catch(() => {}); if (waitUntil) waitUntil(safe); return safe; };
 return async (input, init) => {
  let url; try { url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url); } catch { return fetchImpl(input, init); }
  if (url.origin !== 'https://api.openai.com' || !['/v1/responses', '/v1/chat/completions', '/v1/images/generations', '/v1/images/edits', '/v1/embeddings'].includes(url.pathname) || String(init?.method || 'GET').toUpperCase() !== 'POST') return fetchImpl(input, init);
  const started = now(); const metadata = requestMetadata(init);
  const base = { id: uuid(), module_id: moduleId, created_at: new Date(started).toISOString(), endpoint: url.pathname, ...metadata };
  let response;
  try { response = await fetchImpl(input, init); }
  catch (error) { schedule(record({ ...base, status: 0, duration_ms: Math.max(0, now() - started), error_code: error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'request_timeout' : 'network_error' })); throw error; }
  const duration = Math.max(0, now() - started);
  // Non-streaming JSON responses only. The caller always receives its original response.
  if (response.headers.get('content-type')?.includes('text/event-stream')) {
   schedule(record({ ...base, status: response.status, duration_ms: duration, request_id: response.headers.get('x-request-id'), error_code: 'stream_usage_unavailable' }));
  } else {
   const copy = response.clone();
   schedule((async () => {
    const value = await copy.json().catch(() => ({}));
    await record({ ...base, status: response.status, duration_ms: duration, request_id: response.headers.get('x-request-id'), model: typeof value.model === 'string' ? value.model : metadata.requested_model, usage: value.usage || null, error_code: value.error?.code || (response.ok ? null : 'http_' + response.status) });
   })());
  }
  return response;
 };
}
export function installOpenAiTelemetry(moduleId, options = {}) {
 const original = globalThis.fetch.bind(globalThis);
 const url = Deno.env.get('SUPABASE_URL') || '';
 const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
 if (!url || !service) return;
 const target = globalThis;
 const record = options.record || (async (data) => {
  const response = await original(url + '/rest/v1/rpc/icetak_openai_record', { method: 'POST', headers: { apikey: service, authorization: 'Bearer ' + service, 'content-type': 'application/json' }, body: JSON.stringify({ p_data: data }), signal: AbortSignal.timeout(4000) });
  if (!response.ok) console.warn('openai_telemetry_unavailable', response.status);
 });
 target.fetch = createObservedFetch({ fetchImpl: original, moduleId, record, waitUntil: typeof EdgeRuntime !== 'undefined' ? promise => EdgeRuntime.waitUntil(promise) : undefined });
}
