import { DrugEventKind, SlotId } from '../../core';

/** One colour per check-in slot; shared by table headers, chart lines and PDF. */
export const SLOT_COLORS: Record<SlotId, string> = {
  day: '#2f6fdb',
  afternoon: '#d9822b',
  evening: '#7a4fc9',
};

export const EVENT_COLORS: Record<DrugEventKind, string> = {
  first: '#1f7a4d',
  restarted: '#1f7a4d',
  resumed: '#1f7a4d',
  dose_change: '#b06a00',
  last: '#6b7280',
};

/** Antidepressant badge / day marker colour (distinct from slot and keyword colours). */
export const AD_COLOR = '#b5267b';

/** Attack medication (painkillers, triptans) badge and day marker; steel blue, away from slot and keyword colours. */
export const ACUTE_COLOR = '#356a8a';

/**
 * Heat fill for a 0–10 score. 0–4 is a calm, muted green (a "good" day for this user),
 * 5–10 goes yellow -> orange. Red is deliberately left out: it marks keyword days.
 * Light enough for dark text; the number is always printed too.
 * Stops: [value, hue, saturation %, lightness %]
 */
const HEAT_STOPS: readonly (readonly [number, number, number, number])[] = [
  [0, 135, 30, 94],
  [4, 105, 38, 84],
  [5, 52, 85, 80],
  [7, 40, 92, 72],
  [10, 24, 92, 62],
];

export function heatColor(value: number): string {
  const v = Math.max(0, Math.min(10, value));
  let i = 0;
  while (i < HEAT_STOPS.length - 2 && v > HEAT_STOPS[i + 1]![0]) i++;
  const [v0, h0, s0, l0] = HEAT_STOPS[i]!;
  const [v1, h1, s1, l1] = HEAT_STOPS[i + 1]!;
  const t = v1 === v0 ? 0 : (v - v0) / (v1 - v0);
  const mix = (a: number, b: number) => (a + (b - a) * t).toFixed(0);
  return `hsl(${mix(h0, h1)} ${mix(s0, s1)}% ${mix(l0, l1)}%)`;
}
