import { DayRow } from './dayTable';
import { DrugClassInfo, DrugDictionary } from './dictionary';
import { DrugAnalysis, eventLabel } from './drugs';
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

export type AntidepressantChange = 'start' | 'restart' | 'resume' | 'increase' | 'decrease' | 'stop';

export interface AntidepressantMark {
  readonly group: string;
  readonly change: AntidepressantChange;
  /** "▶ Флуоксетин", "⇧ Флуоксетин 20 → 40 мг", "■ Флуоксетин — останній прийом (курс 2 місяці)" */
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

/** A preventive injection given on a day (anti-CGRP antibody, botulinum toxin). */
export interface InjectionMark {
  readonly group: string;
  /** The first injection of this drug in the whole history. */
  readonly first: boolean;
}

export interface DayMarks {
  readonly keywords: readonly KeywordHit[];
  readonly antidepressants: readonly AntidepressantMark[];
  readonly acute: readonly AcuteMark[];
  readonly injections: readonly InjectionMark[];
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

/** Dictionary class of one drug group: by group name, else by the first raw name variant that matches. */
export function classifyGroup(dict: DrugDictionary, group: string, rawNames: readonly string[]): DrugClassInfo | null {
  const byGroup = dict.classify(group);
  if (byGroup) return byGroup;
  for (const raw of rawNames) {
    const info = dict.classify(raw);
    if (info) return info;
  }
  return null;
}

/** Dictionary class of every drug group. */
export function classifyGroups(drugs: DrugAnalysis, dict: DrugDictionary | null): Map<string, DrugClassInfo> {
  const out = new Map<string, DrugClassInfo>();
  if (!dict) return out;
  const raws = new Map<string, string[]>();
  for (const n of drugs.names.values()) {
    const list = raws.get(n.group);
    if (list) list.push(n.raw);
    else raws.set(n.group, [n.raw]);
  }
  for (const g of drugs.groups.keys()) {
    const info = classifyGroup(dict, g, raws.get(g) ?? []);
    if (info) out.set(g, info);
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
        if (from !== null && to !== null && to !== from) {
          const up = to > from;
          const dose = `${e.fromDose} → ${e.toDose}${e.unit ? ' ' + e.unit : ''}`;
          ad.push({ group: e.group, change: up ? 'increase' : 'decrease', label: `${up ? '⇧' : '⇩'} ${e.group} ${dose}` });
        }
      } else if (e.kind === 'last') {
        // "■ Флуоксетин — останній прийом (курс 2 місяці)"
        ad.push({ group: e.group, change: 'stop', label: `■ ${e.group} — ${eventLabel(e, false).replace(/^■\s*/u, '')}` });
      }
    }
    const injections: InjectionMark[] = [];
    for (const e of row.events) {
      if ((e.kind === 'first' || e.kind === 'injection') && classes.get(e.group)?.injection) {
        injections.push({ group: e.group, first: e.kind === 'first' });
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
    if (counts.size || ad.length || acute.size || injections.length) {
      // Keep the user's keyword order (it is also the colour priority).
      const hits = keywords.filter((k) => counts.has(k.id)).map((k) => counts.get(k.id)!);
      out.set(row.date, { keywords: hits, antidepressants: ad, acute: [...acute.values()], injections });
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
