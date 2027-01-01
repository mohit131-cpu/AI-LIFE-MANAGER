import type { LifeOSData } from './storage';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient(options: {
            client_id: string;
            scope: string;
            callback: (response: { access_token?: string; error?: string }) => void;
          }): { requestAccessToken(options?: { prompt?: string }): void };
        };
      };
    };
  }
}

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILE_NAME = 'lifeos-sync.json';
let accessToken = '';
let tokenClient: { requestAccessToken(options?: { prompt?: string }): void } | null = null;

function loadGoogleIdentity(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>('script[data-lifeos-google-identity]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.dataset.lifeosGoogleIdentity = 'true';
      document.head.appendChild(script);
    }
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearInterval(checker);
      window.clearTimeout(timeout);
      if (error) reject(error);
      else resolve();
    };
    const checker = window.setInterval(() => {
      if (window.google?.accounts?.oauth2) finish();
    }, 100);
    const timeout = window.setTimeout(() => {
      finish(new Error('Google sign-in is taking too long to load. Check the connection or allow accounts.google.com in this browser.'));
    }, 15000);
    script.addEventListener('error', () => finish(new Error('Google sign-in library could not load.')), { once: true });
    if (window.google?.accounts?.oauth2) finish();
  });
}

export async function connectGoogleDrive(clientId: string, silent = false): Promise<void> {
  if (!clientId) throw new Error('Google Drive is not configured yet. Add the GOOGLE_CLIENT_ID repository variable.');
  await loadGoogleIdentity();
  const oauth = window.google?.accounts?.oauth2;
  if (!oauth) throw new Error('Google authorization is unavailable in this browser.');

  const requestToken = (prompt: string): Promise<void> => new Promise((resolve, reject) => {
    let settled = false;
    const timeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Google sign-in did not respond. Allow pop-ups for this site, then try Connect Drive again.'));
    }, 30000);
    tokenClient = oauth.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: response => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (response.error || !response.access_token) {
          const error = new Error(response.error || 'Google Drive authorization was not completed.');
          (error as Error & { code?: string }).code = response.error;
          reject(error);
          return;
        }
        accessToken = response.access_token;
        resolve();
      }
    });
    tokenClient.requestAccessToken({ prompt });
  });

  // First try the already signed-in Google account without showing a login screen.
  // Only ask the user to choose an account if Google requires an interactive step.
  try {
    await requestToken('');
  } catch (error) {
    const code = error instanceof Error ? (error as Error & { code?: string }).code : '';
    if (code !== 'interaction_required' && code !== 'login_required' && code !== 'consent_required') throw error;
    await requestToken('select_account');
  }
}

export function disconnectGoogleDrive(): void {
  accessToken = '';
}

async function driveRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  if (!accessToken) throw new Error('Connect Google Drive first.');
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, ...(init.headers || {}) }
  });
  if (!response.ok) throw new Error(`Google Drive sync failed (${response.status}).`);
  return response.json() as Promise<T>;
}

interface DriveFile { id: string; modifiedTime: string; }
interface DriveList { files: DriveFile[]; }
interface RemoteSnapshot { app: 'LifeOS'; version: 1; updatedAt: number; data: LifeOSData; }

async function findSnapshot(): Promise<DriveFile | null> {
  const query = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const result = await driveRequest<DriveList>(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,modifiedTime)&pageSize=1`);
  return result.files[0] ?? null;
}

async function readSnapshot(fileId: string): Promise<RemoteSnapshot> {
  if (!accessToken) throw new Error('Connect Google Drive first.');
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!response.ok) throw new Error(`Could not download LifeOS data (${response.status}).`);
  const value = await response.json() as RemoteSnapshot;
  if (value?.app !== 'LifeOS' || value.version !== 1 || !value.data || !Array.isArray(value.data.tasks) || !Array.isArray(value.data.projects)) {
    throw new Error('The Google Drive LifeOS backup is invalid. Local data was not changed.');
  }
  return value;
}

async function writeSnapshot(snapshot: RemoteSnapshot, file: DriveFile | null): Promise<void> {
  if (!accessToken) throw new Error('Connect Google Drive first.');
  const body = JSON.stringify(snapshot);
  if (file) {
    await driveRequest(`https://www.googleapis.com/upload/drive/v3/files/${file.id}?uploadType=media`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body
    });
    return;
  }
  const boundary = 'lifeos_sync_boundary';
  const metadata = JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' });
  const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
  await driveRequest('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart
  });
}

export async function syncLifeOSData(localData: LifeOSData, localUpdatedAt: number): Promise<{ data: LifeOSData; updatedAt: number; direction: 'uploaded' | 'downloaded' | 'unchanged' }> {
  const remoteFile = await findSnapshot();
  if (!remoteFile) {
    const initialTimestamp = localUpdatedAt || Date.now();
    await writeSnapshot({ app: 'LifeOS', version: 1, updatedAt: initialTimestamp, data: localData }, null);
    return { data: localData, updatedAt: initialTimestamp, direction: 'uploaded' };
  }
  const remote = await readSnapshot(remoteFile.id);
  // A device that has never synced must adopt the existing cloud snapshot first.
  // Treating a fresh device's current timestamp as newer could overwrite the owner's data.
  if (localUpdatedAt <= 0 || remote.updatedAt > localUpdatedAt) {
    return { data: remote.data, updatedAt: remote.updatedAt, direction: 'downloaded' };
  }
  if (localUpdatedAt > remote.updatedAt) {
    await writeSnapshot({ app: 'LifeOS', version: 1, updatedAt: localUpdatedAt, data: localData }, remoteFile);
    return { data: localData, updatedAt: localUpdatedAt, direction: 'uploaded' };
  }
  return { data: localData, updatedAt: localUpdatedAt, direction: 'unchanged' };
}
