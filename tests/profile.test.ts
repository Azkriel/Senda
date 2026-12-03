import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildProfile, fmtHours, gradeClass, naismithHours, runs, sampleAt, sparkPath } from '../src/lib/profile';
import { indexRoute } from '../src/lib/route';

const N = (m: number) => m / ((6371008.8 * Math.PI) / 180);
// 2 km: 1 km plano y luego 1 km subiendo 250 m (25 %)
const pts = Array.from({ length: 41 }, (_, i) => ({ lat: -33 + N(i * 50), lon: -70, ele: i <= 20 ? 1000 : 1000 + (i - 20) * 12.5 }));
const r = indexRoute(pts);

test('clases de pendiente', () => {
  assert.equal(gradeClass(0.05), 'easy');
  assert.equal(gradeClass(-0.15), 'moderate', 'bajar fuerte también cuenta');
  assert.equal(gradeClass(0.25), 'steep');
  assert.equal(gradeClass(0.4), 'extreme');
});

test('el perfil distingue el tramo plano del empinado', () => {
  const p = buildProfile(r)!;
  assert.ok(Math.abs(p.total - 2000) < 1);
  assert.ok(Math.abs(p.min - 1000) < 1, `min=${p.min}`);
  assert.ok(Math.abs(p.max - 1250) < 15, `max=${p.max} (el suavizado recorta un poco la cumbre)`);
  const rs = runs(p);
  assert.equal(rs[0].cls, 'easy');
  assert.equal(rs[rs.length - 1].cls, 'steep');
  const s = sampleAt(p, 0.75);
  assert.ok(Math.abs(s.d - 1500) < 1);
  assert.ok(Math.abs(s.ele - 1125) < 3, `ele=${s.ele}`);
  assert.ok(Math.abs(s.grade - 0.25) < 0.02, `grade=${s.grade}`);
});

test('el ruido del GPS no inventa pendientes extremas', () => {
  const noisy = pts.map((p, i) => ({ ...p, lat: p.lat + (i % 2 ? N(0) : 0), ele: (p.ele ?? 0) + (i % 2 ? 3 : -3) }));
  const dense = indexRoute(noisy.flatMap((p, i) => (i ? [{ ...p, lat: (p.lat + noisy[i - 1].lat) / 2, ele: p.ele + (i % 2 ? -4 : 4) }, p] : [p])));
  const p = buildProfile(dense)!;
  assert.ok(p.segs.every((s) => s.d1 - s.d0 >= 29.9), 'tramos de al menos 30 m');
  assert.ok(runs(p).filter((x) => x.cls === 'extreme').length === 0);
});

test('sin alturas no hay perfil', () => {
  assert.equal(buildProfile(indexRoute(pts.map((p) => ({ ...p, ele: null })))), null);
});

test('Naismith y su formato', () => {
  assert.equal(naismithHours(10_000, 600), 3);
  assert.equal(fmtHours(3), '3 h 00');
  assert.equal(fmtHours(0.4), '25 min');
});

test('mini dibujo del recorrido', () => {
  const d = sparkPath(pts, 88, 34);
  assert.match(d, /^M[\d.]+ [\d.]+( L[\d.]+ [\d.]+)+$/);
  const nums = d.match(/[\d.]+/g)!.map(Number);
  assert.ok(nums.every((n) => n >= 0 && n <= 88));
});
