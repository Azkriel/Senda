import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDMS, toUTM, fmtUTM } from '../src/lib/coords';
import { normalizePhone, sosMessage, startMessage, suggestReturn, tripPhase, type Trip } from '../src/lib/trip';

// Valores de referencia calculados con PROJ (pyproj, EPSG:327xx)
const REF: [number, number, number, number, number][] = [
  [-33.4378, -70.6505, 19, 346574.7, 6298958.9], // Plaza de Armas
  [-32.6532, -70.0109, 19, 405196.2, 6386707.0], // Aconcagua
  [-41.1, -72.5, 18, 709944.9, 5447129.9], // Los Lagos (huso 18)
  [-53.16, -70.91, 19, 372300.2, 4108226.8], // Punta Arenas
];

test('UTM coincide con PROJ a menos de 1 m', () => {
  for (const [lat, lon, zone, e, n] of REF) {
    const u = toUTM(lat, lon);
    assert.equal(u.zone, zone);
    assert.ok(Math.abs(u.easting - e) < 1, `E ${u.easting} vs ${e}`);
    assert.ok(Math.abs(u.northing - n) < 1, `N ${u.northing} vs ${n}`);
  }
  assert.equal(fmtUTM(toUTM(-33.4378, -70.6505)), '19H 346575 E 6298959 N');
});

test('grados, minutos y segundos', () => {
  assert.equal(toDMS(-33.4378, -70.6505), `33°26'16.1"S 70°39'01.8"W`);
  assert.equal(toDMS(-33.99999999, -70.0), `34°00'00.0"S 70°00'00.0"W`);
});

const trip: Trip = {
  id: 'x', name: 'Cerro La Cruz', routeTrackId: null, startedAt: 0, returnBy: Date.UTC(2026, 11, 6, 21, 0), graceMin: 60,
  contacts: [], notes: 'Voy con Pedro', shareToken: null, status: 'active',
};

test('fases de la salida', () => {
  const r = trip.returnBy;
  assert.equal(tripPhase(trip, r - 3_600_000), 'on_time');
  assert.equal(tripPhase(trip, r - 10 * 60_000), 'due_soon');
  assert.equal(tripPhase(trip, r + 30 * 60_000), 'overdue');
  assert.equal(tripPhase(trip, r + 61 * 60_000), 'alert');
});

test('mensajes incluyen lo esencial', () => {
  const s = sosMessage({ lat: -33.4378, lon: -70.6505, ele: 1200, accuracy: 8 });
  assert.match(s, /^SOS montaña\./);
  assert.match(s, /UTM 19H 346575E 6298959N/);
  assert.match(s, /136/);
  const m = startMessage(trip, { lat: -33.4, lon: -70.5 }, 'https://x/s#abc');
  assert.match(m, /Cerro La Cruz/);
  assert.match(m, /Sigueme en vivo: https:\/\/x\/s#abc/);
  assert.match(m, /60 min/);
});

test('hora sugerida y teléfonos chilenos', () => {
  const t0 = Date.UTC(2026, 0, 1, 10, 7);
  assert.equal(suggestReturn(t0, 4), Date.UTC(2026, 0, 1, 14, 15));
  assert.equal(normalizePhone('9 8765 4321'), '+56987654321');
  assert.equal(normalizePhone('+56 9 8765 4321'), '+56987654321');
  assert.equal(normalizePhone('56987654321'), '+56987654321');
  assert.equal(normalizePhone('123'), null);
});
