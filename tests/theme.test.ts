import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DARK, LIGHT, type Palette } from '../src/components/palette';

const lum = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

// [texto, fondo, mínimo] — 4,5 para texto normal (WCAG AA), 3 para íconos y bordes de controles.
const pairs = (c: Palette): [keyof Palette, keyof Palette, number][] => [
  ['text', 'bg', 7], ['text', 'surface', 7], ['muted', 'bg', 4.5], ['muted', 'surface', 4.5], ['muted', 'surfaceAlt', 4.5],
  ['onPrimary', 'primary', 4.5], ['onDanger', 'dangerFill', 4.5], ['onAccent', 'accent', 4.5],
  ['primary', 'surface', 4.5], ['warningText', 'surface', 4.5], ['danger', 'surface', 4.5],
  ['waypoint', 'surface', 3], ['accent', 'surface', 3],
];

for (const [name, c] of [['claro', LIGHT], ['oscuro', DARK]] as const) {
  test(`contraste del tema ${name}`, () => {
    for (const [fg, bg, min] of pairs(c)) {
      const r = ratio(c[fg], c[bg]);
      assert.ok(r >= min, `${fg} sobre ${bg}: ${r.toFixed(2)} < ${min}`);
    }
  });
}
