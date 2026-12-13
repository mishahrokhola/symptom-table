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
