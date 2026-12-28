import { View } from './analysis';
import { dayNumber } from './datetime';
import { DrugEvent, DrugEventKind, EVENT_SYMBOLS } from './drugs';
import { formatAmount } from './format';
import { Keyword } from './markers';

/**
 * Library-agnostic chart model. The x axis is the day number (days since 1970-01-01, see dayNumber),
 * so dates never go through Date parsing or time zones.
 */
export type ChartPoint = readonly [x: number, y: number | null];

export interface ChartEventLine {
  readonly date: string;
  readonly x: number;
  /** Style of the line when several events share a day: the most important kind wins. */
  readonly kind: DrugEventKind;
  /** "▶ Препарат А, ⇄ Магній", "💉 Емгаліті" */
  readonly label: string;
  /** A preventive injection is among the events: drawn bolder in its own colour. */
  readonly injection: boolean;
  readonly events: readonly DrugEvent[];
}

/** Highlighted day column: a keyword in the notes, else an antidepressant start / restart / resume / increase. */
export interface ChartDayBand {
  readonly date: string;
  readonly x: number;
  readonly keyword: Keyword | null;
  readonly antidepressant: boolean;
}

/** Attack medication taken on a day: "Зн ×2", "Т". */
export interface ChartAcuteMark {
  readonly date: string;
  readonly x: number;
  readonly text: string;
}

export interface ChartData {
  readonly xMin: number;
  readonly xMax: number;
  /** The chart's only line: the mean of all the day's values. One point per day; a day without values is a gap (null). */
  readonly average: readonly ChartPoint[];
  readonly events: readonly ChartEventLine[];
  readonly bands: readonly ChartDayBand[];
  readonly acute: readonly ChartAcuteMark[];
}

export const EVENT_PRIORITY: readonly DrugEventKind[] = ['first', 'injection', 'restarted', 'dose_change', 'resumed', 'last'];

export interface ChartOptions {
  /** Drug event kinds drawn as lines. */
  readonly eventKinds: ReadonlySet<DrugEventKind>;
  /** Draw events only for antidepressants, attack medication and preventive injections (by the drug dictionary). */
  readonly keyDrugsOnly: boolean;
}

export function buildChartData(view: View, options: ChartOptions): ChartData {
  const isKey = (group: string) => {
    const info = view.classes.get(group);
    return !!info && (info.antidepressant || info.acute || info.injection);
  };
  const isInjection = (group: string) => view.classes.get(group)?.injection === true;
  const symbol = (e: DrugEvent) => (isInjection(e.group) ? '💉' : EVENT_SYMBOLS[e.kind]);
  const average: ChartPoint[] = [];
  const events: ChartEventLine[] = [];
  const bands: ChartDayBand[] = [];
  const acute: ChartAcuteMark[] = [];

  for (const row of view.rows) {
    const x = dayNumber(row.date);
    average.push([x, row.average]);

    const shown = row.events.filter((e) => options.eventKinds.has(e.kind) && (!options.keyDrugsOnly || isKey(e.group)));
    if (shown.length) {
      const kind = EVENT_PRIORITY.find((k) => shown.some((e) => e.kind === k))!;
      const label = shown.map((e) => `${symbol(e)} ${e.group}`).join(', ');
      events.push({ date: row.date, x, kind, label, injection: shown.some((e) => isInjection(e.group)), events: shown });
    }

    const marks = view.marks.get(row.date);
    if (!marks) continue;
    const keyword = marks.keywords[0]?.keyword ?? null;
    if (keyword || marks.antidepressants.length) {
      bands.push({ date: row.date, x, keyword, antidepressant: marks.antidepressants.length > 0 });
    }
    if (marks.acute.length) {
      acute.push({ date: row.date, x, text: marks.acute.map((a) => `${a.marker} ${formatAmount(a.amount)}`.trim()).join(' ') });
    }
  }

  return {
    xMin: dayNumber(view.period.from),
    xMax: dayNumber(view.period.to),
    average,
    events,
    bands,
    acute,
  };
}
