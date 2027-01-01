import { DurableObject } from 'cloudflare:workers';

export interface Env {
  SYNC_ACCESS_TOKEN: string;
  ALLOWED_ORIGIN: string;
  LIFEOS_SYNC: DurableObjectNamespace<LifeOSSyncObject>;
}

interface Snapshot { data: unknown; revision: string; updatedAt: number; }
interface StoredSnapshot { data: unknown; revision: string; updatedAt: number; }

function response(body: unknown, status: number, origin: string, allowed: string): Response {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  if (origin === allowed && allowed) { headers.set('Access-Control-Allow-Origin', allowed); headers.set('Vary', 'Origin'); }
  return new Response(body === null ? null : JSON.stringify(body), { status, headers });
}

export class LifeOSSyncObject extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'GET') {
      const snapshot = await this.ctx.storage.get<StoredSnapshot>('snapshot');
      return snapshot ? Response.json(snapshot, { headers: { 'Cache-Control': 'no-store' } }) : new Response(null, { status: 404 });
    }
    if (request.method !== 'PUT') return Response.json({ error: 'Method not allowed.' }, { status: 405 });
    let body: unknown;
    try { body = await request.json(); } catch { return Response.json({ error: 'Invalid JSON.' }, { status: 400 }); }
    if (!body || typeof body !== 'object') return Response.json({ error: 'Invalid snapshot.' }, { status: 400 });
    const item = body as Record<string, unknown>;
    if (!item.data || typeof item.updatedAt !== 'number' || !Number.isFinite(item.updatedAt)) return Response.json({ error: 'Snapshot data and updatedAt are required.' }, { status: 400 });
    const current = await this.ctx.storage.get<StoredSnapshot>('snapshot');
    const expected = item.expectedRevision === null ? null : String(item.expectedRevision || '');
    if ((current?.revision ?? null) !== expected) return Response.json(current, { status: 409 });
    const next: StoredSnapshot = { data: item.data, updatedAt: item.updatedAt, revision: crypto.randomUUID() };
    await this.ctx.storage.put('snapshot', next);
    return Response.json(next);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGIN || '').replace(/\/$/, '');
    if (!allowed || !env.SYNC_ACCESS_TOKEN) return response({ error: 'Sync gateway is not configured.' }, 503, origin, allowed);
    if (origin && origin !== allowed) return response({ error: 'Origin not allowed.' }, 403, origin, allowed);
    if (request.method === 'OPTIONS') {
      if (origin !== allowed) return response({ error: 'Origin not allowed.' }, 403, origin, allowed);
      return new Response(null, { status: 204, headers: {
        'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin'
      } });
    }
    if (request.method !== 'GET' && request.method !== 'PUT') return response({ error: 'Method not allowed.' }, 405, origin, allowed);
    if (request.headers.get('Authorization') !== `Bearer ${env.SYNC_ACCESS_TOKEN}`) return response({ error: 'Unauthorized.' }, 401, origin, allowed);
    if (request.method === 'PUT' && Number(request.headers.get('Content-Length') || 0) > 2_000_000) return response({ error: 'Snapshot too large.' }, 413, origin, allowed);
    const id = env.LIFEOS_SYNC.idFromName('primary-user-snapshot');
    const stub = env.LIFEOS_SYNC.get(id);
    const forwarded = new Request(new URL(request.url).origin + '/snapshot', request);
    const upstream = await stub.fetch(forwarded);
    const body = upstream.status === 404 ? null : await upstream.json();
    return response(body, upstream.status, origin, allowed);
  }
};
