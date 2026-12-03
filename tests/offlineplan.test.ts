import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countTiles, type Pt } from '../src/lib/geo';
import { bufferBounds, matchesName, planRouteCorridor } from '../src/lib/offlineplan';

// Ruta diagonal de ~70 km: un rectángulo único pasaría el límite; el corredor no.
const route: Pt[] = [];
for (let i = 0; i <= 500; i++) route.push({ lat: -33.0 - i * 0.001, lon: -70.0 - i * 0.001 });

test('corredor: cada tramo cabe en el límite y cubre toda la ruta', () => {
  const plan = planRouteCorridor(route, { minZoom: 8, maxZoom: 15, cap: 3000 })!;
  assert.ok(plan);
  assert.equal(plan.maxZoom, 15);
  for (const b of plan.boxes) assert.ok(countTiles(b, 8, 15) <= 3000, 'tramo dentro del límite');
  for (const p of route) {
    assert.ok(plan.boxes.some(([w, s, e, n]) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n), `punto cubierto ${p.lat},${p.lon}`);
  }
  // Mucho menos que un rectángulo que cubra todo a z15
  const whole = countTiles(bufferBounds([-70.5, -33.5, -70.0, -33.0], 500), 8, 15);
  assert.ok(whole > 3000, 'un solo rectángulo no cabe');
  assert.ok(plan.tiles < whole, `${plan.tiles} < ${whole}`);
});

test('ruta muy larga: baja el zoom en vez de pasarse del máximo de tramos', () => {
  const long: Pt[] = [];
  for (let i = 0; i <= 1500; i++) long.push({ lat: -33 - i * 0.002, lon: -70 - i * 0.002 });
  const plan = planRouteCorridor(long, { minZoom: 8, maxZoom: 15, cap: 3000, maxPacks: 6 });
  if (plan) {
    assert.ok(plan.boxes.length <= 6);
    assert.ok(plan.maxZoom < 15);
    assert.ok(plan.truncated);
  }
});

test('ruta de un punto', () => {
  const plan = planRouteCorridor([{ lat: -33, lon: -70 }], { minZoom: 8, maxZoom: 15, cap: 3000 })!;
  assert.equal(plan.boxes.length, 1);
});

test('búsqueda por nombre sin tildes ni signos', () => {
  assert.ok(matchesName('mirador c° quinquilil', 'quinquilil'));
  assert.ok(matchesName('mirador c° quinquilil', 'Mirador Quinquilil'));
  assert.ok(matchesName('Cajón del Maipo', 'cajon'));
  assert.ok(!matchesName('Cerro Manquehue', 'plomo'));
  assert.ok(matchesName('cualquiera', ''));
});
