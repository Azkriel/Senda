import { test } from 'node:test';
import assert from 'node:assert/strict';
import { batteryMessage, isOverdue, overdueMessage, publicView, thin, type TripRow } from '../supabase/functions/_shared/alerts';

const base: TripRow & { started_at: string } = {
  id: 'a', name: 'Cerro La Cruz', notes: 'Voy con Pedro', status: 'active',
  return_by: '2026-12-06T21:00:00Z', grace_min: 60,
  contacts: [{ name: 'Ana', phone: '+56987654321', email: 'ana@example.com' }],
  share_token: 'tok', alerted_at: null, battery_alerted_at: null,
  last_lat: -33.40123, last_lon: -70.50456, last_ele: 1820, last_acc: 9, last_at: '2026-12-06T19:40:00Z', last_battery: 0.12,
  started_at: '2026-12-06T13:00:00Z',
};
const due = Date.parse(base.return_by);

test('solo alerta pasado el margen, una vez, y no si ya cerró', () => {
  assert.equal(isOverdue(base, due + 59 * 60_000), false);
  assert.equal(isOverdue(base, due + 61 * 60_000), true);
  assert.equal(isOverdue({ ...base, alerted_at: '2026-12-06T22:05:00Z' }, due + 2 * 3_600_000), false);
  assert.equal(isOverdue({ ...base, status: 'closed' }, due + 2 * 3_600_000), false);
});

test('el aviso trae lo necesario para actuar', () => {
  const m = overdueMessage(base, 'https://senda.cl/seguir#tok');
  assert.match(m.subject, /Cerro La Cruz/);
  assert.match(m.text, /-33\.40123, -70\.50456/);
  assert.match(m.text, /136/);
  assert.match(m.text, /Voy con Pedro/);
  assert.match(m.text, /https:\/\/senda\.cl\/seguir#tok/);
  assert.ok(m.sms.length <= 320, `sms ${m.sms.length} caracteres`);
  assert.match(batteryMessage(base, null).text, /12 %/);
});

test('la vista pública no expone contactos ni secretos', () => {
  const v = publicView(base, [{ lat: -33.4, lon: -70.5, at: '2026-12-06T14:00:00Z' }]);
  const s = JSON.stringify(v);
  assert.ok(!s.includes('ana@example.com') && !s.includes('+5698') && !s.includes('tok'));
  assert.deepEqual(v.track, [[-70.5, -33.4]]);
});

test('adelgazar el recorrido conserva el último punto', () => {
  const a = Array.from({ length: 10000 }, (_, i) => i);
  const t = thin(a, 1500);
  assert.equal(t.length, 1500);
  assert.equal(t.at(-1), 9999);
});
