/**
 * Local date-time helpers. MyTherapy writes "YYYY-MM-DD HH:MM:SS" without a time zone.
 * Never feed these strings to `new Date(...)`: browsers disagree on how to interpret them.
 * Calendar days are kept as "YYYY-MM-DD" strings; arithmetic goes through UTC day numbers.
 */

export interface LocalDateTime {
  /** "YYYY-MM-DD", the calendar day exactly as written in the file. */
  readonly date: string;
  /** "HH:MM" */
  readonly time: string;
  /** Minutes since local midnight (seconds dropped). */
  readonly minutes: number;
  /** The original string, trimmed; sorts chronologically. */
  readonly key: string;
}

const DT_RE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/;
const MS_PER_DAY = 86_400_000;

export function parseLocalDateTime(input: string | undefined | null): LocalDateTime | null {
  const s = (input ?? '').trim();
  const m = DT_RE.exec(s);
  if (!m) return null;
  const hh = Number(m[4]);
  const mm = Number(m[5]);
  return {
    date: `${m[1]}-${m[2]}-${m[3]}`,
    time: `${m[4]}:${m[5]}`,
    minutes: hh * 60 + mm,
    key: s,
  };
}

/** Days since 1970-01-01 for a "YYYY-MM-DD" string. */
export function dayNumber(isoDate: string): number {
  const y = Number(isoDate.slice(0, 4));
  const m = Number(isoDate.slice(5, 7));
  const d = Number(isoDate.slice(8, 10));
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function fromDayNumber(n: number): string {
  const dt = new Date(n * MS_PER_DAY);
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const d = dt.getUTCDate();
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function addDays(isoDate: string, days: number): string {
  return fromDayNumber(dayNumber(isoDate) + days);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return dayNumber(toIso) - dayNumber(fromIso);
}

/** 0 = Monday … 6 = Sunday (same as Python's date.weekday()). */
export function weekday(isoDate: string): number {
  // 1970-01-01 was a Thursday (3).
  return (((dayNumber(isoDate) + 3) % 7) + 7) % 7;
}

/** Same day `months` later/earlier; clamps to the month's last day (31.03 - 1 month = 28/29.02). */
export function addMonths(isoDate: string, months: number): string {
  const y = Number(isoDate.slice(0, 4));
  const m = Number(isoDate.slice(5, 7)) - 1 + months;
  const d = Number(isoDate.slice(8, 10));
  const ty = y + Math.floor(m / 12);
  const tm = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${String(ty).padStart(4, '0')}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** Every calendar day from `fromIso` to `toIso`, inclusive. */
export function eachDay(fromIso: string, toIso: string): string[] {
  const out: string[] = [];
  const end = dayNumber(toIso);
  for (let n = dayNumber(fromIso); n <= end; n++) out.push(fromDayNumber(n));
  return out;
}

/** "HH:MM" -> minutes; null when malformed. */
export function parseClock(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || h * 60 + min > 24 * 60) return null;
  return h * 60 + min;
}

export function formatClock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
