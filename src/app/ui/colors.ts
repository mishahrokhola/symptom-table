import { DrugEventKind, SlotId } from '../../core';

/** One colour per check-in slot; shared by table headers, chart lines and PDF. */
export const SLOT_COLORS: Record<SlotId, string> = {
  day: '#2f6fdb',
  afternoon: '#d9822b',
  evening: '#7a4fc9',
};

export const EVENT_COLORS: Record<DrugEventKind, string> = {
  first: '#1f7a4d',
  injection: '#00838f',
  restarted: '#1f7a4d',
  resumed: '#1f7a4d',
  dose_change: '#b06a00',
  last: '#6b7280',
};

/** Antidepressant badge / day marker colour: violet, far from the red of "мігрень" and the steel blue of "Зн". */
export const AD_COLOR = '#6a3db8';

/** Attack medication (painkillers, triptans) badge and day marker; steel blue, away from slot and keyword colours. */
export const ACUTE_COLOR = '#356a8a';

/** Preventive injections (anti-CGRP antibodies, botulinum toxin): teal; the keyword palette has no teal. */
export const INJECTION_COLOR = '#00838f';

type HeatStop = readonly [value: number, hue: number, saturation: number, lightness: number];

/**
 * Heat fill for a 0–10 score (user's choice): 0 is a clear green that fades to a washed-out,
 * slightly yellowish tone by 4, so 5 (clear yellow) visibly starts the "bad" half; then orange,
 * and 10 is red. Light theme: pale fills under dark text; dark theme: deep fills under light text.
 * The number is always printed too.
 */
const HEAT_LIGHT: readonly HeatStop[] = [
  [0, 130, 45, 82],
  [4, 80, 22, 88],
  [5, 50, 92, 76],
  [7, 33, 92, 68],
  [9, 14, 88, 63],
  [10, 4, 82, 60],
];
const HEAT_DARK: readonly HeatStop[] = [
  [0, 135, 45, 22],
  [4, 75, 14, 22],
  [5, 48, 62, 26],
  [7, 32, 68, 28],
  [9, 12, 66, 31],
  [10, 2, 66, 34],
];

function heatHsl(
  value: number,
  dark: boolean,
): readonly [hue: number, saturation: number, lightness: number] {
  const stops = dark ? HEAT_DARK : HEAT_LIGHT;
  const v = Math.max(0, Math.min(10, value));
  let i = 0;
  while (i < stops.length - 2 && v > stops[i + 1]![0]) i++;
  const [v0, h0, s0, l0] = stops[i]!;
  const [v1, h1, s1, l1] = stops[i + 1]!;
  const t = v1 === v0 ? 0 : (v - v0) / (v1 - v0);
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return [mix(h0, h1), mix(s0, s1), mix(l0, l1)];
}

export function heatColor(value: number, dark = false): string {
  const [h, s, l] = heatHsl(value, dark);
  return `hsl(${h} ${s}% ${l}%)`;
}

/** The light heat scale as #rrggbb, for the PDF (it does not know hsl()). */
export function heatHex(value: number): string {
  const [h, s, l] = heatHsl(value, false);
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return '#' + [0, 8, 4].map((n) => channel(n).toString(16).padStart(2, '0')).join('');
}

/** Mixes two #rrggbb colours: t = 0 gives `a`, 1 gives `b`. For canvas (ECharts), which has no color-mix(). */
export function mixHex(a: string, b: string, t: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const out = [0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t));
  return '#' + out.map((n) => n.toString(16).padStart(2, '0')).join('');
}
