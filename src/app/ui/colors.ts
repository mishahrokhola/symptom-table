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
 * Heat fill for a 0–10 score. 0–4 is a calm, muted green (a "good" day for this user),
 * 5–10 goes yellow -> orange. Red is deliberately left out: it marks keyword days.
 * Light theme: pale fills under dark text; dark theme: deep fills under light text.
 * The number is always printed too.
 */
const HEAT_LIGHT: readonly HeatStop[] = [
  [0, 135, 30, 94],
  [4, 105, 38, 84],
  [5, 52, 85, 80],
  [7, 40, 92, 72],
  [10, 24, 92, 62],
];
const HEAT_DARK: readonly HeatStop[] = [
  [0, 140, 18, 19],
  [4, 110, 24, 23],
  [5, 50, 48, 24],
  [7, 38, 58, 27],
  [10, 24, 66, 32],
];

export function heatColor(value: number, dark = false): string {
  const stops = dark ? HEAT_DARK : HEAT_LIGHT;
  const v = Math.max(0, Math.min(10, value));
  let i = 0;
  while (i < stops.length - 2 && v > stops[i + 1]![0]) i++;
  const [v0, h0, s0, l0] = stops[i]!;
  const [v1, h1, s1, l1] = stops[i + 1]!;
  const t = v1 === v0 ? 0 : (v - v0) / (v1 - v0);
  const mix = (a: number, b: number) => (a + (b - a) * t).toFixed(0);
  return `hsl(${mix(h0, h1)} ${mix(s0, s1)}% ${mix(l0, l1)}%)`;
}

/** Mixes two #rrggbb colours: t = 0 gives `a`, 1 gives `b`. For canvas (ECharts), which has no color-mix(). */
export function mixHex(a: string, b: string, t: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const out = [0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t));
  return '#' + out.map((n) => n.toString(16).padStart(2, '0')).join('');
}
