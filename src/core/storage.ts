import type { AppSettings, BackupRecord, HistoryEntry, WorkspaceFile } from '../types/metavault';

const DB_NAME = 'metavault_local_db';
const DB_VERSION = 1;
const STORE_FILES = 'workspace_files';
const STORE_BACKUPS = 'verified_backups';

const SETTINGS_KEY = 'metavault_settings_v1';
const HISTORY_KEY = 'metavault_history_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  darkMode: true,
  palette: 'CYAN_PURPLE',
  largeFileThresholdMb: 149,
  maxBatchConcurrency: 2,
  autoVerifyOutput: true,
  defaultCleanSuffix: true,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(entries: HistoryEntry[]): void {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 300)));
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
        db.createObjectStore(STORE_BACKUPS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function getAllWorkspaceFiles(): Promise<WorkspaceFile[]> {
  try {
    const rows = await withStore<WorkspaceFile[]>(STORE_FILES, 'readonly', (s) => s.getAll());
    return rows.sort((a, b) => b.lastModifiedMs - a.lastModifiedMs);
  } catch {
    return [];
  }
}

export async function putWorkspaceFile(file: WorkspaceFile): Promise<void> {
  await withStore(STORE_FILES, 'readwrite', (s) => s.put(file));
}

export async function deleteWorkspaceFile(id: string): Promise<void> {
  await withStore(STORE_FILES, 'readwrite', (s) => s.delete(id));
}

export async function getAllBackups(): Promise<BackupRecord[]> {
  try {
    const rows = await withStore<BackupRecord[]>(STORE_BACKUPS, 'readonly', (s) => s.getAll());
    return rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

export async function putBackupRecord(record: BackupRecord): Promise<void> {
  await withStore(STORE_BACKUPS, 'readwrite', (s) => s.put(record));
}

export async function deleteBackupRecord(id: string): Promise<void> {
  await withStore(STORE_BACKUPS, 'readwrite', (s) => s.delete(id));
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function createVerifiedBackup(source: WorkspaceFile): Promise<BackupRecord> {
  const hash1 = await computeSha256Hex(source.bytes);
  const cloned = new Uint8Array(source.bytes);
  const hash2 = await computeSha256Hex(cloned);
  if (hash1 !== hash2 || cloned.byteLength !== source.bytes.byteLength) {
    throw new Error('Backup SHA-256 checksum verification failed.');
  }
  const record: BackupRecord = {
    id: `bak_${crypto.randomUUID()}`,
    originalFileId: source.id,
    originalFileName: source.name,
    mimeType: source.mimeType,
    sizeBytes: cloned.byteLength,
    sha256Hex: hash1,
    createdAtMs: Date.now(),
    bytes: cloned,
  };
  await putBackupRecord(record);
  return record;
}
