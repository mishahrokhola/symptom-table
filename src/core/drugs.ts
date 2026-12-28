import { addDays, addMonths, daysBetween } from './datetime';
import { byActual, collapseWhitespace, TherapyRecord } from './records';

export interface NormalizedDrugName {
  readonly group: string;
  /** Digits only ("30", "20000"), or null when the name carries no dose. */
  readonly dose: string | null;
  readonly doseUnit: string | null;
}

/** Manual grouping, keyed by the whitespace-collapsed raw name. Wins over auto-normalisation. */
export interface DrugOverride {
  readonly group: string;
  readonly dose: string | null;
}
export type DrugOverrides = Readonly<Record<string, DrugOverride>>;

const DATE_SUFFIX_RE = /\s+(?:до\s+)?[0-9]{1,2}\.[0-9]{1,2}$/iu;
const DOSE_RE = /^(.*?\S)\s+([0-9][0-9\s]*?)\s*(мг|mg|мкг|mcg|мо|iu)?$/iu;

/** Auto-normalisation of a raw drug name. */
export function normalizeDrugName(raw: string): NormalizedDrugName {
  const name = collapseWhitespace(raw).replace(DATE_SUFFIX_RE, '');
  const m = DOSE_RE.exec(name);
  if (!m) return { group: name, dose: null, doseUnit: null };
  return { group: m[1]!, dose: m[2]!.replace(/[^0-9]/g, ''), doseUnit: m[3] ?? null };
}

/**
 * first: start of the first course; resumed: a new course within `resumeDays` of the previous one;
 * restarted: a new course after a longer break; dose_change; last: end of a finished course.
 */
export type DrugEventKind = 'first' | 'injection' | 'restarted' | 'resumed' | 'dose_change' | 'last';
export const EVENT_KINDS: readonly DrugEventKind[] = ['first', 'injection', 'restarted', 'resumed', 'dose_change', 'last'];

export interface DrugEvent {
  readonly date: string;
  readonly group: string;
  readonly kind: DrugEventKind;
  readonly fromDose: string | null;
  readonly toDose: string | null;
  readonly unit: string | null;
  /**
   * resumed / restarted: last intake day of the previous course; last: first day of the finished course;
   * injection: day of the previous injection.
   */
  readonly since: string | null;
}

export interface DrugGroupInfo {
  readonly group: string;
  /** Every row of the group lacks scheduled_date: taken "as needed", no course events. */
  readonly asNeeded: boolean;
  /** Long-acting preventive injection (monthly / quarterly): every injection is its own event, no courses. */
  readonly injection: boolean;
  /** Dose unit taken from any name variant that has one. */
  readonly unit: string | null;
}

export interface DrugNameInfo extends NormalizedDrugName {
  readonly raw: string;
  readonly overridden: boolean;
}

export interface DrugAnalysisOptions {
  readonly gapDays: number;
  readonly ongoingDays: number;
  /** A new course starting at most this many days after the previous one is "resumed", later ones "restarted". */
  readonly resumeDays: number;
  readonly overrides?: DrugOverrides;
  /**
   * Whether a group is a long-acting injection (by group name and its raw name variants).
   * Course rules (GAP_DAYS) do not fit monthly / quarterly injections.
   */
  readonly isInjection?: (group: string, rawNames: readonly string[]) => boolean;
}

export interface DrugAnalysis {
  /** Raw (collapsed) names in order of first appearance. */
  readonly names: ReadonlyMap<string, DrugNameInfo>;
  /** Groups in order of first appearance. */
  readonly groups: ReadonlyMap<string, DrugGroupInfo>;
  /** Over the whole history, sorted by date, kind, group. */
  readonly events: readonly DrugEvent[];
  groupOf(rawName: string): string;
}

function codePointCompare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareEvents(a: DrugEvent, b: DrugEvent): number {
  return (
    codePointCompare(a.date, b.date) ||
    EVENT_KINDS.indexOf(a.kind) - EVENT_KINDS.indexOf(b.kind) ||
    codePointCompare(a.group, b.group)
  );
}

/**
 * Groups drug names and derives course events from confirmed intakes over the full history.
 * `archiveEnd` is the last calendar day of the whole file.
 */
export function analyzeDrugs(
  records: readonly TherapyRecord[],
  archiveEnd: string,
  options: DrugAnalysisOptions,
): DrugAnalysis {
  const overrides = options.overrides ?? {};
  const drugRows = records.filter((r) => r.type === 'drug');
  const names = new Map<string, DrugNameInfo>();
  const groupUnit = new Map<string, string | null>();
  const groupAllUnscheduled = new Map<string, boolean>();

  for (const r of drugRows) {
    let info = names.get(r.name);
    if (!info) {
      const ov = overrides[r.name];
      info = ov
        ? { raw: r.name, group: collapseWhitespace(ov.group) || r.name, dose: ov.dose || null, doseUnit: null, overridden: true }
        : { raw: r.name, ...normalizeDrugName(r.name), overridden: false };
      if (ov && ov.dose) {
        // Keep the unit the auto-normalisation found, if the user did not change the dose.
        const auto = normalizeDrugName(r.name);
        if (auto.dose === ov.dose) info = { ...info, doseUnit: auto.doseUnit };
      }
      names.set(r.name, info);
    }
    const g = info.group;
    if (!groupUnit.has(g)) groupUnit.set(g, null);
    if (groupUnit.get(g) === null && info.doseUnit) groupUnit.set(g, info.doseUnit);
    if (!groupAllUnscheduled.has(g)) groupAllUnscheduled.set(g, true);
    if (r.scheduled) groupAllUnscheduled.set(g, false);
  }

  const rawByGroup = new Map<string, string[]>();
  for (const n of names.values()) {
    const list = rawByGroup.get(n.group);
    if (list) list.push(n.raw);
    else rawByGroup.set(n.group, [n.raw]);
  }
  const groups = new Map<string, DrugGroupInfo>();
  for (const [g, unit] of groupUnit) {
    const injection = options.isInjection?.(g, rawByGroup.get(g) ?? []) ?? false;
    groups.set(g, { group: g, asNeeded: groupAllUnscheduled.get(g)!, injection, unit });
  }

  const intakesByGroup = new Map<string, TherapyRecord[]>();
  for (const r of drugRows) {
    if (r.status !== 'confirmed') continue;
    const g = names.get(r.name)!.group;
    let list = intakesByGroup.get(g);
    if (!list) intakesByGroup.set(g, (list = []));
    list.push(r);
  }

  const events: DrugEvent[] = [];
  const ev = (
    date: string,
    group: string,
    kind: DrugEventKind,
    fromDose: string | null = null,
    toDose: string | null = null,
    unit: string | null = null,
    since: string | null = null,
  ) => events.push({ date, group, kind, fromDose, toDose, unit, since });

  for (const [g, info] of groups) {
    const intakes = intakesByGroup.get(g);
    if (!intakes || intakes.length === 0) continue;
    intakes.sort(byActual);

    if (info.injection) {
      // Every injection day is an event; the first one is "first". Scheduled or not.
      const days = [...new Set(intakes.map((r) => r.actual.date))].sort();
      days.forEach((d, i) => {
        if (i === 0) ev(d, g, 'first');
        else ev(d, g, 'injection', null, null, null, days[i - 1]!);
      });
      continue;
    }
    if (info.asNeeded) continue;

    const days = [...new Set(intakes.map((r) => r.actual.date))].sort();
    const courses: [string, string][] = [[days[0]!, days[0]!]];
    for (const d of days.slice(1)) {
      const cur = courses[courses.length - 1]!;
      if (daysBetween(cur[1], d) <= options.gapDays) cur[1] = d;
      else courses.push([d, d]);
    }
    courses.forEach(([a, b], i) => {
      if (i === 0) ev(a, g, 'first');
      else {
        const prevEnd = courses[i - 1]![1];
        ev(a, g, daysBetween(prevEnd, a) > options.resumeDays ? 'restarted' : 'resumed', null, null, null, prevEnd);
      }
      if (daysBetween(b, archiveEnd) > options.ongoingDays) ev(b, g, 'last', null, null, null, a);
    });

    let prev: string | null = null;
    for (const r of intakes) {
      const dose = names.get(r.name)!.dose;
      if (dose === null) continue;
      if (prev !== null && dose !== prev) ev(r.actual.date, g, 'dose_change', prev, dose, info.unit);
      prev = dose;
    }
  }
  events.sort(compareEvents);

  return {
    names,
    groups,
    events,
    groupOf: (raw: string) => names.get(collapseWhitespace(raw))?.group ?? normalizeDrugName(raw).group,
  };
}

/** Symbol only, for compact labels (chart lines). */
export const EVENT_SYMBOLS: Record<DrugEventKind, string> = {
  first: '▶',
  injection: '💉',
  restarted: '▶',
  resumed: '↺',
  dose_change: '⇄',
  last: '■',
};

const EVENT_MARKS: Record<DrugEventKind, string> = {
  first: '▶ вперше',
  injection: '💉 укол',
  restarted: '▶ знову',
  resumed: '↺ відновлено',
  dose_change: '⇄',
  last: '■ останній прийом',
};

/** Text after the mark: "30 → 60 мг", "(востаннє 14.02.2025)", "(курс 2 місяці)", "(через 31 день)"; null when none. */
function eventDetail(e: DrugEvent): string | null {
  switch (e.kind) {
    case 'dose_change': {
      const unit = e.unit ? ` ${e.unit}` : '';
      return `${formatDose(e.fromDose)} → ${formatDose(e.toDose)}${unit}`;
    }
    case 'restarted':
      if (!e.since) return null;
      return `(востаннє ${shortDate(e.since)})`;
    case 'last':
      if (!e.since) return null;
      return `(курс ${formatDuration(e.since, e.date)})`;
    case 'injection':
      if (!e.since) return null;
      return `(через ${DURATION.format({ days: daysBetween(e.since, e.date) })})`;
    default:
      return null;
  }
}

/** Human label for an event, e.g. "Препарат А: ⇄ 30 → 60 мг". */
export function eventLabel(e: DrugEvent, withGroup = true): string {
  const detail = eventDetail(e);
  const body = detail === null ? EVENT_MARKS[e.kind] : `${EVENT_MARKS[e.kind]} ${detail}`;
  if (!withGroup) return body;
  return `${e.group}: ${body}`;
}

const EVENT_WORDS: Record<DrugEventKind, string> = {
  first: 'вперше',
  injection: 'укол',
  restarted: 'знову',
  resumed: 'відновлено',
  dose_change: 'доза',
  last: 'останній прийом',
};

/** The event in words only, for print, where nobody knows the symbols: "вперше", "доза з 30 до 60 мг". */
export function eventWords(e: DrugEvent): string {
  if (e.kind === 'dose_change') {
    return `${EVENT_WORDS.dose_change} з ${formatDose(e.fromDose)} до ${formatDose(e.toDose)}${e.unit ? ` ${e.unit}` : ''}`;
  }
  const detail = eventDetail(e);
  return detail === null ? EVENT_WORDS[e.kind] : `${EVENT_WORDS[e.kind]} ${detail}`;
}

/** "2025-02-14" -> "14.02.2025". */
function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

/** "12 днів", "2 місяці і 5 днів": Intl handles Ukrainian plural forms and skips zero units. */
const DURATION = new Intl.DurationFormat('uk', { style: 'long' });

/**
 * Length of a span of calendar days, both ends included, in calendar months:
 * "12 днів", "2 місяці і 5 днів", "1 рік і 3 місяці" (days are dropped once it is a year or more).
 */
export function formatDuration(fromIso: string, toIso: string): string {
  const endExclusive = addDays(toIso, 1);
  let months =
    (Number(endExclusive.slice(0, 4)) - Number(fromIso.slice(0, 4))) * 12 +
    (Number(endExclusive.slice(5, 7)) - Number(fromIso.slice(5, 7)));
  if (addMonths(fromIso, months) > endExclusive) months--;
  const days = daysBetween(addMonths(fromIso, months), endExclusive);
  const years = Math.floor(months / 12);
  if (years > 0) return DURATION.format({ years, months: months % 12 });
  return DURATION.format({ months, days });
}

/** "20000" -> "20 000" for readability. */
export function formatDose(dose: string | null): string {
  if (!dose) return '?';
  return dose.length > 4 ? dose.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : dose;
}
