import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ArchiveStore } from '../archive.store';

@Component({
  selector: 'app-upload',
  templateUrl: './upload.html',
  styleUrl: './upload.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Upload {
  protected readonly store = inject(ArchiveStore);
  protected readonly dragOver = signal(false);

  protected onPick(input: HTMLInputElement): void {
    const file = input.files?.[0];
    if (file) void this.store.loadFile(file, file.name);
    input.value = '';
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) void this.store.loadFile(file, file.name);
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(true);
  }
}
