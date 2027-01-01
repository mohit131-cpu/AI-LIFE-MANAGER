import { describe, expect, it } from 'vitest';
import type { LifeOSData } from './storage';
import { createSyncSnapshot, syncLifeOS, SyncConflictError, type RemoteSnapshot, type SyncTransport } from './sync';

const data: LifeOSData = { tasks: [], projects: [], goals: [], settings: { wakeTime: '10:00', sleepTime: '03:00', breakMinutes: 10 } };
function transport(initial: RemoteSnapshot | null): SyncTransport {
  let remote = initial;
  return {
    async read() { return remote; },
    async write(snapshot, expected) {
      if ((remote?.revision ?? null) !== expected) throw new SyncConflictError(remote!);
      remote = { ...snapshot, revision: 'rev-next' };
      return remote;
    }
  };
}

describe('LifeOS sync engine', () => {
  it('uploads a first local snapshot to an empty remote', async () => {
    const local = createSyncSnapshot(data, 10);
    const result = await syncLifeOS(local, transport(null), null);
    expect(result.status).toBe('uploaded');
  });
  it('downloads the remote snapshot when explicitly requested', async () => {
    const remote = { ...createSyncSnapshot(data, 20), revision: 'remote-1' };
    const result = await syncLifeOS(createSyncSnapshot(data, 10), transport(remote), null, 'download');
    expect(result).toEqual({ status: 'downloaded', snapshot: remote });
  });
  it('reports a conflict when both devices changed after last sync', async () => {
    const remote = { ...createSyncSnapshot(data, 20), revision: 'remote-2' };
    const result = await syncLifeOS(createSyncSnapshot(data, 30), transport(remote), 'old-revision');
    expect(result.status).toBe('conflict');
  });
  it('uploads local changes when remote still has the last synced revision', async () => {
    const remote = { ...createSyncSnapshot(data, 10), revision: 'same-revision' };
    const result = await syncLifeOS(createSyncSnapshot(data, 20), transport(remote), 'same-revision');
    expect(result.status).toBe('uploaded');
  });
});
