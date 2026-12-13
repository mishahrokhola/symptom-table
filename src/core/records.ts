import { parseCsv } from './csv';
import { LocalDateTime, parseLocalDateTime } from './datetime';

export type RecordStatus = 'confirmed' | 'rejected' | 'auto skipped' | string;
export type RecordType = 'drug' | 'symptom' | 'well being' | 'measurement' | 'activity' | string;

export interface TherapyRecord {
  /** Row position in the file (0-based, header excluded); stable tie-breaker. */
  readonly index: number;
  readonly actual: LocalDateTime;
  readonly scheduled: LocalDateTime | null;
  readonly type: RecordType;
  /** Name with whitespace runs collapsed and trimmed. */
  readonly name: string;
  readonly value: number | null;
  readonly unit: string;
  readonly status: RecordStatus;
  readonly note: string;
}

export const SKIPPED_STATUSES: readonly string[] = ['rejected', 'auto skipped'];

export const REQUIRED_COLUMNS = ['actual_date', 'type', 'name'] as const;

export class FormatError extends Error {}

export function collapseWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function parseValue(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

/** CSV text -> typed records. Rows without a parsable actual_date are ignored. */
export function parseRecords(text: string): TherapyRecord[] {
  const rows = parseCsv(text);
  if (rows.length === 0) throw new FormatError('Файл порожній.');
  const header = rows[0]!.map((h) => h.trim());
  const idx = new Map(header.map((h, i) => [h, i] as const));
  const missing = REQUIRED_COLUMNS.filter((c) => !idx.has(c));
  if (missing.length) {
    throw new FormatError(
      `Це не схоже на експорт MyTherapy: немає колонок ${missing.join(', ')}.`,
    );
  }
  const col = (row: string[], name: string): string => {
    const i = idx.get(name);
    return i === undefined ? '' : (row[i] ?? '');
  };

  const records: TherapyRecord[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]!;
    if (row.every((c) => c.trim() === '')) continue;
    const actual = parseLocalDateTime(col(row, 'actual_date'));
    if (!actual) continue;
    records.push({
      index: r - 1,
      actual,
      scheduled: parseLocalDateTime(col(row, 'scheduled_date')),
      type: col(row, 'type').trim(),
      name: collapseWhitespace(col(row, 'name')),
      value: parseValue(col(row, 'value')),
      unit: col(row, 'unit').trim(),
      status: col(row, 'status').trim(),
      note: col(row, 'note').trim(),
    });
  }
  if (records.length === 0) throw new FormatError('У файлі немає записів із датою.');
  return records;
}

/** Chronological comparator: actual date-time, then file order. */
export function byActual(a: TherapyRecord, b: TherapyRecord): number {
  if (a.actual.key < b.actual.key) return -1;
  if (a.actual.key > b.actual.key) return 1;
  return a.index - b.index;
}

export interface ArchiveSummary {
  readonly rowCount: number;
  readonly typeCounts: Record<string, number>;
  /** First and last calendar day in the whole file (by actual_date). */
  readonly start: string;
  readonly end: string;
}

export function summarize(records: readonly TherapyRecord[]): ArchiveSummary {
  let start = records[0]!.actual.date;
  let end = start;
  const typeCounts: Record<string, number> = {};
  for (const r of records) {
    if (r.actual.date < start) start = r.actual.date;
    if (r.actual.date > end) end = r.actual.date;
    typeCounts[r.type] = (typeCounts[r.type] ?? 0) + 1;
  }
  return { rowCount: records.length, typeCounts, start, end };
}
