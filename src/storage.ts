import type { Project, Task } from './types';

export interface LifeOSGoal {
  id: string; title: string; category: string; target: number; current: number;
  unit: string; deadline: string; status: 'active' | 'completed'; createdAt: number;
}
export interface LifeOSData {
  tasks: Task[];
  projects: Project[];
  goals: LifeOSGoal[];
  settings: { wakeTime: string; sleepTime: string; breakMinutes: number };
}
export const LIFEOS_DB_NAME = 'lifeos-local';
export const LIFEOS_DB_VERSION = 1;
const STORE = 'app-data';
const KEY = 'primary';

const defaultProjects: Project[] = [
  { id: 'motion-klicks', name: 'Motion Klicks', description: 'Agency operations and client work', deadline: '', status: 'active' },
  { id: 'personal', name: 'Personal', description: 'Personal tasks and life admin', deadline: '', status: 'active' }
];

function readJson<T>(storage: Pick<Storage, 'getItem'>, key: string, fallback: T): T {
  // Missing legacy keys are normal; present-but-unreadable data must stop migration.
  const raw = storage.getItem(key);
  if (raw === null) return fallback;
  try { return JSON.parse(raw) as T; }
  catch { throw new Error(`Legacy LifeOS data for "${key}" is invalid JSON. Original data was left untouched.`); }
}

export function readLegacyLifeOSData(storage: Pick<Storage, 'getItem'>, defaults: LifeOSData): LifeOSData {
  const tasks = readJson<unknown>(storage, 'lifeos-tasks', defaults.tasks);
  const projects = readJson<unknown>(storage, 'lifeos-projects', defaultProjects);
  const goals = readJson<unknown>(storage, 'lifeos-goals', []);
  const rawSettings = readJson<unknown>(storage, 'lifeos-settings', {});
  const settings = rawSettings && typeof rawSettings === 'object' && !Array.isArray(rawSettings)
    ? rawSettings as Record<string, unknown> : {};
  return {
    tasks: Array.isArray(tasks) ? tasks as Task[] : defaults.tasks,
    projects: Array.isArray(projects) ? projects as Project[] : defaultProjects,
    goals: Array.isArray(goals) ? goals as LifeOSGoal[] : [],
    settings: {
      wakeTime: typeof settings.wakeTime === 'string' ? settings.wakeTime : defaults.settings.wakeTime,
      sleepTime: typeof settings.sleepTime === 'string' ? settings.sleepTime : defaults.settings.sleepTime,
      breakMinutes: Number.isFinite(Number(settings.breakMinutes))
        ? Math.min(120, Math.max(0, Number(settings.breakMinutes))) : defaults.settings.breakMinutes
    }
  };
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB is not available in this browser.'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(LIFEOS_DB_NAME, LIFEOS_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open LifeOS database.'));
    request.onblocked = () => reject(new Error('LifeOS database upgrade is blocked by another open tab.'));
  });
}

export async function readLifeOSData(): Promise<LifeOSData | null> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve((request.result as LifeOSData | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('Could not read LifeOS data.'));
      tx.onabort = () => reject(tx.error ?? new Error('LifeOS read transaction aborted.'));
    });
  } finally { db.close(); }
}

export function createSerialWriteQueue<T>() {
  let queue: Promise<void> = Promise.resolve();
  return (operation: () => Promise<T>): Promise<T> => {
    const result = queue.then(operation, operation);
    queue = result.then(() => undefined, () => undefined);
    return result;
  };
}

const enqueueDatabaseWrite = createSerialWriteQueue<void>();

async function persistLifeOSData(data: LifeOSData): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(data, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Could not save LifeOS data.'));
      tx.onabort = () => reject(tx.error ?? new Error('LifeOS save transaction aborted.'));
    });
  } finally { db.close(); }
}

export function writeLifeOSData(data: LifeOSData): Promise<void> {
  // Serialize snapshots so a slower older transaction can never overwrite newer app state.
  return enqueueDatabaseWrite(() => persistLifeOSData(data));
}

export async function loadOrMigrateLifeOSData(
  legacyStorage: Pick<Storage, 'getItem' | 'setItem'>,
  defaults: LifeOSData
): Promise<{ data: LifeOSData; migrated: boolean }> {
  const existing = await readLifeOSData();
  if (existing) return { data: existing, migrated: false };
  const legacy = readLegacyLifeOSData(legacyStorage, defaults);
  // Commit to IndexedDB before marking migration complete; legacy keys remain as a recovery copy.
  await writeLifeOSData(legacy);
  legacyStorage.setItem('lifeos-indexeddb-migrated', '1');
  return { data: legacy, migrated: true };
}
