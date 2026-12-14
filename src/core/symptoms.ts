import { formatClock } from './datetime';
import { TherapyRecord } from './records';

export type SlotId = 'day' | 'afternoon' | 'evening';
export const SLOT_IDS: readonly SlotId[] = ['day', 'afternoon', 'evening'];

export interface SlotBounds {
  /** Minutes since midnight: [0, dayEnd) -> day. */
  readonly dayEnd: number;
  /** [dayEnd, afternoonEnd) -> afternoon, [afternoonEnd, 24:00) -> evening. */
  readonly afternoonEnd: number;
}

export const DEFAULT_SLOT_BOUNDS: SlotBounds = { dayEnd: 15 * 60, afternoonEnd: 19 * 60 };

/** Labels used in the table header, chart legend and PDF. */
export const SLOT_LABELS: Record<SlotId, string> = { day: '≈12:00', afternoon: '17:00', evening: '21:00' };

export const DEFAULT_SYMPTOM = 'Головний біль';

export function slotOf(minutes: number, bounds: SlotBounds): SlotId {
  if (minutes < bounds.dayEnd) return 'day';
  if (minutes < bounds.afternoonEnd) return 'afternoon';
  return 'evening';
}

export interface Measurement {
  /** Calendar day taken from actual_date. */
  readonly date: string;
  /** Measurement time: scheduled_date, or actual_date when unscheduled. */
  readonly minutes: number;
  readonly time: string;
  readonly actualTime: string;
  readonly value: number;
  readonly slot: SlotId;
  readonly note: string;
}

/** Distinct symptom names in order of first appearance. */
export function listSymptoms(records: readonly TherapyRecord[]): string[] {
  const seen = new Set<string>();
  for (const r of records) if (r.type === 'symptom') seen.add(r.name);
  return [...seen];
}

/** A symptom scored above 0 on at least this many days is "regular"; rarer ones are likely one-offs or typos. */
export const REGULAR_SYMPTOM_MIN_DAYS = 10;

/**
 * Within a period, a symptom whose scores above 0 make up less than `SPARSE_MIN_SHARE` of its values,
 * or number fewer than `SPARSE_MIN_SCORES` although it was recorded on at least
 * `REGULAR_SYMPTOM_MIN_DAYS` days there, counts as not recorded there (likely accidental).
 * The count rule needs those days so that a short period (a day, a week) is not "sparse" by nature.
 */
export const SPARSE_MIN_SCORES = 5;
export const SPARSE_MIN_SHARE = 0.05;

/** One confirmed symptom row scored above 0 or with a note, for the "rare symptoms" list. */
export interface SymptomRecord {
  readonly date: string;
  readonly time: string;
  readonly name: string;
  readonly value: number | null;
  readonly note: string;
}

export interface SymptomOverview {
  /** Symptoms scored above 0 on at least `minDays` days, in order of first appearance. Offered in the selector. */
  readonly regular: readonly string[];
  /** Symptoms scored above 0 on fewer days: on how many days, and how many such rows (or rows with a note). */
  readonly rare: readonly { readonly name: string; readonly days: number; readonly records: number }[];
  /** Rows of the rare symptoms scored above 0 or with a note, chronologically. */
  readonly rareRecords: readonly SymptomRecord[];
  /** Symptoms that have values but never above 0 (e.g. part of every check-in, left at 0): on how many days. */
  readonly zeroOnly: readonly { readonly name: string; readonly days: number }[];
  /** Sorted days with a value above 0, per symptom. */
  readonly scoredDays: ReadonlyMap<string, readonly string[]>;
  /** Per symptom, per day (sorted): how many values, and how many of them above 0. */
  readonly dayCounts: ReadonlyMap<string, readonly DayCount[]>;
}

export interface DayCount {
  readonly date: string;
  readonly values: number;
  readonly scored: number;
}

/** Values of a symptom in [from, to]: all of them, those above 0, and on how many days it has values. */
export function periodScores(
  overview: SymptomOverview,
  symptom: string,
  from: string,
  to: string,
): { values: number; scored: number; days: number } {
  let values = 0;
  let scored = 0;
  let days = 0;
  for (const d of overview.dayCounts.get(symptom) ?? []) {
    if (d.date < from || d.date > to) continue;
    values += d.values;
    scored += d.scored;
    days++;
  }
  return { values, scored, days };
}

/** Whether a symptom has too few scores above 0 in [from, to] to count as recorded there. */
export function isSparseIn(overview: SymptomOverview, symptom: string, from: string, to: string): boolean {
  const { values, scored, days } = periodScores(overview, symptom, from, to);
  if (scored === 0) return true;
  return scored < values * SPARSE_MIN_SHARE || (scored < SPARSE_MIN_SCORES && days >= REGULAR_SYMPTOM_MIN_DAYS);
}

/** Whether a symptom is scored above 0 on any day of [from, to]. */
export function hasScoresIn(overview: SymptomOverview, symptom: string, from: string, to: string): boolean {
  return (overview.scoredDays.get(symptom) ?? []).some((d) => d >= from && d <= to);
}

/** Last day a symptom was scored above 0, on or before `to` (null when none). */
export function lastScoredDay(overview: SymptomOverview, symptom: string, to = '9999-12-31'): string | null {
  const days = overview.scoredDays.get(symptom) ?? [];
  for (let i = days.length - 1; i >= 0; i--) if (days[i]! <= to) return days[i]!;
  return null;
}

/** First day a symptom was scored above 0, after `from` (null when none). */
export function firstScoredDayAfter(overview: SymptomOverview, symptom: string, from: string): string | null {
  return (overview.scoredDays.get(symptom) ?? []).find((d) => d > from) ?? null;
}

/**
 * Splits symptoms by how often they were scored above 0 (confirmed rows). MyTherapy keeps 0 for a
 * symptom of a check-in nobody touched, so zeros are real values in the table but do not make a
 * symptom worth choosing: one that is never above 0 is left out of the selector altogether.
 * When nothing reaches `minDays` (a short file), every symptom scored above 0 counts as regular.
 */
export function symptomOverview(records: readonly TherapyRecord[], minDays = REGULAR_SYMPTOM_MIN_DAYS): SymptomOverview {
  const stats = new Map<string, { valueDays: Set<string>; scored: Set<string>; counts: Map<string, { values: number; scored: number }> }>();
  for (const r of records) {
    if (r.type !== 'symptom' || r.status !== 'confirmed' || r.value === null) continue;
    let s = stats.get(r.name);
    if (!s) stats.set(r.name, (s = { valueDays: new Set(), scored: new Set(), counts: new Map() }));
    s.valueDays.add(r.actual.date);
    let c = s.counts.get(r.actual.date);
    if (!c) s.counts.set(r.actual.date, (c = { values: 0, scored: 0 }));
    c.values++;
    if (r.value > 0) {
      s.scored.add(r.actual.date);
      c.scored++;
    }
  }
  const names = listSymptoms(records).filter((n) => stats.has(n));
  const scoredDays = new Map(names.map((n) => [n, [...stats.get(n)!.scored].sort()]));
  const dayCounts = new Map(
    names.map((n) => [
      n,
      [...stats.get(n)!.counts]
        .map(([date, c]) => ({ date, ...c }))
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
    ]),
  );
  const scored = names.filter((n) => stats.get(n)!.scored.size > 0);
  const zeroOnly = names.filter((n) => stats.get(n)!.scored.size === 0).map((name) => ({ name, days: stats.get(name)!.valueDays.size }));
  const isRegular = (n: string) => stats.get(n)!.scored.size >= minDays;
  if (!scored.some(isRegular)) return { regular: scored, rare: [], rareRecords: [], zeroOnly, scoredDays, dayCounts };

  const regular = scored.filter(isRegular);
  const rareNames = new Set(scored.filter((n) => !isRegular(n)));
  const rareRecords = records
    .filter((r) => r.type === 'symptom' && r.status === 'confirmed' && rareNames.has(r.name) && ((r.value ?? 0) > 0 || r.note))
    .map((r) => ({ date: r.actual.date, time: r.actual.time, name: r.name, value: r.value, note: r.note }))
    .sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : a.date + a.time > b.date + b.time ? 1 : 0));
  const rare = [...rareNames].map((name) => ({
    name,
    days: stats.get(name)!.scored.size,
    records: rareRecords.filter((r) => r.name === name).length,
  }));
  return { regular, rare, rareRecords, zeroOnly, scoredDays, dayCounts };
}

export function defaultSymptom(symptoms: readonly string[]): string | null {
  return symptoms.includes(DEFAULT_SYMPTOM) ? DEFAULT_SYMPTOM : (symptoms[0] ?? null);
}

/** Every confirmed value of one symptom, chronologically. Nothing is averaged. */
export function symptomMeasurements(
  records: readonly TherapyRecord[],
  symptom: string,
  bounds: SlotBounds,
): Measurement[] {
  const items: { m: Measurement; key: string; index: number }[] = [];
  for (const r of records) {
    if (r.type !== 'symptom' || r.name !== symptom || r.status !== 'confirmed' || r.value === null) continue;
    const t = r.scheduled ?? r.actual;
    items.push({
      m: {
        date: r.actual.date,
        minutes: t.minutes,
        time: formatClock(t.minutes),
        actualTime: r.actual.time,
        value: r.value,
        slot: slotOf(t.minutes, bounds),
        note: r.note,
      },
      key: r.actual.key,
      index: r.index,
    });
  }
  items.sort(
    (a, b) =>
      (a.m.date < b.m.date ? -1 : a.m.date > b.m.date ? 1 : 0) ||
      a.m.minutes - b.m.minutes ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) ||
      a.index - b.index,
  );
  return items.map((i) => i.m);
}
