import { DayRow, SkippedDrug, TakenDrug } from './dayTable';
import { eventLabel } from './drugs';
import { SlotId } from './symptoms';

export const EMPTY_CELL = '—';
export const WEEKDAY_LABELS: readonly string[] = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

/** "2026-08-03" -> "03.08.2026" */
export function formatDate(iso: string): string {
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
}

/** "Пн 03.08.2026" */
export function formatDayLabel(row: Pick<DayRow, 'date' | 'weekday'>): string {
  return `${WEEKDAY_LABELS[row.weekday]} ${formatDate(row.date)}`;
}

export function formatNumber(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10).replace('.', ',');
}

/** Values of one slot: "6", "6 / 7", or "—". */
export function formatSlot(row: DayRow, slot: SlotId): string {
  const v = row.slots[slot];
  return v.length ? v.map(formatNumber).join(' / ') : EMPTY_CELL;
}

export function formatAverage(row: DayRow): string {
  return row.average === null ? EMPTY_CELL : formatNumber(Math.round(row.average * 10) / 10);
}

/** Units count: 1 -> "", 2 -> "×2", 0.5 -> "½", 1.5 -> "×1½". */
export function formatAmount(amount: number): string {
  if (amount === 1) return '';
  if (amount === 0.5) return '½';
  const whole = Math.floor(amount);
  const frac = amount - whole;
  if (Math.abs(frac - 0.5) < 1e-9) return `×${whole}½`;
  if (Math.abs(frac - 0.25) < 1e-9) return `×${whole}¼`;
  if (Math.abs(frac - 0.75) < 1e-9) return `×${whole}¾`;
  return `×${formatNumber(amount)}`;
}

function withAmount(group: string, amount: number): string {
  const a = formatAmount(amount);
  return a ? `${group} ${a}` : group;
}

/** "Магній ×2", "Пилок ½", "Знеболювальне ×2 (разово 12:06)" */
export function formatTaken(d: TakenDrug): string {
  const base = withAmount(d.group, d.amount);
  return d.asNeeded ? `${base} (разово ${d.times.join(', ')})` : base;
}

export function formatSkipped(d: SkippedDrug): string {
  return withAmount(d.group, d.amount);
}

export function formatEvents(row: DayRow): string[] {
  return row.events.map((e) => eventLabel(e));
}

export function formatNotes(row: DayRow): string[] {
  return row.notes.map((n) => `${n.time} ${n.text}`);
}

/** Strip emoji and other pictographs (the PDF font cannot draw them). */
export function stripEmoji(s: string): string {
  return s
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Safe file name part: letters, digits, "_" and "-" only. */
export function fileNamePart(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}_-]+/gu, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

const PLURAL = new Intl.PluralRules('uk');

/** Ukrainian noun form for a count, chosen by Intl.PluralRules: 1 запис, 2 записи, 5 записів, 21 запис. */
export function pluralForm(n: number, forms: { readonly one: string; readonly few: string; readonly many: string }): string {
  const rule = PLURAL.select(n);
  if (rule === 'one') return forms.one;
  if (rule === 'few') return forms.few;
  return forms.many;
}

export const RECORD_FORMS = { one: 'запис', few: 'записи', many: 'записів' } as const;
