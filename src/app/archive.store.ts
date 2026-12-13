import { Injectable, signal } from '@angular/core';
import { Archive, fileToCsvText, loadArchive } from '../core';

/**
 * Holds the loaded archive in memory only. Nothing is persisted: a page reload drops the data.
 */
@Injectable({ providedIn: 'root' })
export class ArchiveStore {
  readonly archive = signal<Archive | null>(null);
  readonly fileName = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly loading = signal(false);

  async loadFile(file: Blob, name: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const text = await fileToCsvText(file);
      this.archive.set(loadArchive(text));
      this.fileName.set(name);
    } catch (e) {
      this.archive.set(null);
      this.error.set(e instanceof Error ? e.message : 'Не вдалося прочитати файл.');
    } finally {
      this.loading.set(false);
    }
  }

  /** The bundled synthetic sample (same origin, allowed by connect-src 'self'). */
  async loadSample(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await fetch('sample/sample-export.zip');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await this.loadFile(await res.blob(), 'Приклад (синтетичні дані)');
    } catch {
      this.loading.set(false);
      this.error.set('Не вдалося завантажити приклад.');
    }
  }

  clear(): void {
    this.archive.set(null);
    this.fileName.set(null);
    this.error.set(null);
  }
}
