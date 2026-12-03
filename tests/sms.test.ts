import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fitSms, isGsm7, smsSegments, toGsm7 } from '../src/lib/sms';
import { lowBatteryMessage, refFromStart, safeMessage, sosMessage, startMessage, type Trip } from '../src/lib/trip';
import { overdueMessage, batteryMessage, safeMessage as srvSafe, type TripRow } from '../supabase/functions/_shared/alerts';

const P = { lat: -38.68421, lon: -71.63814, ele: 1842, accuracy: 7, at: Date.UTC(2026, 11, 2, 17, 22) };

test('el alfabeto: ñ y é sirven; á, ó, °, ± y · no', () => {
  assert.equal(isGsm7('montaña café'), true);
  assert.equal(isGsm7('precisión'), false);
  assert.equal(toGsm7('Precisión ±7 m · 38°41\'S — ok 🙂'), "Precision +-7 m - 38 41'S - ok ");
  assert.ok(!toGsm7("38°41'").includes('3841'), 'los grados no se pegan a los minutos');
  assert.equal(smsSegments('a'.repeat(160)), 1);
  assert.equal(smsSegments('a'.repeat(161)), 2);
  assert.equal(smsSegments('ó'.repeat(71)), 2);
});

test('el SOS cabe SIEMPRE en 1 SMS, con lo obligatorio', () => {
  const s = sosMessage(P, { battery: 0.23, start: { lat: -38.70, lon: -71.65 } });
  assert.equal(isGsm7(s), true, s);
  assert.equal(smsSegments(s), 1, `${s.length}: ${s}`);
  assert.match(s, /UTM 19H 270529E 5714963N/);
  assert.match(s, /maps\.google\.com\/\?q=-38\.68421,-71\.63814/);
  assert.match(s, /Llamar 136/);
  assert.match(s, /Bat 23%/);
  // caso extremo: nombres y números largos igual caben
  const far = sosMessage({ ...P, ele: 6893, accuracy: 1234 }, { battery: 1, start: { lat: -33.4, lon: -70.6 } });
  assert.equal(smsSegments(far), 1, far);
});

test('fitSms omite lo opcional menos importante primero', () => {
  // IMPORTANTE (11) no cabe junto a los 150 obligatorios; "corto" (6) sí.
  assert.equal(fitSms([{ text: 'A'.repeat(150), required: true }, { text: 'IMPORTANTE' }, { text: 'corto' }]), 'A'.repeat(150) + ' corto');
  // con espacio, entran en orden de prioridad y conservan su posición
  assert.equal(fitSms([{ text: 'x', required: true }, { text: 'uno' }, { text: 'dos' }]), 'x uno dos');
});

test('referencia al punto de partida', () => {
  assert.equal(refFromStart({ lat: -33.4, lon: -70.6 }, { lat: -33.4, lon: -70.6 }), 'en el inicio');
  assert.match(refFromStart({ lat: -33.4, lon: -70.6 }, { lat: -33.38, lon: -70.58 })!, /^2,9km NE del inicio$/);
});

test('todos los SMS de la app y del servidor van en GSM-7', () => {
  const trip: Trip = { id: 'x', name: 'Volcán Lonquimay — cráter', routeTrackId: null, startedAt: 0, returnBy: P.at, graceMin: 60, contacts: [], notes: 'Voy con José', shareToken: null, status: 'active' };
  for (const m of [startMessage(trip, P, 'https://senda.cl/seguir#abc'), lowBatteryMessage(trip, P, 0.12), safeMessage(trip)]) assert.ok(isGsm7(m), m);
  const row = { id: 'a', name: 'Volcán Lonquimay', notes: null, status: 'active', return_by: '2026-12-06T21:00:00Z', grace_min: 60, contacts: [], share_token: 't', alerted_at: null, battery_alerted_at: null, last_lat: -38.4, last_lon: -71.5, last_ele: 1800, last_acc: 9, last_at: '2026-12-06T19:40:00Z', last_battery: 0.12 } as TripRow;
  for (const m of [overdueMessage(row, null).sms, batteryMessage(row, null).sms, srvSafe(row).sms]) {
    assert.ok(isGsm7(m), m);
    assert.ok(smsSegments(m) <= 2, `${smsSegments(m)}: ${m}`);
  }
});

test('la copia del servidor es idéntica a la de la app', () => {
  const app = readFileSync('src/lib/sms.ts', 'utf8');
  const srv = readFileSync('supabase/functions/_shared/sms.ts', 'utf8').split('\n').slice(1).join('\n');
  assert.equal(srv, app);
});
