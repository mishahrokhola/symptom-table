import { findStem, normalizeText, StemHit } from './textMatch';

/** Shape of src/data/drug-dictionary.uk.json (a generic reference list, no personal data). */
export interface DrugDictionaryData {
  readonly version: number;
  readonly classes: Readonly<Record<string, { readonly label: string; readonly marker: string }>>;
  readonly drugs: readonly {
    readonly id: string;
    readonly inn_uk: string | null;
    readonly class: string;
    readonly relevance: string;
    readonly names: readonly string[];
    readonly stems: readonly string[];
  }[];
  readonly generic_terms: readonly { readonly stem: string; readonly class: string; readonly label: string }[];
}

export const ANTIDEPRESSANT_CLASSES: ReadonlySet<string> = new Set(['tca', 'snri', 'ssri', 'other_ad']);
/** Long-acting preventive injections (anti-CGRP antibodies, botulinum toxin): monthly or quarterly. */
export const INJECTION_CLASSES: ReadonlySet<string> = new Set(['cgrp_mab', 'botulinum']);

export interface DrugClassInfo {
  /** Dictionary drug id, or "generic:<class>". */
  readonly id: string;
  readonly classId: string;
  readonly classLabel: string;
  readonly marker: string;
  readonly relevance: string | null;
  readonly antidepressant: boolean;
  /** Taken for an attack / pain (painkillers, triptans, acute gepants): dictionary relevance "acute". */
  readonly acute: boolean;
  /** Preventive injection (INJECTION_CLASSES). */
  readonly injection: boolean;
}

export interface Mention extends StemHit {
  readonly info: DrugClassInfo;
}

export interface DrugDictionary {
  /** Classify a drug name (e.g. a MyTherapy drug group). */
  classify(name: string): DrugClassInfo | null;
  /** All drug mentions in free text; specific drugs win over generic terms on the same words. */
  mentions(text: string): Mention[];
  /** Normalised stems of every specific drug (for excluding drug brand names from keyword hits). */
  readonly drugStems: readonly string[];
}

export function createDictionary(data: DrugDictionaryData): DrugDictionary {
  const cls = (id: string) => data.classes[id] ?? { label: id, marker: '' };
  // A generic term ("знеболювальне") is acute when every dictionary drug of its class is.
  const acuteClasses = new Set(data.drugs.filter((d) => d.relevance === 'acute').map((d) => d.class));
  for (const d of data.drugs) if (d.relevance !== 'acute') acuteClasses.delete(d.class);
  const drugs = data.drugs.map((d) => ({
    info: {
      id: d.id,
      classId: d.class,
      classLabel: cls(d.class).label,
      marker: cls(d.class).marker,
      relevance: d.relevance,
      antidepressant: ANTIDEPRESSANT_CLASSES.has(d.class),
      acute: d.relevance === 'acute',
      injection: INJECTION_CLASSES.has(d.class),
    } satisfies DrugClassInfo,
    stems: d.stems.map((s) => normalizeText(s)),
  }));
  const generics = data.generic_terms.map((g) => ({
    info: {
      id: `generic:${g.class}`,
      classId: g.class,
      classLabel: cls(g.class).label,
      marker: cls(g.class).marker,
      relevance: null,
      antidepressant: ANTIDEPRESSANT_CLASSES.has(g.class),
      acute: acuteClasses.has(g.class),
      injection: INJECTION_CLASSES.has(g.class),
    } satisfies DrugClassInfo,
    stems: [normalizeText(g.stem)],
  }));

  const mentions = (text: string): Mention[] => {
    const norm = normalizeText(text);
    const found: Mention[] = [];
    for (const d of drugs) {
      for (const stem of d.stems) for (const h of findStem(norm, stem)) found.push({ ...h, info: d.info });
    }
    for (const g of generics) {
      for (const stem of g.stems) {
        for (const h of findStem(norm, stem, false)) {
          if (!found.some((m) => m.start < h.wordEnd && h.start < m.wordEnd)) found.push({ ...h, info: g.info });
        }
      }
    }
    // One mention per drug per word.
    const seen = new Set<string>();
    return found
      .sort((a, b) => a.start - b.start || b.end - a.end)
      .filter((m) => {
        const k = `${m.info.id}@${m.start}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
  };

  return {
    classify: (name: string) => mentions(name)[0]?.info ?? null,
    mentions,
    drugStems: drugs.flatMap((d) => d.stems),
  };
}
