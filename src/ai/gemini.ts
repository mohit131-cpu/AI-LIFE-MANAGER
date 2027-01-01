export interface GeminiGatewayResponse {
  text: string;
}

export class GeminiGatewayError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'GeminiGatewayError';
  }
}

/** Calls the LifeOS server-side gateway. The Gemini API key must never be sent by the browser. */
export async function generateGeminiText(
  prompt: string,
  endpoint: string,
  request: typeof fetch = fetch
): Promise<string> {
  const cleanEndpoint = endpoint.trim();
  if (!cleanEndpoint) throw new GeminiGatewayError('Add your LifeOS AI gateway URL in Settings first.');
  let url: URL;
  try { url = new URL(cleanEndpoint); }
  catch { throw new GeminiGatewayError('The LifeOS AI gateway URL is invalid.'); }
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
    throw new GeminiGatewayError('The AI gateway must use HTTPS.');
  }
  if (!prompt.trim()) throw new GeminiGatewayError('Enter a command before asking AI.');

  let response: Response;
  try {
    response = await request(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: prompt.trim() })
    });
  } catch {
    throw new GeminiGatewayError('Could not reach the AI gateway. Check the URL and connection.');
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new GeminiGatewayError('The AI gateway rejected this request. Check its access settings.', response.status);
    }
    if (response.status === 429) throw new GeminiGatewayError('AI request limit reached. Please wait and try again.', response.status);
    throw new GeminiGatewayError('The AI gateway returned an error. Please try again.', response.status);
  }

  let payload: unknown;
  try { payload = await response.json(); }
  catch { throw new GeminiGatewayError('The AI gateway returned an unreadable response.'); }
  if (!payload || typeof payload !== 'object' || typeof (payload as Record<string, unknown>).text !== 'string') {
    throw new GeminiGatewayError('The AI gateway response is missing its text field.');
  }
  return ((payload as GeminiGatewayResponse).text).trim();
}
