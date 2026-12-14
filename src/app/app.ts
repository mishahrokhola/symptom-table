import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { pluralForm, RECORD_FORMS } from '../core';
import { ArchiveStore } from './archive.store';
import { SymptomChart } from './chart/chart';
import { Filters } from './filters/filters';
import { SettingsDialog } from './settings/settings-dialog';
import { DayTable } from './table/day-table';
import { Upload } from './upload/upload';

@Component({
  imports: [Upload, Filters, SymptomChart, DayTable, SettingsDialog],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly store = inject(ArchiveStore);
  protected readonly recordWord = (n: number) => pluralForm(n, RECORD_FORMS);
}
