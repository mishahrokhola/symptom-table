import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ArchiveStore } from './archive.store';
import { Upload } from './upload/upload';
import { formatDate } from '../core';

@Component({
  imports: [Upload],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly store = inject(ArchiveStore);
  protected readonly formatDate = formatDate;
}
