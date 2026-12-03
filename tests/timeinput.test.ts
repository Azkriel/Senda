import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fmtDateInput, fmtMinutes, fmtTimeInput, parseDate, parseMinutes, parseTime, toMs } from '../src/lib/timeinput';

test('horas escritas a mano', () => {
  assert.deepEqual(parseTime('18:30'), { h: 18, m: 30 });
  assert.deepEqual(parseTime('1830'), { h: 18, m: 30 });
  assert.deepEqual(parseTime('805'), { h: 8, m: 5 });
  assert.deepEqual(parseTime('7'), { h: 7, m: 0 });
  assert.deepEqual(parseTime('18.45'), { h: 18, m: 45 });
  assert.deepEqual(parseTime('0:00'), { h: 0, m: 0 });
  for (const bad of ['24:00', '18:60', 'ab', '', '12345', '1:2:3']) assert.equal(parseTime(bad), null, bad);
});

test('fechas escritas a mano', () => {
  const ref = new Date(2026, 11, 3);
  assert.deepEqual(parseDate('03-12-2026', ref), { y: 2026, mo: 12, d: 3 });
  assert.deepEqual(parseDate('3/12/26', ref), { y: 2026, mo: 12, d: 3 });
  assert.deepEqual(parseDate('5-1', ref), { y: 2026, mo: 1, d: 5 });
  assert.deepEqual(parseDate('04122026', ref), { y: 2026, mo: 12, d: 4 });
  for (const bad of ['31-02-2026', '0-1-2026', '1-13', 'mañana', '']) assert.equal(parseDate(bad, ref), null, bad);
});

test('fecha + hora y vuelta al texto', () => {
  const ms = toMs('03-12-2026', '18:30')!;
  assert.equal(fmtDateInput(ms), '03-12-2026');
  assert.equal(fmtTimeInput(ms), '18:30');
  assert.equal(toMs('03-12-2026', '25:00'), null);
});

test('minutos escritos a mano', () => {
  assert.equal(parseMinutes('45'), 45);
  assert.equal(parseMinutes('0'), 0);
  assert.equal(parseMinutes('1:30'), 90);
  assert.equal(parseMinutes('2h'), 120);
  assert.equal(parseMinutes('1h15'), 75);
  assert.equal(parseMinutes('90 min'), 90);
  assert.equal(parseMinutes('1441'), null);
  assert.equal(parseMinutes('abc'), null);
  assert.equal(fmtMinutes(90), '1 h 30 min');
  assert.equal(fmtMinutes(120), '2 h');
  assert.equal(fmtMinutes(45), '45 min');
});
