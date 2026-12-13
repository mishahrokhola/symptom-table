import { eachDay, weekday } from './datetime';
import { DrugAnalysis, DrugEvent } from './drugs';
import { byActual, SKIPPED_STATUSES, TherapyRecord } from './records';
import { Measurement, SlotId } from './symptoms';

export interface TakenDrug {
  readonly group: string;
  /** Sum of `value` (units: 0.5 = half a tablet). */
  amount: number;
  readonly asNeeded: boolean;
  /** Actual intake times, "HH:MM". */
  readonly times: string[];
}

export interface SkippedDrug {
  readonly group: string;
  amount: number;
}

export interface DayNote {
  readonly time: string;
  readonly text: string;
}

export interface DayRow {
  readonly date: string;
  /** 0 = Monday. */
  readonly weekday: number;
  readonly slots: Record<SlotId, number[]>;
  /** Mean of all values of the day (optional column, off by default). */
  readonly average: number | null;
  /** Ordered by first intake time. */
  readonly taken: TakenDrug[];
  readonly skipped: SkippedDrug[];
  readonly events: DrugEvent[];
  readonly notes: DayNote[];
}

interface DayAcc {
  slots: Record<SlotId, number[]>;
  all: number[];
  taken: TakenDrug[];
  skipped: SkippedDrug[];
  notes: DayNote[];
}

const emptyAcc = (): DayAcc => ({ slots: { day: [], afternoon: [], evening: [] }, all: [], taken: [], skipped: [], notes: [] });

/**
 * One row per calendar day in [from, to] (inclusive), including empty days.
 * `measurements` and `drugs` may cover the whole archive; only the period is emitted.
 */
export function buildDayTable(
  records: readonly TherapyRecord[],
  measurements: readonly Measurement[],
  drugs: DrugAnalysis,
  from: string,
  to: string,
): DayRow[] {
  const acc = new Map<string, DayAcc>();
  const inRange = (d: string) => d >= from && d <= to;
  const day = (d: string) => {
    let a = acc.get(d);
    if (!a) acc.set(d, (a = emptyAcc()));
    return a;
  };

  for (const m of measurements) {
    if (!inRange(m.date)) continue;
    const a = day(m.date);
    a.slots[m.slot].push(m.value);
    a.all.push(m.value);
  }

  const drugRows = records.filter((r) => r.type === 'drug' && inRange(r.actual.date)).sort(byActual);
  for (const r of drugRows) {
    const group = drugs.names.get(r.name)?.group ?? r.name;
    const amount = r.value ?? 1;
    if (r.status === 'confirmed') {
      const list = day(r.actual.date).taken;
      let item = list.find((x) => x.group === group);
      if (!item) {
        item = { group, amount: 0, asNeeded: drugs.groups.get(group)?.asNeeded ?? false, times: [] };
        list.push(item);
      }
      item.amount += amount;
      item.times.push(r.actual.time);
    } else if (SKIPPED_STATUSES.includes(r.status)) {
      const list = day(r.actual.date).skipped;
      let item = list.find((x) => x.group === group);
      if (!item) list.push((item = { group, amount: 0 }));
      item.amount += amount;
    }
  }

  // One check writes the same note on every row: deduplicate by (actual timestamp, text).
  const seen = new Set<string>();
  for (const r of [...records].filter((x) => x.note && inRange(x.actual.date)).sort(byActual)) {
    const k = `${r.actual.key}\u0000${r.note}`;
    if (seen.has(k)) continue;
    seen.add(k);
    day(r.actual.date).notes.push({ time: r.actual.time, text: r.note });
  }

  const eventsByDay = new Map<string, DrugEvent[]>();
  for (const e of drugs.events) {
    if (!inRange(e.date)) continue;
    let list = eventsByDay.get(e.date);
    if (!list) eventsByDay.set(e.date, (list = []));
    list.push(e);
  }

  return eachDay(from, to).map((date) => {
    const a = acc.get(date) ?? emptyAcc();
    let average: number | null = null;
    if (a.all.length) {
      let s = 0;
      for (const v of a.all) s += v;
      average = s / a.all.length;
    }
    return {
      date,
      weekday: weekday(date),
      slots: a.slots,
      average,
      taken: a.taken,
      skipped: a.skipped,
      events: eventsByDay.get(date) ?? [],
      notes: a.notes,
    };
  });
}
