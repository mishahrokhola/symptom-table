import { inject, Injectable, signal } from '@angular/core';
import { Archive, fileToCsvText, loadArchive } from '../core';
import { FileVault } from './file-vault';

/** The file the archive came from, kept in memory so it can be saved on the device on request. */
interface Source {
  readonly blob: Blob;
  readonly name: string;
  readonly sample: boolean;
}

/**
 * Holds the loaded archive in memory. The file itself is saved on the device (IndexedDB) only
 * while the user keeps "Зберегти файл на цьому пристрої" on; then it opens again on the next visit.
 */
@Injectable({ providedIn: 'root' })
export class ArchiveStore {
  private readonly vault = inject(FileVault);
  private source: Source | null = null;

  readonly archive = signal<Archive | null>(null);
  readonly fileName = signal<string | null>(null);
  /** The loaded file is the bundled synthetic sample (never saved). */
  readonly isSample = signal(false);
  readonly error = signal<string | null>(null);
  readonly loading = signal(false);

  constructor() {
    void this.restore();
  }

  /** Opens the file saved on this device, if there is one. */
  private async restore(): Promise<void> {
    this.loading.set(true);
    const saved = await this.vault.load();
    if (saved && !this.archive()) await this.open(saved.blob, saved.name, false);
    else this.loading.set(false);
  }

  async loadFile(file: Blob, name: string): Promise<void> {
    if ((await this.open(file, name, false)) && this.vault.saved()) await this.vault.save(name, file);
  }

  /** The bundled synthetic sample (same origin, allowed by connect-src 'self'). */
  async loadSample(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await fetch('sample/sample-export.zip');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await this.open(await res.blob(), 'Приклад (синтетичні дані)', true);
    } catch {
      this.loading.set(false);
      this.error.set('Не вдалося завантажити приклад.');
    }
  }

  /** Turns saving of the current file on this device on or off (off deletes the saved copy). */
  async setSaving(on: boolean): Promise<boolean> {
    if (!on) {
      await this.vault.remove();
      return true;
    }
    const s = this.source;
    if (!s || s.sample) return false;
    return this.vault.save(s.name, s.blob);
  }

  clear(): void {
    this.archive.set(null);
    this.fileName.set(null);
    this.isSample.set(false);
    this.error.set(null);
    this.source = null;
  }

  private async open(blob: Blob, name: string, sample: boolean): Promise<boolean> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const text = await fileToCsvText(blob);
      this.archive.set(loadArchive(text));
      this.fileName.set(name);
      this.isSample.set(sample);
      this.source = { blob, name, sample };
      return true;
    } catch (e) {
      this.archive.set(null);
      this.error.set(e instanceof Error ? e.message : 'Не вдалося прочитати файл.');
      return false;
    } finally {
      this.loading.set(false);
    }
  }
}
