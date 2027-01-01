export interface Env {
  GEMINI_API_KEY: string;
  GEMINI_MODEL?: string;
  ALLOWED_ORIGIN: string;
}

const MAX_PROMPT_LENGTH = 8000;
const MAX_BODY_BYTES = 12000;

function json(body: unknown, status: number, origin: string, allowedOrigin: string): Response {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  if (origin && origin === allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin);
    headers.set('Vary', 'Origin');
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigin = (env.ALLOWED_ORIGIN || '').replace(/\/$/, '');
    if (!allowedOrigin) return json({ error: 'Gateway origin is not configured.' }, 503, origin, allowedOrigin);
    if (origin && origin !== allowedOrigin) return json({ error: 'Origin not allowed.' }, 403, origin, allowedOrigin);

    if (request.method === 'OPTIONS') {
      if (origin !== allowedOrigin) return json({ error: 'Origin not allowed.' }, 403, origin, allowedOrigin);
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': allowedOrigin,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
          'Vary': 'Origin'
        }
      });
    }
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405, origin, allowedOrigin);
    if (!env.GEMINI_API_KEY) return json({ error: 'Gemini API key is not configured.' }, 503, origin, allowedOrigin);

    const declaredLength = Number(request.headers.get('Content-Length') || 0);
    if (declaredLength > MAX_BODY_BYTES) return json({ error: 'Request is too large.' }, 413, origin, allowedOrigin);

    let body: unknown;
    try { body = await request.json(); }
    catch { return json({ error: 'Request body must be valid JSON.' }, 400, origin, allowedOrigin); }
    const prompt = body && typeof body === 'object' ? (body as Record<string, unknown>).prompt : undefined;
    if (typeof prompt !== 'string' || !prompt.trim()) return json({ error: 'A prompt is required.' }, 400, origin, allowedOrigin);
    if (prompt.length > MAX_PROMPT_LENGTH) return json({ error: 'Prompt is too long.' }, 413, origin, allowedOrigin);

    const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    try {
      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt.trim() }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 1200 }
        })
      });
      if (!upstream.ok) {
        const status = upstream.status === 429 ? 429 : 502;
        return json({ error: status === 429 ? 'Gemini rate limit reached.' : 'Gemini service request failed.' }, status, origin, allowedOrigin);
      }
      const result: unknown = await upstream.json();
      const candidate = result && typeof result === 'object'
        ? (result as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates?.[0]
        : undefined;
      const text = candidate?.content?.parts?.map(part => part.text || '').join('').trim();
      if (!text) return json({ error: 'Gemini returned no text.' }, 502, origin, allowedOrigin);
      return json({ text }, 200, origin, allowedOrigin);
    } catch {
      return json({ error: 'Could not contact Gemini.' }, 502, origin, allowedOrigin);
    }
  }
};
