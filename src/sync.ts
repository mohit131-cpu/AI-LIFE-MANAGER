import type { LifeOSData } from './storage';

export interface RemoteSnapshot {
  data: LifeOSData;
  revision: string;
  updatedAt: number;
}

export interface SyncTransport {
  read(): Promise<RemoteSnapshot | null>;
  write(snapshot: Omit<RemoteSnapshot, 'revision'>, expectedRevision: string | null): Promise<RemoteSnapshot>;
}

export type SyncResult =
  | { status: 'uploaded'; snapshot: RemoteSnapshot }
  | { status: 'downloaded'; snapshot: RemoteSnapshot }
  | { status: 'up-to-date'; snapshot: RemoteSnapshot | null }
  | { status: 'conflict'; local: Omit<RemoteSnapshot, 'revision'>; remote: RemoteSnapshot };

export class SyncConflictError extends Error {
  constructor(readonly remote: RemoteSnapshot) {
    super('This LifeOS account was updated on another device. Choose which copy to keep before syncing.');
    this.name = 'SyncConflictError';
  }
}

export function createSyncSnapshot(data: LifeOSData, updatedAt = Date.now()): Omit<RemoteSnapshot, 'revision'> {
  return { data: structuredClone(data), updatedAt };
}

export async function syncLifeOS(
  local: Omit<RemoteSnapshot, 'revision'>,
  transport: SyncTransport,
  lastSyncedRevision: string | null,
  direction: 'automatic' | 'upload' | 'download' = 'automatic'
): Promise<SyncResult> {
  const remote = await transport.read();
  if (direction === 'download') {
    if (!remote) return { status: 'up-to-date', snapshot: null };
    return { status: 'downloaded', snapshot: remote };
  }
  if (direction === 'upload') {
    try {
      const snapshot = await transport.write(local, remote?.revision ?? null);
      return { status: 'uploaded', snapshot };
    } catch (error) {
      if (error instanceof SyncConflictError) return { status: 'conflict', local, remote: error.remote };
      throw error;
    }
  }
  if (!remote) {
    const snapshot = await transport.write(local, null);
    return { status: 'uploaded', snapshot };
  }
  if (remote.revision === lastSyncedRevision) {
    if (remote.updatedAt >= local.updatedAt) return { status: 'up-to-date', snapshot: remote };
    try {
      const snapshot = await transport.write(local, remote.revision);
      return { status: 'uploaded', snapshot };
    } catch (error) {
      if (error instanceof SyncConflictError) return { status: 'conflict', local, remote: error.remote };
      throw error;
    }
  }
  if (remote.updatedAt === local.updatedAt) return { status: 'up-to-date', snapshot: remote };
  return { status: 'conflict', local, remote };
}
