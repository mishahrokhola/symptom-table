import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { formatDate, reportFileName } from '../../core';
import { SettingsStore } from '../settings.store';
import { ViewStore } from '../view.store';
import type { ReportLayout } from './report';

const LAYOUTS: readonly { id: ReportLayout; label: string }[] = [
  { id: 'months', label: 'Місяць на сторінку' },
  { id: 'overview', label: 'Графік, потім таблиця' },
];

/** PDF settings in a native modal <dialog>. The generator itself is loaded only when the PDF is requested. */
@Component({
  selector: 'app-pdf-dialog',
  templateUrl: './pdf-dialog.html',
  styleUrl: './pdf-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfDialog {
  private readonly store = inject(ViewStore);
  private readonly settings = inject(SettingsStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private opener: HTMLElement | null = null;

  /** Editable; goes back to the default when another symptom is chosen. */
  protected readonly title = linkedSignal(() => {
    const symptom = this.store.symptom();
    return symptom ? `Щоденник симптому: ${symptom}` : 'Щоденник симптомів';
  });
  protected readonly layouts = LAYOUTS;
  protected readonly layout = signal<ReportLayout>('months');
  protected readonly chart = signal(true);
  protected readonly table = signal(true);
  protected readonly notes = signal(true);
  /** Follow the table on the page until changed here. */
  protected readonly events = linkedSignal(() => this.store.showEvents());
  protected readonly skipped = linkedSignal(() => this.store.showSkipped());
  protected readonly average = linkedSignal(() => this.store.showAverage());

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly done = signal<string | null>(null);

  protected readonly subject = computed(() => {
    const p = this.store.period();
    if (!p) return '';
    return [this.store.symptom(), `${formatDate(p.from)} — ${formatDate(p.to)}`]
      .filter(Boolean)
      .join(' · ');
  });
  protected readonly layoutHint = computed(() => {
    const [chart, table] = [this.chart(), this.table()];
    if (this.layout() === 'months') {
      if (!table) return 'Окремий графік на кожен місяць, по два на сторінку.';
      const what = chart
        ? 'Кожен місяць з нової сторінки: графік і під ним таблиця.'
        : 'Таблиця кожного місяця — з нової сторінки.';
      return `${what} Якщо записів багато, вона перейде на наступну.`;
    }
    if (!chart) return 'Одна таблиця за весь період.';
    const charts = 'один графік до трьох місяців, для довшого періоду — графік на кожен місяць';
    return table ? `Спершу ${charts}, далі одна таблиця.` : `Лише ${charts}.`;
  });

  open(): void {
    this.error.set(null);
    this.done.set(null);
    this.opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.dialog().nativeElement.showModal();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  protected onClose(): void {
    this.opener?.focus();
    this.opener = null;
  }

  protected onBackdrop(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.close();
  }

  protected async create(): Promise<void> {
    const view = this.store.view();
    if (!view || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.done.set(null);
    try {
      const { buildReport } = await import('./report');
      // Layout blocks the main thread: let the "working" state paint first.
      await new Promise((resolve) => setTimeout(resolve, 50));
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const blob = await buildReport(view, {
        title: this.title(),
        layout: this.layout(),
        chart: this.chart(),
        table: this.table(),
        notes: this.notes(),
        events: this.events(),
        skipped: this.skipped(),
        average: this.average(),
        chartOptions: {
          eventKinds: this.store.chartEventKinds(),
          keyDrugsOnly: this.store.chartKeyDrugsOnly(),
        },
        keywords: this.settings.keywords(),
        today: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
      });
      const name = reportFileName(view.symptom, view.period);
      this.download(blob, name);
      this.done.set(name);
    } catch (e) {
      console.error(e);
      this.error.set('Не вдалося створити PDF. Спробуйте коротший період або оновіть сторінку.');
    } finally {
      this.busy.set(false);
    }
  }

  private download(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    // Mobile browsers may start reading the blob a little later.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
