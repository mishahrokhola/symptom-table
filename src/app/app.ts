import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ArchiveStore } from './archive.store';
import { Upload } from './upload/upload';
import { Filters } from './filters/filters';
import { DayTable } from './table/day-table';
import { Markers } from './markers/markers';
import { SymptomChart } from './chart/chart';

@Component({
  imports: [Upload, Filters, Markers, SymptomChart, DayTable],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly store = inject(ArchiveStore);
}
