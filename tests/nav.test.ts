import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bearing, cardinal, courseFrom, initialHeading, nextHeading, smoothAngle, HEADING } from '../src/lib/heading';
import { indexRoute, progressOn, profile } from '../src/lib/route';

const N = (m: number) => m / ((6371008.8 * Math.PI) / 180); // metros → grados de latitud

test('rumbo entre puntos y puntos cardinales', () => {
  assert.ok(Math.abs(bearing({ lat: -33, lon: -70 }, { lat: -32.99, lon: -70 }) - 0) < 0.01);
  assert.ok(Math.abs(bearing({ lat: -33, lon: -70 }, { lat: -33, lon: -69.99 }) - 90) < 0.1);
  assert.equal(cardinal(240), 'SO');
  assert.equal(cardinal(359), 'N');
});

test('suavizado circular no salta por 0°', () => {
  const s = smoothAngle(350, 10, 0.5);
  assert.ok(Math.abs(s - 0) < 0.001 || Math.abs(s - 360) < 0.001, `s=${s}`);
});

test('el rumbo usa una ventana de distancia, no el último punto ruidoso', () => {
  const pts = [0, 5, 10, 15, 20].map((m) => ({ lat: -33 + N(m), lon: -70 }));
  pts.push({ lat: pts[4].lat + N(1), lon: -70 + 0.00002 }); // salto lateral de ~2 m
  const c = courseFrom(pts)!;
  assert.ok(c < 15 || c > 345, `c=${c}`);
});

test('híbrido: GPS en movimiento, brújula tras 5 s detenido, gris sin datos', () => {
  let h = initialHeading();
  const base = { lastFixAt: 0, accuracy: 8, course: 90, compass: 200, compassAccuracy: 3 };
  h = nextHeading(h, { ...base, now: 0, speed: 1.3 });
  assert.equal(h.source, 'course');
  assert.equal(h.bearing, 90);
  h = nextHeading(h, { ...base, now: 1000, lastFixAt: 1000, speed: 0.1 });
  assert.equal(h.source, 'course', 'histéresis: sigue con GPS');
  h = nextHeading(h, { ...base, now: 1000 + HEADING.HYSTERESIS_MS + 1, lastFixAt: 6000, speed: 0.1 });
  assert.equal(h.source, 'compass');
  assert.equal(h.bearing, 200);
  assert.equal(h.coneDeg, 30);
  h = nextHeading(h, { ...base, now: 30000, lastFixAt: 6000, speed: 0 });
  assert.equal(h.source, 'stale');
});

test('GPS impreciso no se usa para la flecha', () => {
  const h = nextHeading(initialHeading(), { now: 0, lastFixAt: 0, speed: 1.5, accuracy: 60, course: 90, compass: 10, compassAccuracy: 1 });
  assert.equal(h.source, 'compass');
  assert.equal(h.lowCompassAccuracy, false, 'precisión 1 es normal en muchos Android: no pedir calibrar');
  const bad = nextHeading(initialHeading(), { now: 0, lastFixAt: 0, speed: 0, accuracy: 10, course: null, compass: 10, compassAccuracy: 0 });
  assert.equal(bad.lowCompassAccuracy, true);
  const none = nextHeading(initialHeading(), { now: 0, lastFixAt: 0, speed: 0, accuracy: 10, course: null, compass: null, compassAccuracy: null });
  assert.equal(none.lowCompassAccuracy, false);
});

test('progreso sobre la ruta, restante, desnivel y fuera de ruta', () => {
  // ruta recta de 1 km hacia el norte que sube 100 m
  const pts = Array.from({ length: 11 }, (_, i) => ({ lat: -33 + N(i * 100), lon: -70, ele: 1000 + i * 10 }));
  const r = indexRoute(pts);
  assert.ok(Math.abs(r.total - 1000) < 1);
  const p = progressOn(r, { lat: -33 + N(250), lon: -70 + 0.0001 })!; // ~9 m al este
  assert.ok(Math.abs(p.along - 250) < 1, `along=${p.along}`);
  assert.ok(Math.abs(p.remaining - 750) < 1);
  assert.ok(p.offRoute > 8 && p.offRoute < 11, `off=${p.offRoute}`);
  assert.ok(Math.abs((p.elevation ?? 0) - 1025) < 0.5);
  assert.ok(Math.abs(p.gainRemaining - 75) < 1, `gain=${p.gainRemaining}`);
  const pr = profile(r, 11);
  assert.equal(pr.min, 1000);
  assert.equal(pr.max, 1100);
});

test('ida y vuelta: la pista evita saltar al tramo de regreso', () => {
  const up = Array.from({ length: 6 }, (_, i) => ({ lat: -33 + N(i * 100), lon: -70 }));
  const r = indexRoute([...up, ...up.slice(0, -1).reverse()]);
  const back = progressOn(r, { lat: -33 + N(150), lon: -70 }, 7)!;
  assert.ok(back.along > 500, `along=${back.along}`);
});
