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
import { LineChart, ScatterChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components';
import { EChartsCoreOption, init, use, type ECharts } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import {
  buildChartData,
  ChartData,
  DayMarks,
  DayRow,
  DrugEventKind,
  EVENT_KINDS,
  eventLabel,
  formatAmount,
  formatAverage,
  formatDayLabel,
  formatSlot,
  formatTaken,
  fromDayNumber,
  SLOT_IDS,
  SLOT_LABELS,
  View,
} from '../../core';
import { ACUTE_COLOR, AD_COLOR, EVENT_COLORS, INJECTION_COLOR, mixHex, SLOT_COLORS } from '../ui/colors';
import { SettingsStore } from '../settings.store';
import { ThemeStore } from '../ui/theme.store';
import { ViewStore } from '../view.store';

use([
  LineChart,
  ScatterChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  CanvasRenderer,
]);

/**
 * Periods longer than this many days get a zoom slider, and the chart opens on the last window.
 * Phones get a narrower window so points stay readable.
 */
const WINDOW_DAYS = 60;
const WINDOW_DAYS_NARROW = 30;
const NARROW_PX = 600;
const windowDays = (narrow: boolean) => (narrow ? WINDOW_DAYS_NARROW : WINDOW_DAYS);
/** Roughly one date label per this many pixels of chart width (a "07.04" label is ~35px). */
const PX_PER_LABEL = 55;
const AVERAGE_SERIES = 'Середнє за день';
const ACUTE_SERIES = 'Від нападу';

const EVENT_KIND_LABELS: Record<DrugEventKind, string> = {
  first: '▶ вперше',
  injection: '💉 укол',
  restarted: '▶ знову',
  resumed: '↺ відновлено',
  dose_change: '⇄ зміна дози',
  last: '■ останній прийом',
};

/** Line style per event kind (CLAUDE.md 6): first / restarted solid, dose change dashed, resumed dotted, last grey. */
const EVENT_LINE: Record<DrugEventKind, 'solid' | 'dashed' | 'dotted'> = {
  first: 'solid',
  injection: 'solid',
  restarted: 'solid',
  resumed: 'dotted',
  dose_change: 'dashed',
  last: 'solid',
};

interface Palette {
  readonly dark: boolean;
  readonly fg: string;
  readonly muted: string;
  readonly grid: string;
  readonly border: string;
  readonly surface: string;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** "2026-03-07" -> "07.03" */
const shortDay = (x: number) => {
  const iso = fromDayNumber(Math.round(x));
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
};

/** Canvas has no color-mix(): lighten hues for the dark theme here. */
const onTheme = (color: string, p: Palette, amount = 0.3) => (p.dark ? mixHex(color, '#ffffff', amount) : color);

function tooltipHtml(row: DayRow, marks: DayMarks | undefined, p: Palette): string {
  const line = (label: string, text: string) =>
    `<div><span style="color:${p.muted}">${esc(label)}:</span> ${esc(text)}</div>`;
  const parts = [`<div style="font-weight:600;margin-bottom:2px">${esc(formatDayLabel(row))}</div>`];
  for (const s of SLOT_IDS) {
    const dot = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;background:${onTheme(SLOT_COLORS[s], p, 0.25)}"></span>`;
    parts.push(`<div>${dot}${esc(SLOT_LABELS[s])}: <b>${esc(formatSlot(row, s))}</b></div>`);
  }
  parts.push(`<div style="margin-bottom:2px">${esc(AVERAGE_SERIES)}: <b>${esc(formatAverage(row))}</b></div>`);
  if (row.taken.length) parts.push(line('Ліки', row.taken.map(formatTaken).join(', ')));
  if (row.events.length) parts.push(line('Події', row.events.map((e) => eventLabel(e)).join('; ')));
  if (marks?.keywords.length) parts.push(line('У нотатках', marks.keywords.map((k) => k.keyword.label).join(', ')));
  if (marks?.antidepressants.length) parts.push(line('АД', marks.antidepressants.map((a) => a.label).join('; ')));
  if (marks?.injections.length) parts.push(line('Укол', marks.injections.map((i) => i.group).join(', ')));
  if (marks?.acute.length) {
    const text = marks.acute.map((a) => `${a.marker} ${formatAmount(a.amount)}`.trim() + `: ${a.groups.join(', ')}`).join('; ');
    parts.push(line('Від нападу', text));
  }
  return `<div style="max-width:300px;white-space:normal;line-height:1.4">${parts.join('')}</div>`;
}

function buildOption(view: View, data: ChartData, p: Palette, narrow: boolean, labels: number): EChartsCoreOption {
  const days = data.xMax - data.xMin + 1;
  const visibleDays = windowDays(narrow);
  const long = days > visibleDays;
  const rows = new Map(view.rows.map((r) => [r.date, r]));
  const xRange = { min: data.xMin - 0.5, max: data.xMax + 0.5 };
  // Layout from the bottom up, so the chart adapts to the container height (phones are shorter).
  const stripHeight = 16;
  const stripBottom = long ? 62 : 24; // room for date labels (+ the zoom slider)
  const mainTop = 40;
  const mainBottom = stripBottom + stripHeight + 6;

  // One neutral line: the slot colours stay for the tooltip and table, hues for events and day marks.
  const averageSeries = {
    type: 'line',
    name: AVERAGE_SERIES,
    data: data.average,
    connectNulls: false,
    showSymbol: true,
    symbolSize: 6,
    color: p.fg,
    lineStyle: { width: 2 },
    emphasis: { disabled: true },
    xAxisIndex: 0,
    yAxisIndex: 0,
    z: 3,
  };

  // Day columns and event lines hang off an empty helper series, so hiding the average in the legend keeps them.
  const decorations = {
    type: 'line',
    name: '__marks',
    data: [],
    xAxisIndex: 0,
    yAxisIndex: 0,
    silent: true,
    markArea: {
      silent: true,
      data: data.bands.map((b) => [
        {
          xAxis: b.x - 0.5,
          itemStyle: { color: b.keyword?.color ?? AD_COLOR, opacity: p.dark ? (b.keyword ? 0.22 : 0.3) : b.keyword ? 0.16 : 0.18 },
        },
        { xAxis: b.x + 0.5 },
      ]),
    },
    markLine: {
      silent: true,
      symbol: ['none', 'none'],
      animation: false,
      data: data.events.map((e) => {
        // Injections: bolder solid line in their own colour, so a monthly injection stands out.
        const color = onTheme(e.injection ? INJECTION_COLOR : EVENT_COLORS[e.kind], p, 0.35);
        const type = e.injection ? 'solid' : EVENT_LINE[e.kind];
        const width = e.injection ? 2.5 : e.kind === 'last' ? 1 : 1.5;
        return {
          xAxis: e.x,
          lineStyle: { color, type, width, opacity: e.kind === 'last' && !e.injection ? 0.7 : 1 },
          label: {
            formatter: e.label,
            position: 'insideEndTop',
            color,
            fontSize: 10,
            overflow: 'truncate',
            width: 180,
          },
        };
      }),
    },
  };

  const acuteColor = onTheme(ACUTE_COLOR, p, 0.35);
  // Same legend name as the markers below, so one legend click hides both.
  const acuteLines = {
    type: 'line',
    name: ACUTE_SERIES,
    data: [],
    xAxisIndex: 0,
    yAxisIndex: 0,
    color: acuteColor,
    silent: true,
    z: 1,
    markLine: {
      silent: true,
      symbol: ['none', 'none'],
      animation: false,
      label: { show: false },
      lineStyle: { color: acuteColor, type: 'solid', width: 1.5, opacity: p.dark ? 0.6 : 0.5 },
      data: data.acute.map((a) => ({ xAxis: a.x })),
    },
  };

  const acuteSeries = {
    type: 'scatter',
    name: ACUTE_SERIES,
    xAxisIndex: 1,
    yAxisIndex: 1,
    data: data.acute.map((a) => [a.x, 0.5]),
    symbol: 'triangle',
    symbolSize: 9,
    color: acuteColor,
    emphasis: { disabled: true },
  };

  // splitNumber is a hint: ECharts picks a round step (1, 2, 3, 5, 10 days…) for the visible range, also while zooming.
  const xAxisBase = { type: 'value', ...xRange, minInterval: 1, splitNumber: labels, splitLine: { show: false } };

  return {
    animation: false,
    textStyle: { fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif' },
    legend: {
      top: 4,
      left: 0,
      data: [AVERAGE_SERIES, ACUTE_SERIES],
      textStyle: { color: p.fg },
      inactiveColor: p.border,
      itemWidth: 18,
      itemHeight: 10,
    },
    grid: [
      { left: 30, right: 12, top: mainTop, bottom: mainBottom },
      { left: 30, right: 12, bottom: stripBottom, height: stripHeight },
    ],
    xAxis: [
      { ...xAxisBase, gridIndex: 0, axisLabel: { show: false }, axisTick: { show: false }, axisLine: { lineStyle: { color: p.border } } },
      {
        ...xAxisBase,
        gridIndex: 1,
        axisLine: { show: false },
        axisTick: { lineStyle: { color: p.border } },
        axisLabel: {
          color: p.muted,
          hideOverlap: true,
          showMinLabel: false,
          showMaxLabel: false,
          formatter: (v: number) => (Number.isInteger(v) ? shortDay(v) : ''),
        },
      },
    ],
    yAxis: [
      {
        type: 'value',
        gridIndex: 0,
        min: 0,
        max: 10,
        interval: 2,
        axisLabel: { color: p.muted },
        splitLine: { lineStyle: { color: p.grid } },
      },
      { type: 'value', gridIndex: 1, min: 0, max: 1, show: false },
    ],
    dataZoom: long
      ? [
          {
            type: 'inside',
            xAxisIndex: [0, 1],
            startValue: xRange.max - visibleDays,
            endValue: xRange.max,
            zoomOnMouseWheel: false,
            moveOnMouseWheel: false,
            moveOnMouseMove: true,
            preventDefaultMouseMove: false,
          },
          {
            type: 'slider',
            xAxisIndex: [0, 1],
            bottom: 6,
            height: 22,
            left: 30,
            right: 12,
            labelFormatter: (v: number) => shortDay(v),
            textStyle: { color: p.muted },
            borderColor: p.border,
            fillerColor: p.dark ? 'rgba(111,159,242,0.18)' : 'rgba(47,111,219,0.12)',
            dataBackground: { lineStyle: { color: p.border }, areaStyle: { color: p.grid } },
            showDetail: true,
          },
        ]
      : [],
    tooltip: {
      trigger: 'axis',
      confine: true,
      axisPointer: { type: 'line', lineStyle: { color: p.muted, type: 'dashed' } },
      backgroundColor: p.surface,
      borderColor: p.border,
      textStyle: { color: p.fg, fontSize: 13 },
      formatter: (params: { axisValue?: number; value?: unknown }[] | { axisValue?: number }) => {
        const first = Array.isArray(params) ? params[0] : params;
        const x = first?.axisValue;
        if (x === undefined) return '';
        const date = fromDayNumber(Math.round(x));
        const row = rows.get(date);
        return row ? tooltipHtml(row, view.marks.get(date), p) : '';
      },
    },
    // The average first: the zoom slider previews the first series.
    series: [averageSeries, acuteLines, decorations, acuteSeries],
  };
}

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

  protected readonly kinds = EVENT_KINDS.map((k) => ({ id: k, label: EVENT_KIND_LABELS[k], line: EVENT_LINE[k], color: EVENT_COLORS[k] }));
  protected readonly acuteColor = ACUTE_COLOR;
  protected readonly injectionColor = INJECTION_COLOR;
  protected readonly adColor = AD_COLOR;
  /** First keyword's colour (it wins when a day has several), for the hint under the chart. */
  protected readonly keywordColor = computed(() => this.settings.keywords()[0]?.color ?? null);

  private readonly data = computed(() => {
    const v = this.store.view();
    return v ? buildChartData(v, { eventKinds: this.store.chartEventKinds(), keyDrugsOnly: this.store.chartKeyDrugsOnly() }) : null;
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
      chart.setOption(buildOption(view, data, palette, narrow, labels), { notMerge: true });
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

  /** The ECharts instance, for the PDF export (stage 4). */
  instance(): ECharts | null {
    return this.chart();
  }
}
