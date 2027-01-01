import { describe, expect, it, vi } from 'vitest';
import { HttpSyncTransport, isLifeOSData } from './syncClient';
import type { LifeOSData } from './storage';

const data: LifeOSData = { tasks: [], projects: [], goals: [], settings: { wakeTime: '10:00', sleepTime: '03:00', breakMinutes: 10 } };

describe('HttpSyncTransport', () => {
  it('requires HTTPS and a private token', () => {
    expect(() => new HttpSyncTransport('http://sync.example', 'secret')).toThrow('HTTPS');
    expect(() => new HttpSyncTransport('https://sync.example', '')).toThrow('token');
  });

  it('reads an existing snapshot', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ data, revision: 'rev-1', updatedAt: 12 }), { status: 200 }));
    const client = new HttpSyncTransport('https://sync.example', 'secret', request);
    await expect(client.read()).resolves.toEqual({ data, revision: 'rev-1', updatedAt: 12 });
    expect(request).toHaveBeenCalledWith('https://sync.example/snapshot', expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer secret' }),
      cache: 'no-store'
    }));
  });

  it('returns null when the cloud snapshot does not exist', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 404 }));
    await expect(new HttpSyncTransport('https://sync.example', 'secret', request).read()).resolves.toBeNull();
  });

  it('validates data before applying a remote snapshot', () => {
    expect(isLifeOSData(data)).toBe(true);
    expect(isLifeOSData({ tasks: 'bad', projects: [], goals: [], settings: {} })).toBe(false);
  });

  it('sends the expected revision on writes', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ data, revision: 'rev-2', updatedAt: 20 }), { status: 200 }));
    const client = new HttpSyncTransport('https://sync.example', 'secret', request);
    await client.write({ data, updatedAt: 20 }, 'rev-1');
    expect(request).toHaveBeenCalledWith('https://sync.example/snapshot', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ data, updatedAt: 20, expectedRevision: 'rev-1' })
    }));
  });
});
