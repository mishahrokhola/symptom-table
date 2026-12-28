import { LineChart, ScatterChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components';
import { EChartsCoreOption, use } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import {
  ChartData,
  DayMarks,
  DayRow,
  DrugEventKind,
  eventLabel,
  formatAmount,
  formatAverage,
  formatDayLabel,
  formatSlot,
  formatTaken,
  fromDayNumber,
  SLOT_IDS,
  SLOT_LABELS,
  DrugEvent,
  eventWords,
  printableText,
  View,
} from '../../core';
import {
  ACUTE_COLOR,
  AD_COLOR,
  EVENT_COLORS,
  INJECTION_COLOR,
  mixHex,
  SLOT_COLORS,
} from '../ui/colors';

/** ECharts option for the symptom chart, shared by the page (SymptomChart) and the PDF report. */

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
export const NARROW_PX = 600;
export const windowDays = (narrow: boolean) => (narrow ? WINDOW_DAYS_NARROW : WINDOW_DAYS);
/** Roughly one date label per this many pixels of chart width (a "07.04" label is ~35px). */
export const PX_PER_LABEL = 55;
const AVERAGE_SERIES = 'Середнє за день';
const ACUTE_SERIES = 'Від нападу';

/** Line style per event kind: first / restarted solid, dose change dashed, resumed dotted, last grey. */
export const EVENT_LINE: Record<DrugEventKind, 'solid' | 'dashed' | 'dotted'> = {
  first: 'solid',
  injection: 'solid',
  restarted: 'solid',
  resumed: 'dotted',
  dose_change: 'dashed',
  last: 'solid',
};

export interface Palette {
  readonly dark: boolean;
  readonly fg: string;
  readonly muted: string;
  readonly grid: string;
  readonly border: string;
  readonly surface: string;
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/** "2026-03-07" -> "07.03" */
const shortDay = (x: number) => {
  const iso = fromDayNumber(Math.round(x));
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
};

/** Canvas has no color-mix(): lighten hues for the dark theme here. */
const onTheme = (color: string, p: Palette, amount = 0.3) =>
  p.dark ? mixHex(color, '#ffffff', amount) : color;

function tooltipHtml(row: DayRow, marks: DayMarks | undefined, p: Palette): string {
  const line = (label: string, text: string) =>
    `<div><span style="color:${p.muted}">${esc(label)}:</span> ${esc(text)}</div>`;
  const parts = [
    `<div style="font-weight:600;margin-bottom:2px">${esc(formatDayLabel(row))}</div>`,
  ];
  for (const s of SLOT_IDS) {
    const dot = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;background:${onTheme(SLOT_COLORS[s], p, 0.25)}"></span>`;
    parts.push(`<div>${dot}${esc(SLOT_LABELS[s])}: <b>${esc(formatSlot(row, s))}</b></div>`);
  }
  parts.push(
    `<div style="margin-bottom:2px">${esc(AVERAGE_SERIES)}: <b>${esc(formatAverage(row))}</b></div>`,
  );
  if (row.taken.length) parts.push(line('Ліки', row.taken.map(formatTaken).join(', ')));
  if (row.events.length) parts.push(line('Події', row.events.map((e) => eventLabel(e)).join('; ')));
  if (marks?.keywords.length)
    parts.push(line('У нотатках', marks.keywords.map((k) => k.keyword.label).join(', ')));
  if (marks?.antidepressants.length)
    parts.push(line('АД', marks.antidepressants.map((a) => a.label).join('; ')));
  if (marks?.injections.length)
    parts.push(line('Укол', marks.injections.map((i) => i.group).join(', ')));
  if (marks?.acute.length) {
    const text = marks.acute
      .map((a) => `${a.marker} ${formatAmount(a.amount)}`.trim() + `: ${a.groups.join(', ')}`)
      .join('; ');
    parts.push(line('Від нападу', text));
  }
  return `<div style="max-width:300px;white-space:normal;line-height:1.4">${parts.join('')}</div>`;
}

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';
const PRINT_LABEL_SIZE = 12;
const PRINT_LABEL_EVENTS = 3;

let ruler: CanvasRenderingContext2D | null = null;

/** Own word wrap: ECharts takes every Cyrillic letter for a full-width one and breaks lines too early. */
function wrap(text: string, width: number, fontSize: number): string {
  ruler ??= document.createElement('canvas').getContext('2d')!;
  ruler.font = `${fontSize}px ${FONT}`;
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word;
    if (line && ruler.measureText(longer).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  return [...lines, line].join('\n');
}

/** Print: every event from a new line, in words, without the details (they are in the table). */
function printLabel(events: readonly DrugEvent[], width: number): string {
  const labels = events.map((e) => {
    const words = eventWords(e)
      .replace(/ \(.*\)$/, '')
      .replace(/ (\S{1,3})$/, '\u00a0$1'); // keep "40 мг" together
    return wrap(`${printableText(e.group)}: ${words}`, width, PRINT_LABEL_SIZE);
  });
  if (labels.length <= PRINT_LABEL_EVENTS) return labels.join('\n');
  const rest = labels.length - PRINT_LABEL_EVENTS + 1;
  return [...labels.slice(0, PRINT_LABEL_EVENTS - 1), `і ще ${rest}`].join('\n');
}

const DAY_STEPS = [1, 2, 5, 7, 10, 14];

export interface ChartLook {
  readonly palette: Palette;
  /** Phones: a shorter initial window. */
  readonly narrow: boolean;
  /** How many date labels fit the width. */
  readonly labels: number;
  /** For the PDF: the whole period at once, without the legend, slider and tooltip. */
  readonly print?: boolean;
  /** The longest event label in px, before it is cut with "…" (in print, wrapped). */
  readonly labelWidth?: number;
}

export function buildOption(view: View, data: ChartData, look: ChartLook): EChartsCoreOption {
  const { palette: p, narrow, labels, print = false, labelWidth = 180 } = look;
  const days = data.xMax - data.xMin + 1;
  const visibleDays = windowDays(narrow);
  const long = !print && days > visibleDays;
  const rows = new Map(view.rows.map((r) => [r.date, r]));
  const xRange = { min: data.xMin - 0.5, max: data.xMax + 0.5 };
  // Layout from the bottom up, so the chart adapts to the container height (phones are shorter).
  const stripHeight = 16;
  const stripBottom = long ? 62 : 24; // room for date labels (+ the zoom slider)
  const mainTop = print ? 8 : 40;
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
          itemStyle: {
            color: b.keyword?.color ?? AD_COLOR,
            opacity: p.dark ? (b.keyword ? 0.22 : 0.3) : b.keyword ? 0.16 : 0.18,
          },
        },
        { xAxis: b.x + 0.5 },
      ]),
    },
    markLine: {
      silent: true,
      symbol: ['none', 'none'],
      animation: false,
      // On paper the labels are larger: keep the average line above them.
      ...(print ? { z: 2 } : {}),
      data: data.events.map((e) => {
        // Injections: bolder solid line in their own colour, so a monthly injection stands out.
        const color = onTheme(e.injection ? INJECTION_COLOR : EVENT_COLORS[e.kind], p, 0.35);
        const type = e.injection ? 'solid' : EVENT_LINE[e.kind];
        const width = e.injection ? 2.5 : e.kind === 'last' ? 1 : 1.5;
        return {
          xAxis: e.x,
          lineStyle: { color, type, width, opacity: e.kind === 'last' && !e.injection ? 0.7 : 1 },
          label: {
            formatter: print ? printLabel(e.events, labelWidth) : e.label,
            // On paper the first days have no room to the left of the line.
            position: print && e.x - data.xMin < 3 ? 'insideEndBottom' : 'insideEndTop',
            color: print ? mixHex(color, '#000000', 0.2) : color,
            fontSize: print ? PRINT_LABEL_SIZE : 10,
            ...(print ? {} : { overflow: 'truncate', width: labelWidth }),
            // A halo keeps the text readable over neighbouring lines without covering the data.
            ...(print ? { opacity: 1, textBorderColor: p.surface, textBorderWidth: 3 } : {}),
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
  const xAxisBase = {
    type: 'value',
    ...xRange,
    minInterval: 1,
    splitNumber: labels,
    splitLine: { show: false },
  };
  // Print has no zoom: evenly spaced dates from the first day.
  const step = DAY_STEPS.find((s) => days / s <= labels) ?? DAY_STEPS.at(-1)!;
  const printDays = print
    ? {
        customValues: Array.from(
          { length: Math.ceil(days / step) },
          (_, i) => data.xMin + i * step,
        ),
      }
    : {};

  return {
    animation: false,
    textStyle: {
      fontFamily: FONT,
    },
    legend: {
      show: !print,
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
      {
        ...xAxisBase,
        gridIndex: 0,
        axisLabel: { show: false },
        axisTick: { show: false },
        axisLine: { lineStyle: { color: p.border } },
      },
      {
        ...xAxisBase,
        gridIndex: 1,
        axisLine: { show: false },
        axisTick: { lineStyle: { color: p.border }, ...printDays },
        axisLabel: {
          color: p.muted,
          hideOverlap: true,
          showMinLabel: print,
          showMaxLabel: print,
          ...printDays,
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
      show: !print,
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
