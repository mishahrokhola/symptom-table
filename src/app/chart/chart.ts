import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { init, type ECharts } from 'echarts/core';
import { buildChartData, DrugEventKind, EVENT_KINDS } from '../../core';
import { ACUTE_COLOR, AD_COLOR, EVENT_COLORS, INJECTION_COLOR } from '../ui/colors';
import { SettingsStore } from '../settings.store';
import { ThemeStore } from '../ui/theme.store';
import { ViewStore } from '../view.store';
import {
  buildOption,
  EVENT_LINE,
  NARROW_PX,
  Palette,
  PX_PER_LABEL,
  windowDays,
} from './chart-option';

const EVENT_KIND_LABELS: Record<DrugEventKind, string> = {
  first: '▶ вперше',
  injection: '💉 укол',
  restarted: '▶ знову',
  resumed: '↺ відновлено',
  dose_change: '⇄ зміна дози',
  last: '■ останній прийом',
};

@Component({
  selector: 'app-chart',
  templateUrl: './chart.html',
  styleUrl: './chart.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SymptomChart {
  protected readonly store = inject(ViewStore);
  private readonly theme = inject(ThemeStore);
  private readonly settings = inject(SettingsStore);
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly chart = signal<ECharts | null>(null);

  protected readonly kinds = EVENT_KINDS.map((k) => ({
    id: k,
    label: EVENT_KIND_LABELS[k],
    line: EVENT_LINE[k],
    color: EVENT_COLORS[k],
  }));
  protected readonly acuteColor = ACUTE_COLOR;
  protected readonly injectionColor = INJECTION_COLOR;
  protected readonly adColor = AD_COLOR;
  /** First keyword's colour (it wins when a day has several), for the hint under the chart. */
  protected readonly keywordColor = computed(() => this.settings.keywords()[0]?.color ?? null);

  private readonly data = computed(() => {
    const v = this.store.view();
    return v
      ? buildChartData(v, {
          eventKinds: this.store.chartEventKinds(),
          keyDrugsOnly: this.store.chartKeyDrugsOnly(),
        })
      : null;
  });
  /** Chart narrower than NARROW_PX (phones): shorter initial window. */
  private readonly narrow = signal(false);
  /** How many date labels fit the current chart width. */
  private readonly labels = signal(8);
  protected readonly long = computed(() => {
    const d = this.data();
    return !!d && d.xMax - d.xMin + 1 > windowDays(this.narrow());
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const el = this.host().nativeElement;
      const chart = init(el, null, { renderer: 'canvas' });
      const resize = new ResizeObserver(() => {
        this.narrow.set(el.clientWidth < NARROW_PX);
        this.labels.set(Math.max(4, Math.floor((el.clientWidth - 42) / PX_PER_LABEL)));
        chart.resize();
      });
      resize.observe(el);
      destroyRef.onDestroy(() => {
        resize.disconnect();
        chart.dispose();
      });
      this.chart.set(chart);
    });

    effect(() => {
      const chart = this.chart();
      const view = this.store.view();
      const data = this.data();
      const dark = this.theme.dark();
      const narrow = this.narrow();
      const labels = this.labels();
      if (!chart || !view || !data) return;
      const css = (name: string) => this.theme.cssVar(name);
      const palette: Palette = {
        dark,
        fg: css('--fg'),
        muted: css('--muted'),
        grid: css('--grid-line'),
        border: css('--border'),
        surface: css('--surface'),
      };
      chart.setOption(buildOption(view, data, { palette, narrow, labels }), { notMerge: true });
      chart.resize();
    });
  }

  protected toggleKind(kind: DrugEventKind): void {
    this.store.chartEventKinds.update((set) => {
      const next = new Set(set);
      if (!next.delete(kind)) next.add(kind);
      return next;
    });
  }
}
