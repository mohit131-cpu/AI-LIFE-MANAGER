import type { LifeOSData } from './storage';
import type { RemoteSnapshot, SyncTransport } from './sync';
import { SyncConflictError } from './sync';

export class HttpSyncTransport implements SyncTransport {
  private readonly endpoint: string;
  constructor(endpoint: string, private readonly token: string, private readonly request: typeof fetch = fetch) {
    let url: URL;
    try { url = new URL(endpoint.trim()); } catch { throw new Error('Enter a valid sync gateway URL.'); }
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') throw new Error('Sync gateway must use HTTPS.');
    if (!token.trim()) throw new Error('Enter your private sync access token.');
    this.endpoint = url.toString().replace(/\/$/, '');
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const response = await this.request(this.endpoint + path, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}`, ...(init.headers || {}) },
      cache: 'no-store'
    });
    if (response.status === 401 || response.status === 403) throw new Error('Sync access was denied. Check the access token.');
    if (response.status === 404 && path === '/snapshot') return response;
    if (!response.ok) throw new Error(response.status === 409 ? 'Sync conflict.' : `Sync service error (${response.status}).`);
    return response;
  }

  async read(): Promise<RemoteSnapshot | null> {
    const response = await this.call('/snapshot');
    if (response.status === 404) return null;
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object') throw new Error('Sync service returned invalid data.');
    const item = payload as Record<string, unknown>;
    if (!item.data || typeof item.revision !== 'string' || typeof item.updatedAt !== 'number') throw new Error('Sync service returned an incomplete snapshot.');
    return item as unknown as RemoteSnapshot;
  }

  async write(snapshot: Omit<RemoteSnapshot, 'revision'>, expectedRevision: string | null): Promise<RemoteSnapshot> {
    const response = await this.call('/snapshot', {
      method: 'PUT',
      body: JSON.stringify({ ...snapshot, expectedRevision })
    });
    const payload: unknown = await response.json();
    if (response.status === 409) throw new SyncConflictError(payload as RemoteSnapshot);
    if (!payload || typeof payload !== 'object') throw new Error('Sync service returned invalid data.');
    return payload as RemoteSnapshot;
  }
}

export function isLifeOSData(value: unknown): value is LifeOSData {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  const settings = item.settings;
  return Array.isArray(item.tasks) && Array.isArray(item.projects) && Array.isArray(item.goals)
    && !!settings && typeof settings === 'object' && !Array.isArray(settings)
    && typeof (settings as Record<string, unknown>).wakeTime === 'string'
    && typeof (settings as Record<string, unknown>).sleepTime === 'string'
    && Number.isFinite((settings as Record<string, unknown>).breakMinutes);
}
