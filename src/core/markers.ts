import { DayRow } from './dayTable';
import { DrugClassInfo, DrugDictionary } from './dictionary';
import { DrugAnalysis } from './drugs';
import { findStem, keywordStem, normalizeText } from './textMatch';

/** A user keyword looked up in notes ("мігрень"). Configured in the UI, never hard-coded beyond defaults. */
export interface Keyword {
  readonly id: string;
  /** As typed by the user. */
  readonly label: string;
  readonly color: string;
}

export interface KeywordHit {
  readonly keyword: Keyword;
  readonly count: number;
}

export type AntidepressantChange = 'start' | 'restart' | 'resume' | 'increase';

export interface AntidepressantMark {
  readonly group: string;
  readonly change: AntidepressantChange;
  /** "▶ Флуоксетин", "⇧ Флуоксетин 20 → 40 мг" */
  readonly label: string;
}

/** Attack medication taken on a day, summed per dictionary marker ("Зн", "Т"). */
export interface AcuteMark {
  readonly marker: string;
  /** Sum of units taken (0.5 = half a tablet). */
  readonly amount: number;
  /** Drug groups in order of intake. */
  readonly groups: readonly string[];
}

export interface DayMarks {
  readonly keywords: readonly KeywordHit[];
  readonly antidepressants: readonly AntidepressantMark[];
  readonly acute: readonly AcuteMark[];
}

export interface TextSegment {
  readonly text: string;
  readonly keyword: Keyword | null;
}

/** Keyword occurrences in a text; skips words that are a more specific drug name ("Мігренет" for "мігрень"). */
function keywordRanges(text: string, keywords: readonly Keyword[], dict: DrugDictionary | null) {
  const norm = normalizeText(text);
  const ranges: { start: number; end: number; keyword: Keyword }[] = [];
  for (const k of keywords) {
    const stem = keywordStem(k.label);
    if (stem.length < 3) continue;
    for (const h of findStem(norm, stem, stem.length >= 7)) {
      const word = norm.slice(h.start, h.wordEnd);
      const moreSpecificDrug = dict?.drugStems.some((s) => s.length > stem.length && word.startsWith(s));
      if (moreSpecificDrug) continue;
      if (ranges.some((r) => r.start < h.wordEnd && h.start < r.end)) continue;
      ranges.push({ start: h.start, end: h.wordEnd, keyword: k });
    }
  }
  return ranges.sort((a, b) => a.start - b.start);
}

/** Splits a note into plain and keyword-highlighted parts (whole words are highlighted). */
export function highlightKeywords(text: string, keywords: readonly Keyword[], dict: DrugDictionary | null): TextSegment[] {
  const out: TextSegment[] = [];
  let pos = 0;
  for (const r of keywordRanges(text, keywords, dict)) {
    if (r.start > pos) out.push({ text: text.slice(pos, r.start), keyword: null });
    out.push({ text: text.slice(r.start, r.end), keyword: r.keyword });
    pos = r.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), keyword: null });
  return out;
}

/** Dictionary class of every drug group (by group name, else by any raw name variant). */
export function classifyGroups(drugs: DrugAnalysis, dict: DrugDictionary | null): Map<string, DrugClassInfo> {
  const out = new Map<string, DrugClassInfo>();
  if (!dict) return out;
  for (const g of drugs.groups.keys()) {
    const info = dict.classify(g);
    if (info) out.set(g, info);
  }
  for (const n of drugs.names.values()) {
    if (out.has(n.group)) continue;
    const info = dict.classify(n.raw);
    if (info) out.set(n.group, info);
  }
  return out;
}

function doseNumber(d: string | null): number | null {
  return d === null || d === '' ? null : Number(d);
}

/**
 * Per-day markers: keywords found in notes, antidepressant starts / resumptions / dose increases
 * (events come from the full-history drug analysis), and attack medication taken that day.
 */
export function buildDayMarks(
  rows: readonly DayRow[],
  classes: ReadonlyMap<string, DrugClassInfo>,
  keywords: readonly Keyword[],
  dict: DrugDictionary | null,
): Map<string, DayMarks> {
  const out = new Map<string, DayMarks>();
  for (const row of rows) {
    const counts = new Map<string, { keyword: Keyword; count: number }>();
    for (const n of row.notes) {
      for (const r of keywordRanges(n.text, keywords, dict)) {
        const c = counts.get(r.keyword.id) ?? { keyword: r.keyword, count: 0 };
        c.count++;
        counts.set(r.keyword.id, c);
      }
    }
    const ad: AntidepressantMark[] = [];
    for (const e of row.events) {
      if (!classes.get(e.group)?.antidepressant) continue;
      if (e.kind === 'first') ad.push({ group: e.group, change: 'start', label: `▶ ${e.group}` });
      else if (e.kind === 'restarted') ad.push({ group: e.group, change: 'restart', label: `▶ ${e.group} (знову)` });
      else if (e.kind === 'resumed') ad.push({ group: e.group, change: 'resume', label: `↺ ${e.group}` });
      else if (e.kind === 'dose_change') {
        const from = doseNumber(e.fromDose);
        const to = doseNumber(e.toDose);
        if (from !== null && to !== null && to > from) {
          ad.push({ group: e.group, change: 'increase', label: `⇧ ${e.group} ${e.fromDose} → ${e.toDose}${e.unit ? ' ' + e.unit : ''}` });
        }
      }
    }
    const acute = new Map<string, { marker: string; amount: number; groups: string[] }>();
    for (const t of row.taken) {
      const info = classes.get(t.group);
      if (!info?.acute) continue;
      let m = acute.get(info.marker);
      if (!m) acute.set(info.marker, (m = { marker: info.marker, amount: 0, groups: [] }));
      m.amount += t.amount;
      m.groups.push(t.group);
    }
    if (counts.size || ad.length || acute.size) {
      // Keep the user's keyword order (it is also the colour priority).
      const hits = keywords.filter((k) => counts.has(k.id)).map((k) => counts.get(k.id)!);
      out.set(row.date, { keywords: hits, antidepressants: ad, acute: [...acute.values()] });
    }
  }
  return out;
}

export interface AcuteSummary {
  /** Days with any attack medication. */
  readonly days: number;
  /** Days per marker, in order of first appearance. */
  readonly byMarker: readonly { readonly marker: string; readonly days: number }[];
}

/** How many days of the marked period had attack medication (a plain count, no interpretation). */
export function acuteSummary(marks: ReadonlyMap<string, DayMarks>): AcuteSummary {
  let days = 0;
  const byMarker = new Map<string, number>();
  for (const m of marks.values()) {
    if (!m.acute.length) continue;
    days++;
    for (const a of m.acute) byMarker.set(a.marker, (byMarker.get(a.marker) ?? 0) + 1);
  }
  return { days, byMarker: [...byMarker].map(([marker, n]) => ({ marker, days: n })) };
}
