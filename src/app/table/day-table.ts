import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import {
  DayMarks,
  DayRow,
  DrugClassInfo,
  DrugEventKind,
  eventLabel,
  acuteSummary,
  formatAmount,
  formatAverage,
  formatDate,
  formatNumber,
  formatSkipped,
  formatTaken,
  highlightKeywords,
  Keyword,
  SLOT_IDS,
  SLOT_LABELS,
  SlotId,
  TextSegment,
  WEEKDAY_LABELS,
} from '../../core';
import { DRUG_DICTIONARY } from '../dictionary';
import { SettingsStore } from '../settings.store';
import { ACUTE_COLOR, AD_COLOR, EVENT_COLORS, heatColor, INJECTION_COLOR, SLOT_COLORS } from '../ui/colors';
import { ThemeStore } from '../ui/theme.store';
import { ViewStore } from '../view.store';

interface Cell {
  readonly text: string;
  readonly bg: string | null;
}

interface Chip {
  readonly text: string;
  readonly color: string;
  readonly title: string;
}

/** Drug class tag in the medication column: "АД" (antidepressant), "Зн" / "Т" (attack medication), "💉" (injection). */
interface Badge {
  readonly tag: string;
  readonly color: string;
}

interface Taken {
  readonly text: string;
  readonly asNeeded: boolean;
  readonly badge: Badge | null;
  readonly title: string | null;
}

interface DisplayRow {
  readonly date: string;
  readonly weekdayLabel: string;
  readonly dateLabel: string;
  readonly weekend: boolean;
  readonly empty: boolean;
  /** Row highlight: first matching keyword colour, else the antidepressant colour, else the injection colour. */
  readonly tint: string | null;
  readonly chips: readonly Chip[];
  readonly slots: readonly Cell[];
  readonly average: Cell;
  readonly taken: readonly Taken[];
  readonly skipped: readonly string[];
  readonly events: readonly { text: string; kind: DrugEventKind; color: string }[];
  readonly notes: readonly { time: string; segments: readonly TextSegment[] }[];
}

function slotCell(values: readonly number[], dark: boolean): Cell {
  if (!values.length) return { text: '—', bg: null };
  return { text: values.map(formatNumber).join(' / '), bg: heatColor(Math.max(...values), dark) };
}

/** Short marks for the date column: the full text ("(знову)", doses) is in the tooltip. */
const AD_SYMBOLS = { start: '▶', restart: '▶', resume: '↺', increase: '⇧', decrease: '⇩', stop: '■' } as const;

const AD_TITLES = {
  start: 'Антидепресант: перший прийом',
  restart: 'Антидепресант: знову після перерви понад місяць',
  resume: 'Антидепресант: відновлення',
  increase: 'Антидепресант: збільшення дози',
  decrease: 'Антидепресант: зменшення дози',
  stop: 'Антидепресант: останній прийом курсу',
} as const;

function badgeOf(cls: DrugClassInfo | undefined): Badge | null {
  if (cls?.antidepressant) return { tag: 'АД', color: AD_COLOR };
  if (cls?.acute) return { tag: cls.marker, color: ACUTE_COLOR };
  if (cls?.injection) return { tag: '💉', color: INJECTION_COLOR };
  return null;
}

function toDisplay(
  row: DayRow,
  marks: DayMarks | undefined,
  classes: ReadonlyMap<string, DrugClassInfo>,
  keywords: readonly Keyword[],
  dark: boolean,
): DisplayRow {
  const hasValues = SLOT_IDS.some((s) => row.slots[s].length);
  const chips: Chip[] = [
    ...(marks?.keywords ?? []).map((h) => ({ text: h.keyword.label, color: h.keyword.color, title: `У нотатках: «${h.keyword.label}»` })),
    ...(marks?.antidepressants ?? []).map((a) => ({
      text: `АД ${AD_SYMBOLS[a.change]} ${a.group}`,
      color: AD_COLOR,
      title: `${AD_TITLES[a.change]}: ${a.label}`,
    })),
    ...(marks?.injections ?? []).map((i) => ({
      text: `💉 ${i.group}`,
      color: INJECTION_COLOR,
      title: i.first ? 'Укол: перший' : 'Укол',
    })),
    ...(marks?.acute ?? []).map((a) => ({
      text: `${a.marker} ${formatAmount(a.amount)}`.trim(),
      color: ACUTE_COLOR,
      title: `Від нападу: ${a.groups.join(', ')}`,
    })),
  ];
  return {
    date: row.date,
    weekdayLabel: WEEKDAY_LABELS[row.weekday]!,
    dateLabel: formatDate(row.date),
    weekend: row.weekday >= 5,
    empty: !hasValues && !row.taken.length && !row.events.length && !row.notes.length,
    tint: marks?.keywords[0]?.keyword.color ?? (marks?.antidepressants.length ? AD_COLOR : marks?.injections.length ? INJECTION_COLOR : null),
    chips,
    slots: SLOT_IDS.map((s) => slotCell(row.slots[s], dark)),
    average: { text: formatAverage(row), bg: row.average === null ? null : heatColor(row.average, dark) },
    taken: row.taken.map((t) => {
      const cls = classes.get(t.group);
      return {
        text: formatTaken(t),
        asNeeded: t.asNeeded,
        badge: badgeOf(cls),
        title: cls ? cls.classLabel : null,
      };
    }),
    skipped: row.skipped.map(formatSkipped),
    events: row.events.map((e) => ({ text: eventLabel(e), kind: e.kind, color: EVENT_COLORS[e.kind] })),
    notes: row.notes.map((n) => ({
      time: n.time,
      segments: keywords.length && marks?.keywords.length ? highlightKeywords(n.text, keywords, DRUG_DICTIONARY) : [{ text: n.text, keyword: null }],
    })),
  };
}

@Component({
  selector: 'app-day-table',
  templateUrl: './day-table.html',
  styleUrl: './day-table.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DayTable {
  protected readonly store = inject(ViewStore);
  private readonly settings = inject(SettingsStore);
  private readonly theme = inject(ThemeStore);
  protected readonly slots: readonly { id: SlotId; label: string; color: string }[] = SLOT_IDS.map((id) => ({
    id,
    label: SLOT_LABELS[id],
    color: SLOT_COLORS[id],
  }));

  protected readonly rows = computed(() => {
    const v = this.store.view();
    if (!v) return [];
    const keywords = this.settings.keywords();
    const dark = this.theme.dark();
    return v.rows.map((r) => toDisplay(r, v.marks.get(r.date), v.classes, keywords, dark));
  });
  protected readonly measuredDays = computed(() => new Set(this.store.view()?.measurements.map((m) => m.date)).size);
  /** " · днів із засобами від нападу — 9 (Зн — 8, Т — 3)", or "" when there were none. */
  protected readonly acuteText = computed(() => {
    const v = this.store.view();
    if (!v) return '';
    const s = acuteSummary(v.marks);
    if (!s.days) return '';
    const parts = s.byMarker.length > 1 ? ` (${s.byMarker.map((m) => `${m.marker} — ${m.days}`).join(', ')})` : '';
    return `, днів із засобами від нападу — ${s.days}${parts}`;
  });
}
