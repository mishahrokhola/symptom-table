import { Injectable, signal } from '@angular/core';

const DB_NAME = 'symptom-table';
const STORE = 'files';
const KEY = 'export';

interface StoredFile {
  readonly name: string;
  /** ISO date-time of saving. */
  readonly savedAt: string;
  readonly blob: Blob;
}

export interface SavedFileInfo {
  readonly name: string;
  readonly savedAt: string;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * The original export file, kept in IndexedDB on this device only when the user ticks
 * "Зберегти файл на цьому пристрої". One file at most: a new one replaces it.
 */
@Injectable({ providedIn: 'root' })
export class FileVault {
  /** What is stored now (null: nothing). */
  readonly saved = signal<SavedFileInfo | null>(null);

  private db: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.db;
  }

  private async store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await this.open()).transaction(STORE, mode).objectStore(STORE);
  }

  /** Reads the stored file, if any. Never throws: storage may be unavailable. */
  async load(): Promise<StoredFile | null> {
    try {
      if (typeof indexedDB === 'undefined') return null;
      const file = (await request((await this.store('readonly')).get(KEY))) as StoredFile | undefined;
      this.saved.set(file ? { name: file.name, savedAt: file.savedAt } : null);
      return file ?? null;
    } catch {
      return null;
    }
  }

  async save(name: string, blob: Blob): Promise<boolean> {
    try {
      const file: StoredFile = { name, savedAt: new Date().toISOString(), blob };
      await request((await this.store('readwrite')).put(file, KEY));
      this.saved.set({ name: file.name, savedAt: file.savedAt });
      // Ask the browser not to evict it under storage pressure (granted or not, it still works).
      void navigator.storage?.persist?.();
      return true;
    } catch {
      return false;
    }
  }

  async remove(): Promise<void> {
    try {
      await request((await this.store('readwrite')).delete(KEY));
    } catch {
      // Nothing stored or storage unavailable: either way nothing is kept.
    }
    this.saved.set(null);
  }
}
