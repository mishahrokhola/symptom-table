/**
 * Word-start stem matching for free text (notes, drug names), per the drug dictionary rules:
 * - normalise: lowercase; apostrophes ’'ʼ` -> '; і ї -> и; є -> е; ґ -> г; hyphen -> space;
 * - a stem matches at the start of a word (no letter/digit before it), any ending after it;
 * - stems shorter than 5: whole word, or word + up to 2 letters;
 * - single-word stems of length >= 7 tolerate one typo (Levenshtein <= 1) against a word prefix
 *   of length len±1 with the same first letter.
 * Normalisation is 1:1 per UTF-16 unit, so match offsets point into the original text.
 */

const CHAR_MAP: Record<string, string> = {
  '’': "'",
  'ʼ': "'",
  '`': "'",
  і: 'и',
  ї: 'и',
  є: 'е',
  ґ: 'г',
  '-': ' ',
  '‐': ' ',
  '‑': ' ',
  '–': ' ',
};

export function normalizeText(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    let lower = ch.toLowerCase();
    if (lower.length !== 1) lower = ch; // keep 1:1 length
    out += CHAR_MAP[lower] ?? lower;
  }
  return out;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;
const isWordChar = (c: string | undefined) => c !== undefined && WORD_CHAR.test(c);

/** Levenshtein distance, early exit when it exceeds `max`. */
export function levenshtein(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

export interface StemHit {
  /** Offsets in the (original and normalised) text. */
  readonly start: number;
  readonly end: number;
  /** End of the whole word containing the hit. */
  readonly wordEnd: number;
}

/** Finds a normalised stem in normalised text. */
export function findStem(normText: string, stem: string, fuzzy = true): StemHit[] {
  const hits: StemHit[] = [];
  if (!stem) return hits;
  const n = normText.length;
  const singleWord = !stem.includes(' ');
  for (let i = 0; i < n; i++) {
    if (isWordChar(normText[i - 1]) || !isWordChar(normText[i])) continue;
    let wordEnd = i;
    while (wordEnd < n && isWordChar(normText[wordEnd])) wordEnd++;
    if (normText.startsWith(stem, i)) {
      const end = i + stem.length;
      let tail = 0;
      while (end + tail < n && isWordChar(normText[end + tail])) tail++;
      if (stem.length >= 5 || tail <= 2) hits.push({ start: i, end, wordEnd: Math.max(wordEnd, end) });
    } else if (fuzzy && singleWord && stem.length >= 7 && normText[i] === stem[0]) {
      const word = normText.slice(i, wordEnd);
      for (const len of [stem.length - 1, stem.length, stem.length + 1]) {
        if (len > word.length) continue;
        if (levenshtein(word.slice(0, len), stem, 1) <= 1) {
          hits.push({ start: i, end: i + len, wordEnd });
          break;
        }
      }
    }
    i = wordEnd - 1;
  }
  return hits;
}

/**
 * Crude Ukrainian stem of a user keyword: normalise, then drop up to two trailing
 * vowels / soft sign, keeping at least 4 letters ("мігрень" -> "мигрен", "нудота" -> "нудот").
 */
export function keywordStem(word: string): string {
  let s = normalizeText(word).replace(/\s+/g, ' ').trim();
  for (let k = 0; k < 2; k++) {
    if (s.length > 4 && /[ьаяиоуюейʼ']$/u.test(s)) s = s.slice(0, -1);
  }
  return s;
}
