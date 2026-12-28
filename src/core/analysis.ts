import { addDays, addMonths } from './datetime';
import { DrugClassInfo, DrugDictionary } from './dictionary';
import { analyzeDrugs, DrugAnalysis, DrugOverrides } from './drugs';
import { buildDayTable, DayRow } from './dayTable';
import { buildDayMarks, classifyGroup, classifyGroups, DayMarks, Keyword } from './markers';
import { ArchiveSummary, parseRecords, summarize, TherapyRecord } from './records';
import {
  DEFAULT_SLOT_BOUNDS,
  defaultSymptom,
  listSymptoms,
  Measurement,
  SlotBounds,
  symptomMeasurements,
  SymptomOverview,
  symptomOverview,
} from './symptoms';

export interface ProcessingSettings {
  readonly gapDays: number;
  readonly ongoingDays: number;
  readonly resumeDays: number;
  readonly slots: SlotBounds;
  readonly drugOverrides: DrugOverrides;
  /** Words highlighted in notes; order = colour priority. */
  readonly keywords: readonly Keyword[];
}

export const DEFAULT_SETTINGS: ProcessingSettings = {
  gapDays: 7,
  ongoingDays: 3,
  resumeDays: 30,
  slots: DEFAULT_SLOT_BOUNDS,
  drugOverrides: {},
  keywords: [{ id: 'migraine', label: 'мігрень', color: '#d93025' }],
};

/** Parsed archive: everything that does not depend on the chosen symptom or period. */
export interface Archive {
  readonly records: readonly TherapyRecord[];
  readonly summary: ArchiveSummary;
  /** Every symptom name in the file. */
  readonly symptoms: readonly string[];
  /** Regular vs rare symptoms; the selector offers only the regular ones. */
  readonly symptomOverview: SymptomOverview;
  readonly defaultSymptom: string | null;
}

export function loadArchive(csvText: string): Archive {
  const records = parseRecords(csvText);
  const symptoms = listSymptoms(records);
  const overview = symptomOverview(records);
  // Only regular symptoms can be selected, so the default comes from them too.
  return { records, summary: summarize(records), symptoms, symptomOverview: overview, defaultSymptom: defaultSymptom(overview.regular) };
}

export interface Period {
  readonly from: string;
  readonly to: string;
}

/** Default period: the last `days` days of data, clipped to the archive start. */
export function lastDays(archive: Archive, days: number | 'all'): Period {
  const { start, end } = archive.summary;
  if (days === 'all') return { from: start, to: end };
  const from = addDays(end, -(days - 1));
  return { from: from < start ? start : from, to: end };
}

/**
 * Whole calendar months: the month of the last record, up to that record, and the full months before it.
 * "3 months" of data ending 13.12 is 01.10 — 13.12. Clipped to the archive start.
 */
export function lastMonths(archive: Archive, months: number): Period {
  const { start, end } = archive.summary;
  const from = addMonths(`${end.slice(0, 7)}-01`, 1 - months);
  return { from: from < start ? start : from, to: end };
}

export interface View {
  readonly symptom: string | null;
  readonly period: Period;
  readonly drugs: DrugAnalysis;
  /** All measurements of the symptom inside the period, chronological (for the chart). */
  readonly measurements: readonly Measurement[];
  readonly rows: readonly DayRow[];
  /** Dictionary class per drug group (empty without a dictionary). */
  readonly classes: ReadonlyMap<string, DrugClassInfo>;
  /** Keyword / antidepressant markers by date (only days that have any). */
  readonly marks: ReadonlyMap<string, DayMarks>;
}

/** Drug analysis always runs over the full history; only the output is clipped to the period. */
export function buildView(
  archive: Archive,
  symptom: string | null,
  period: Period,
  settings: ProcessingSettings = DEFAULT_SETTINGS,
  dictionary: DrugDictionary | null = null,
): View {
  const drugs = analyzeDrugs(archive.records, archive.summary.end, {
    gapDays: settings.gapDays,
    ongoingDays: settings.ongoingDays,
    resumeDays: settings.resumeDays,
    overrides: settings.drugOverrides,
    isInjection: dictionary ? (g, raws) => classifyGroup(dictionary, g, raws)?.injection === true : undefined,
  });
  const all = symptom ? symptomMeasurements(archive.records, symptom, settings.slots) : [];
  const measurements = all.filter((m) => m.date >= period.from && m.date <= period.to);
  const rows = buildDayTable(archive.records, measurements, drugs, period.from, period.to);
  const classes = classifyGroups(drugs, dictionary);
  const marks = buildDayMarks(rows, classes, settings.keywords, dictionary);
  return { symptom, period, drugs, measurements, rows, classes, marks };
}
