import { describe, expect, it, vi } from 'vitest';
import { generateGeminiText, GeminiGatewayError } from './gemini';

describe('generateGeminiText', () => {
  it('sends a prompt to the configured HTTPS gateway and returns text', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ text: '  Hello from Gemini  ' }), { status: 200 }));
    await expect(generateGeminiText('Plan my day', 'https://lifeos.example.workers.dev', request)).resolves.toBe('Hello from Gemini');
    expect(request).toHaveBeenCalledWith('https://lifeos.example.workers.dev/', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ prompt: 'Plan my day' })
    }));
  });

  it('rejects missing or invalid gateway URLs before making a request', async () => {
    const request = vi.fn<typeof fetch>();
    await expect(generateGeminiText('Hello', '', request)).rejects.toThrow('gateway URL');
    await expect(generateGeminiText('Hello', 'not-a-url', request)).rejects.toThrow('URL is invalid');
    expect(request).not.toHaveBeenCalled();
  });

  it('requires HTTPS outside localhost', async () => {
    await expect(generateGeminiText('Hello', 'http://example.com', vi.fn<typeof fetch>())).rejects.toThrow('HTTPS');
  });

  it('surfaces safe messages for gateway errors', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('{}', { status: 429 }));
    await expect(generateGeminiText('Hello', 'https://lifeos.example.workers.dev', request)).rejects.toThrow('limit reached');
  });

  it('rejects malformed successful responses', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ result: 'wrong field' }), { status: 200 }));
    await expect(generateGeminiText('Hello', 'https://lifeos.example.workers.dev', request)).rejects.toThrow('missing its text field');
  });
});
