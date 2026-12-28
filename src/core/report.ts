import { Period } from './analysis';
import { addDays, addMonths, daysBetween } from './datetime';
import { fileNamePart, formatDate, stripEmoji } from './format';

/** Pure helpers for the PDF report (no pdfmake, no DOM). */

export interface ReportChart {
  /** The x axis: a whole month, so every chart has the same scale; for a single chart, the period itself. */
  readonly axis: Period;
  /** Days with data to draw: the part of `axis` inside the report period. */
  readonly days: Period;
  /** "Березень 2026", "Травень 2026 (до 15.05)", "09.09.2026 — 08.10.2026 (вересень)"; null for an overview. */
  readonly caption: string | null;
}

const MONTH = new Intl.DateTimeFormat('uk', { month: 'long', timeZone: 'UTC' });
const monthName = (day: string) => MONTH.format(new Date(`${day}T00:00:00Z`));
const monthStart = (day: string) => `${day.slice(0, 7)}-01`;
const monthEnd = (day: string) => addDays(addMonths(monthStart(day), 1), -1);
const shortDate = (day: string) => formatDate(day).slice(0, 5);

/** A piece across two months is named after the one that has more days than this. */
const MAIN_MONTH_DAYS = 20;

/**
 * Calendar months, the first and the last may be partial. Only a hand-picked period of exactly N months
 * from the middle of a month (09.09 — 08.12) is cut into N full pieces instead.
 */
function months(period: Period): Period[] {
  const out: Period[] = [];
  if (!period.from.endsWith('-01')) {
    for (let i = 0, to = period.to; to >= period.from; to = addMonths(period.to, -++i)) {
      out.unshift({ from: addDays(addMonths(period.to, -(i + 1)), 1), to });
    }
    if (out[0]!.from === period.from) return out;
    out.length = 0;
  }
  for (let from = monthStart(period.from); from <= period.to; from = addMonths(from, 1)) {
    out.push({ from, to: monthEnd(from) });
  }
  return out;
}

function chartCaption({ from, to }: Period): string {
  if (monthStart(from) !== monthStart(to)) {
    const main = [
      { day: from, days: daysBetween(from, monthEnd(from)) + 1 },
      { day: to, days: daysBetween(monthStart(to), to) + 1 },
    ].find((m) => m.days > MAIN_MONTH_DAYS);
    const range = `${formatDate(from)} — ${formatDate(to)}`;
    return main ? `${range} (${monthName(main.day)})` : range;
  }
  const name = monthName(from);
  const parts = [
    ...(from > monthStart(from) ? [`з ${shortDate(from)}`] : []),
    ...(to < monthEnd(to) ? [`до ${shortDate(to)}`] : []),
  ];
  const title = `${name.charAt(0).toUpperCase()}${name.slice(1)} ${from.slice(0, 4)}`;
  return parts.length ? `${title} (${parts.join(' ')})` : title;
}

/** One chart per month of the period. */
export function monthCharts(period: Period): ReportChart[] {
  const axes = months(period);
  if (axes.length === 1) return [{ axis: period, days: period, caption: chartCaption(period) }];
  return axes.map((axis) => {
    const days = {
      from: axis.from < period.from ? period.from : axis.from,
      to: axis.to > period.to ? period.to : axis.to,
    };
    return { axis, days, caption: chartCaption(days) };
  });
}

/** Longer periods do not fit one readable chart. */
const SINGLE_CHART_MAX_DAYS = 93;

/** One chart for up to about three months, otherwise one per month. */
export function overviewCharts(period: Period): ReportChart[] {
  if (daysBetween(period.from, period.to) + 1 > SINGLE_CHART_MAX_DAYS) return monthCharts(period);
  return [{ axis: period, days: period, caption: null }];
}

/** Symbols missing from the PDF font (Roboto), spelled so the meaning stays. */
const SPELLED: Readonly<Record<string, string>> = {
  '→': '->',
  '←': '<-',
  '↔': '<->',
  '↑': ' вгору ',
  '↓': ' вниз ',
  '✓': '+',
  '✔': '+',
  '✗': '-',
  '✘': '-',
};

/** User text for the PDF: arrows spelled out, emoji dropped. A text of nothing but emoji says so instead of vanishing. */
export function printableText(text: string): string {
  const spelled = text.replace(/[→←↔↑↓✓✔✗✘]/gu, (c) => SPELLED[c]!);
  return stripEmoji(spelled) || (text.trim() ? '[емодзі]' : '');
}

/** "Symptoms_Головний_біль_2026-03-01_2026-05-15.pdf" */
export function reportFileName(symptom: string | null, period: Period): string {
  return (
    ['Symptoms', fileNamePart(symptom ?? ''), period.from, period.to].filter(Boolean).join('_') +
    '.pdf'
  );
}
