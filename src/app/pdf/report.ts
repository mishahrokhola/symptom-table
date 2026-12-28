import * as pdfMakeModule from 'pdfmake/build/pdfmake.js';
import robotoMedium from 'pdfmake/build/fonts/Roboto/Roboto-Medium.ttf';
import robotoRegular from 'pdfmake/build/fonts/Roboto/Roboto-Regular.ttf';
import type {
  Content,
  ContentStack,
  ContentText,
  TableCell,
  TDocumentDefinitions,
} from 'pdfmake/interfaces';
import {
  AntidepressantChange,
  acuteSummary,
  ChartOptions,
  DayMarks,
  DayRow,
  DrugClassInfo,
  EMPTY_CELL,
  EVENT_KINDS,
  eventWords,
  formatAmount,
  formatAverage,
  formatDate,
  formatSkipped,
  formatSlot,
  formatTaken,
  highlightKeywords,
  monthCharts,
  overviewCharts,
  Keyword,
  printableText,
  ReportChart,
  SLOT_IDS,
  SLOT_LABELS,
  View,
  WEEKDAY_LABELS,
} from '../../core';
import { DRUG_DICTIONARY } from '../dictionary';
import {
  ACUTE_COLOR,
  AD_COLOR,
  EVENT_COLORS,
  heatHex,
  INJECTION_COLOR,
  mixHex,
} from '../ui/colors';
import { chartImage, ChartSize, PRINT_PALETTE } from './chart-image';

/**
 * The PDF report. Loaded lazily (pdfmake, fonts and ECharts), built entirely in the browser.
 * Roboto has no ▶ ↺ ⇄ or emoji, so events are written in words and user text goes through printableText().
 */

/** 'months': every month on its own page, the chart above its table. 'overview': charts first, then one table. */
export type ReportLayout = 'months' | 'overview';

export interface ReportOptions {
  readonly title: string;
  readonly layout: ReportLayout;
  readonly chart: boolean;
  readonly table: boolean;
  readonly events: boolean;
  readonly notes: boolean;
  readonly skipped: boolean;
  readonly average: boolean;
  /** Which event lines the chart shows: the same filter as on the page. */
  readonly chartOptions: ChartOptions;
  readonly keywords: readonly Keyword[];
  /** Date of the report, "YYYY-MM-DD". */
  readonly today: string;
}

// The build is UMD: the bundler puts the pdfMake object on `default`, which the typings do not know about.
const pdfMake = (pdfMakeModule as unknown as { default: typeof pdfMakeModule }).default;
pdfMake.addVirtualFileSystem({
  'Roboto-Regular.ttf': { data: robotoRegular, encoding: 'binary' },
  'Roboto-Medium.ttf': { data: robotoMedium, encoding: 'binary' },
} as unknown as Parameters<typeof pdfMake.addVirtualFileSystem>[0]);
pdfMake.setFonts({ Roboto: { normal: 'Roboto-Regular.ttf', bold: 'Roboto-Medium.ttf' } });

const { fg: FG, muted: MUTED, grid: GRID, border: BORDER } = PRINT_PALETTE;
const NBSP = '\u00a0';
const MARGIN = 28;
const LONG_SIDE = 841.89;
const SHORT_SIDE = 595.28;

/** Chart sizes in px, scaled to the page width: a whole page, half a page, the top of a month page. */
const FULL_CHART: ChartSize = { width: 1048, height: 590 };
const HALF_CHART: ChartSize = { width: 1048, height: 280 };
const MONTH_CHART: ChartSize = { width: 760, height: 222 };

/** How dense the table is. */
interface TableStyle {
  readonly width: number;
  readonly fontSize: number;
  readonly padX: number;
  readonly padY: number;
  /** Width of the drugs column against 3 for the notes. */
  readonly drugsShare: number;
  /** Month pages: no year in dates, day marks next to the date, fewer columns (skipped under taken, notes under events). */
  readonly compact: boolean;
}

const WIDE_TABLE: TableStyle = {
  width: LONG_SIDE - 2 * MARGIN,
  fontSize: 8.5,
  padX: 4,
  padY: 2.5,
  drugsShare: 3,
  compact: false,
};
/** Tried from the largest: a month page takes the first one that fits, down to the smallest readable size. */
const MONTH_TABLES: readonly TableStyle[] = [8.5, 8, 7.5, 7].map((fontSize) => ({
  width: SHORT_SIDE - 2 * MARGIN,
  fontSize,
  padX: 3,
  padY: fontSize > 7.5 ? 2 : 1.5,
  // Drugs repeat every day, notes do not: on a tight page fewer wrapped drug lines matter most.
  drugsShare: fontSize > 7.5 ? 4 : 6,
  compact: true,
}));
/** A month that does not fit even so continues on the next page, in a comfortable size. */
const MONTH_TABLE_LONG = MONTH_TABLES[1]!;

/** A note longer than this may split its row across pages; other rows stay whole. */
const LONG_NOTE = 1200;

const AD_WORDS: Record<AntidepressantChange, string> = {
  start: 'вперше',
  restart: 'знову',
  resume: 'відновлено',
  increase: 'доза вища',
  decrease: 'доза нижча',
  stop: 'останній прийом',
};
const ACUTE_WORDS: Readonly<Record<string, string>> = {
  Зн: 'знеболювальне',
  Т: 'триптан',
  CGRP: 'гепант',
};

const tint = (color: string) => mixHex('#ffffff', color, 0.13);
/** Darker than the hue itself, so small coloured text stays readable in print. */
const ink = (color: string) => mixHex(color, '#000000', 0.15);

export async function buildReport(view: View, o: ReportOptions): Promise<Blob> {
  const byMonth = o.layout === 'months' && o.table;
  const content = byMonth ? await monthPages(view, o) : overview(view, o);
  const title = printableText(o.title);
  const period = formatPeriod(view);
  return render(content, byMonth, title || period, (page, pages) => ({
    margin: [MARGIN, 10, MARGIN, 0],
    fontSize: 7.5,
    color: MUTED,
    columns: [
      { text: [title, period].filter(Boolean).join(' · ') },
      { width: 'auto', text: `Сторінка ${page} з ${pages} · Згенеровано з експорту MyTherapy` },
    ],
  }));
}

function render(
  content: Content[],
  portrait: boolean,
  title: string,
  footer: (page: number, pages: number) => Content,
): Promise<Blob> {
  const definition: TDocumentDefinitions = {
    pageSize: 'A4',
    pageOrientation: portrait ? 'portrait' : 'landscape',
    pageMargins: [MARGIN, portrait ? 24 : MARGIN, MARGIN, portrait ? 30 : 36],
    defaultStyle: { font: 'Roboto', fontSize: 8.5, color: FG },
    info: { title },
    content,
    footer,
  };
  return pdfMake.createPdf(definition).getBlob();
}

const formatPeriod = (view: View) =>
  `${formatDate(view.period.from)} — ${formatDate(view.period.to)}`;

// ---------- Layouts ----------

/** Charts first (one, or two months per page), then one table for the whole period. */
function overview(view: View, o: ReportOptions): Content[] {
  const split = o.layout === 'months' ? monthCharts : overviewCharts;
  const charts = o.chart ? split(view.period) : [];
  const fullPage = o.layout === 'overview' && charts.length === 1;
  const size = fullPage ? FULL_CHART : HALF_CHART;
  const content: Content[] = [header(view, o)];
  if (charts.length) content.push(chartLegend(view, o));
  for (const c of charts) {
    content.push({
      unbreakable: true,
      margin: [0, 0, 0, 6],
      stack: [
        ...caption(c),
        { image: chartImage(view, o.chartOptions, c, size), width: WIDE_TABLE.width },
      ],
    });
  }
  if (o.table) {
    // An odd number of half-page charts leaves room: the table starts there.
    const newPage = fullPage || (charts.length > 0 && charts.length % 2 === 0);
    content.push(
      { ...tableLegend(view), ...(newPage ? { pageBreak: 'before' as const } : {}) },
      table(view, view.rows, o, WIDE_TABLE),
    );
  }
  return content;
}

/** Every month from a new page: its chart and right under it its table, as large as fits the page. */
async function monthPages(view: View, o: ReportOptions): Promise<Content[]> {
  const content: Content[] = [];
  for (const [i, month] of monthCharts(view.period).entries()) {
    const rows = view.rows.filter((r) => r.date >= month.days.from && r.date <= month.days.to);
    const { width } = MONTH_TABLE_LONG;
    const image = o.chart ? chartImage(view, o.chartOptions, month, MONTH_CHART) : null;
    // pdfmake changes the nodes it lays out, so every attempt gets new ones.
    const page = (style: TableStyle, chart: Content | null): Content[] => [
      ...(i ? [] : [header(view, o), ...(chart ? [chartLegend(view, o)] : []), tableLegend(view)]),
      ...caption(month),
      ...(chart ? [chart] : []),
      table(view, rows, o, style),
    ];
    const blank = (): Content | null =>
      image && {
        canvas: [
          {
            type: 'rect',
            x: 0,
            y: 0,
            w: width,
            h: (width * MONTH_CHART.height) / MONTH_CHART.width,
          },
        ],
      };
    let style = MONTH_TABLE_LONG;
    for (const attempt of MONTH_TABLES) {
      if ((await pageCount(page(attempt, blank()))) === 1) {
        style = attempt;
        break;
      }
    }
    const nodes = page(style, image ? { image, width } : null);
    content.push(i ? { stack: nodes, pageBreak: 'before' } : { stack: nodes });
  }
  return content;
}

async function pageCount(content: Content[]): Promise<number> {
  let count = 0;
  await render(content, true, '', (_, pages) => {
    count = pages;
    return { text: '' };
  });
  return count;
}

function caption(chart: ReportChart): ContentText[] {
  if (!chart.caption) return [];
  return [{ text: chart.caption, bold: true, fontSize: 10, margin: [0, 0, 0, 2] }];
}

// ---------- Header ----------

function header(view: View, o: ReportOptions): Content {
  const title = printableText(o.title);
  const measured = view.rows.filter((r) => r.average !== null).length;
  const acute = acuteSummary(view.marks);
  const byMarker =
    acute.byMarker.length > 1
      ? ` (${acute.byMarker.map((m) => `${m.marker} — ${m.days}`).join(', ')})`
      : '';
  const facts = [
    `Симптом: ${printableText(view.symptom ?? '') || 'не вибрано'}, шкала 0–10`,
    `днів із замірами: ${measured} з ${view.rows.length}`,
    `замірів: ${view.measurements.length}`,
    ...(acute.days ? [`днів із засобами від нападу: ${acute.days}${byMarker}`] : []),
    `сформовано${NBSP}${formatDate(o.today)}`,
  ];
  return {
    margin: [0, 0, 0, 6],
    stack: [
      {
        columns: [
          { width: '*', text: title, fontSize: 16, bold: true },
          {
            width: 'auto',
            text: formatPeriod(view),
            fontSize: 11,
            bold: true,
            noWrap: true,
            margin: [0, 4, 0, 0],
          },
        ],
        columnGap: 16,
      },
      { text: facts.join(' · '), color: MUTED, margin: [0, 2, 0, 0] },
    ],
  };
}

// ---------- Chart ----------

/** Explains only what the chart really shows. */
function chartLegend(view: View, o: ReportOptions): Content {
  const marks = [...view.marks.values()];
  const swatch = (color: string): ContentText => ({
    text: NBSP.repeat(4),
    background: mixHex('#ffffff', color, 0.25),
  });
  const bar = (color: string): ContentText => ({ text: '|', color, bold: true });
  const items: [sample: ContentText, text: string][] = [
    [
      { text: '—', bold: true },
      o.table ? 'середнє за день (усі заміри — у таблиці)' : 'середнє за день',
    ],
  ];
  for (const k of o.keywords) {
    if (marks.some((m) => m.keywords[0]?.keyword.id === k.id))
      items.push([swatch(k.color), `«${printableText(k.label)}» у нотатках`]);
  }
  if (marks.some((m) => m.antidepressants.length))
    items.push([swatch(AD_COLOR), 'антидепресант: початок, зміна дози, закінчення']);
  if (marks.some((m) => m.injections.length))
    items.push([{ text: NBSP, background: INJECTION_COLOR }, 'укол']);
  if (marks.some((m) => m.acute.length))
    items.push([bar(ACUTE_COLOR), 'засоби від нападу (лінія з трикутником унизу)']);
  const text: ContentText[] = items.flatMap(([sample, label], i) => [
    { text: i ? '   ·   ' : '' },
    sample,
    { text: `${NBSP}${label}` },
  ]);
  if (o.chartOptions.keyDrugsOnly) {
    text.push({
      text: '   ·   події показано лише для антидепресантів, засобів від нападу й уколів',
    });
  } else if (o.chartOptions.eventKinds.size < EVENT_KINDS.length) {
    text.push({ text: '   ·   показано не всі типи подій' });
  }
  return { text, color: MUTED, fontSize: 8, margin: [0, 0, 0, 5] };
}

// ---------- Table ----------

type Cell = (ContentText | ContentStack) & { fillColor?: string };

interface Column {
  readonly title: string;
  /** Fixed width in points, or a share of the remaining space. */
  readonly width?: number;
  readonly share?: number;
  readonly center?: boolean;
  cell(row: DayRow, marks: DayMarks | undefined): Cell;
}

const LINE = 0.5;

function table(view: View, rows: readonly DayRow[], o: ReportOptions, style: TableStyle): Content {
  const { width, fontSize, padX, padY } = style;
  const columns = tableColumns(view, o, style);
  const fixed = columns.reduce((sum, c) => sum + (c.width ?? 0), 0);
  const shares = columns.reduce((sum, c) => sum + (c.share ?? 0), 0);
  const free = width - fixed - columns.length * 2 * padX - (columns.length + 1) * LINE;
  const longNotes =
    o.notes && rows.some((r) => r.notes.reduce((n, x) => n + x.text.length, 0) > LONG_NOTE);
  return {
    fontSize,
    table: {
      headerRows: 1,
      keepWithHeaderRows: 1,
      dontBreakRows: !longNotes,
      widths: columns.map((c) => c.width ?? (free * c.share!) / shares),
      body: [
        columns.map((c): TableCell => ({
          text: c.title,
          bold: true,
          fillColor: '#eef1f6',
          alignment: c.center ? 'center' : 'left',
        })),
        ...rows.map((row) => {
          const marks = view.marks.get(row.date);
          const color = rowColor(marks);
          return columns.map((c): TableCell => ({
            // The cell's own fill (heat) wins over the row tint.
            ...(color ? { fillColor: tint(color) } : {}),
            ...c.cell(row, marks),
            alignment: c.center ? 'center' : 'left',
          }));
        }),
      ],
    },
    layout: {
      hLineWidth: () => LINE,
      vLineWidth: () => LINE,
      hLineColor: (i: number) => (i <= 1 ? BORDER : GRID),
      vLineColor: () => GRID,
      paddingLeft: () => padX,
      paddingRight: () => padX,
      paddingTop: () => padY,
      paddingBottom: () => padY,
    },
  };
}

/** Same priority as on the page: keyword, then antidepressant event, then injection. */
function rowColor(marks: DayMarks | undefined): string | null {
  if (!marks) return null;
  if (marks.keywords.length) return marks.keywords[0]!.keyword.color;
  if (marks.antidepressants.length) return AD_COLOR;
  return marks.injections.length ? INJECTION_COLOR : null;
}

function tableColumns(view: View, o: ReportOptions, { compact, drugsShare }: TableStyle): Column[] {
  const events = (row: DayRow) => eventLines(row, view.classes);
  const notes = (row: DayRow) => noteLines(row, o.keywords);
  const columns: (Column | false)[] = [
    {
      title: 'Дата',
      width: compact ? 56 : 62,
      cell: (row, marks) => dateCell(row, marks, compact),
    },
    ...SLOT_IDS.map((s): Column => ({
      title: SLOT_LABELS[s],
      width: compact ? 27 : 34,
      center: true,
      cell: (row) =>
        heatCell(formatSlot(row, s), row.slots[s].length ? Math.max(...row.slots[s]) : null),
    })),
    o.average && {
      title: compact ? 'Сер.' : 'Середнє',
      width: compact ? 22 : 36,
      center: true,
      cell: (row) => heatCell(formatAverage(row), row.average),
    },
    {
      title: compact && o.skipped ? 'Ліки' : 'Ліки (прийнято)',
      share: drugsShare,
      cell: (row) => {
        const taken = takenCell(row, view.classes);
        const skipped = compact && o.skipped ? skippedText(row) : '';
        return skipped
          ? { stack: [taken, { text: `пропущено: ${skipped}`, color: MUTED }] }
          : taken;
      },
    },
    !compact &&
      o.skipped && {
        title: 'Пропущено',
        share: 1.5,
        cell: (row) => textCell(skippedText(row)),
      },
    ...(compact && o.events && o.notes
      ? [
          {
            title: 'Події й нотатки',
            share: 3,
            cell: (row: DayRow) => linesCell([...events(row), ...notes(row)]),
          },
        ]
      : [
          o.events && { title: 'Події', share: 2.1, cell: (row: DayRow) => linesCell(events(row)) },
          o.notes && { title: 'Нотатки', share: 3, cell: (row: DayRow) => linesCell(notes(row)) },
        ]),
  ];
  return columns.filter((c) => c !== false);
}

const skippedText = (row: DayRow) =>
  row.skipped.map((d) => printableText(formatSkipped(d))).join(', ');
const emptyCell = (): Cell => ({ text: EMPTY_CELL, color: MUTED });
const textCell = (text: string): Cell => (text ? { text, color: MUTED } : emptyCell());
const linesCell = (stack: ContentText[]): Cell => (stack.length ? { stack } : emptyCell());

function heatCell(text: string, value: number | null): Cell {
  return value === null ? emptyCell() : { text, bold: true, fillColor: heatHex(value) };
}

function dateCell(row: DayRow, marks: DayMarks | undefined, compact: boolean): Cell {
  const chip = (text: string, color: string): ContentText => ({
    text,
    color: ink(color),
    bold: true,
    fontSize: compact ? 6.5 : 7,
  });
  const date: ContentText[] = [
    { text: `${WEEKDAY_LABELS[row.weekday]} `, color: MUTED },
    { text: compact ? formatDate(row.date).slice(0, 5) : formatDate(row.date), bold: true },
  ];
  const chips = [
    ...(marks?.keywords ?? []).map((k) => chip(printableText(k.keyword.label), k.keyword.color)),
    ...(marks?.antidepressants ?? []).map((a) => chip(`АД: ${AD_WORDS[a.change]}`, AD_COLOR)),
    ...(marks?.injections.length ? [chip('укол', INJECTION_COLOR)] : []),
    ...(marks?.acute ?? []).map((a) =>
      chip(`${a.marker}${NBSP}${formatAmount(a.amount)}`.trim(), ACUTE_COLOR),
    ),
  ];
  return {
    ...(row.weekday >= 5 && !rowColor(marks) ? { fillColor: '#f4f4fa' } : {}),
    ...(compact
      ? { text: [...date, ...chips.flatMap((c) => [{ text: '  ' }, c])] }
      : { stack: [{ text: date }, ...chips] }),
  };
}

function takenCell(row: DayRow, classes: ReadonlyMap<string, DrugClassInfo>): Cell {
  if (!row.taken.length) return emptyCell();
  return {
    text: row.taken.flatMap((d, i): ContentText[] => {
      const badge = badgeOf(classes.get(d.group));
      const name = printableText(formatTaken(d));
      const runs: ContentText[] = badge
        ? [
            {
              text: `${NBSP}${badge.tag}${NBSP}`,
              background: badge.color,
              color: '#ffffff',
              bold: true,
              preserveLeadingSpaces: true,
            },
            { text: `${NBSP}${name}`, color: ink(badge.color), bold: true },
          ]
        : [{ text: name, bold: d.asNeeded }];
      return i < row.taken.length - 1 ? [...runs, { text: ', ' }] : runs;
    }),
  };
}

function badgeOf(info: DrugClassInfo | undefined): { tag: string; color: string } | null {
  if (info?.antidepressant) return { tag: 'АД', color: AD_COLOR };
  if (info?.acute) return { tag: info.marker, color: ACUTE_COLOR };
  if (info?.injection) return { tag: 'укол', color: INJECTION_COLOR };
  return null;
}

function eventLines(row: DayRow, classes: ReadonlyMap<string, DrugClassInfo>): ContentText[] {
  return row.events.map((e) => ({
    text: `${printableText(e.group)}: ${eventWords(e)}`,
    color: ink(classes.get(e.group)?.injection ? INJECTION_COLOR : EVENT_COLORS[e.kind]),
  }));
}

function noteLines(row: DayRow, keywords: readonly Keyword[]): ContentText[] {
  return row.notes.map((n) => ({
    text: [
      { text: `${n.time} `, color: MUTED },
      ...highlightKeywords(printableText(n.text), keywords, DRUG_DICTIONARY).map(
        (s): ContentText =>
          s.keyword
            ? { text: s.text, bold: true, background: mixHex('#ffffff', s.keyword.color, 0.3) }
            : { text: s.text },
      ),
    ],
  }));
}

/** The heat scale and the abbreviations that occur in the table. */
function tableLegend(view: View): ContentText {
  const tags = new Map<string, string>();
  for (const row of view.rows) {
    for (const d of row.taken) {
      const info = view.classes.get(d.group);
      if (info?.antidepressant) tags.set('АД', 'антидепресант');
      else if (info?.acute) tags.set(info.marker, ACUTE_WORDS[info.marker] ?? info.classLabel);
    }
  }
  const scale = Array.from({ length: 11 }, (_, v): ContentText => ({
    text: `${NBSP}${v}${NBSP}`,
    background: heatHex(v),
    color: FG,
  }));
  const words = [...tags].map(([tag, word]) => `${tag} — ${word}`);
  if (view.rows.some((r) => r.taken.some((d) => d.asNeeded)))
    words.push('«разово» — прийом без розкладу');
  return {
    text: [
      { text: `Оцінка:${NBSP}` },
      ...scale,
      { text: words.length ? `   ·   ${words.join('   ·   ')}` : '' },
    ],
    color: MUTED,
    fontSize: 8,
    margin: [0, 0, 0, 5],
  };
}
