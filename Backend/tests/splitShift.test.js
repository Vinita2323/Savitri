import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayRules, inBreak, instantOf, secondShiftOpensAt, slotAt, slotsOf, splitDaySummary, splitShiftError } from '../src/services/splitShift.js';

const DS = '2026-12-15';
const at = (hhmm) => instantOf(DS, hhmm);
const morning = { startTime: '09:00', endTime: '13:00' };
const night = { startTime: '19:00', endTime: '23:00' };
const slots = slotsOf({ shift: night, secondShift: morning });
const span = (a, b) => [at(a).getTime(), at(b).getTime()];

test('only an employee with a valid second shift works a split day, earliest first', () => {
  assert.deepEqual(slots, [morning, night]);
  assert.equal(slotsOf({ shift: morning, secondShift: { startTime: '', endTime: '' } }), null);
  assert.equal(slotsOf({ shift: morning }), null);
  assert.equal(dayRules({ officeStartTime: '09:30' }, null).officeStartTime, '09:30');
  assert.equal(dayRules({}, slots).officeEndTime, '23:00');
});

test('overlapping or overnight shifts are refused', () => {
  assert.match(splitShiftError(morning, { startTime: '12:00', endTime: '16:00' }), /overlap/);
  assert.match(splitShiftError(morning, { startTime: '22:00', endTime: '02:00' }), /midnight/);
  assert.equal(splitShiftError(morning, { startTime: '13:00', endTime: '17:00' }), '');
  assert.equal(splitShiftError(morning, { startTime: '', endTime: '' }), '');
});

test('a shift may end at midnight', () => {
  const late = { startTime: '20:00', endTime: '00:00' };
  assert.equal(splitShiftError(morning, late), '');
  assert.deepEqual(slotsOf({ shift: morning, secondShift: late })[1], { startTime: '20:00', endTime: '23:59' });
  assert.match(splitShiftError(morning, { startTime: '20:00', endTime: '00:30' }), /midnight/);
});

test('a login belongs to the first shift that has not ended, and the break sits between them', () => {
  assert.equal(slotAt(slots, DS, at('07:00')).endTime, '13:00');
  assert.equal(slotAt(slots, DS, at('18:30')).endTime, '23:00');
  assert.equal(slotAt(slots, DS, at('23:00')), null);
  assert.equal(inBreak(slots, DS, at('12:59')), false);
  assert.equal(inBreak(slots, DS, at('15:00')), true);
  assert.equal(inBreak(slots, DS, at('19:00')), false);
  assert.equal(secondShiftOpensAt(slots, DS).getTime(), at('18:00').getTime());
});

test('late minutes are counted for each shift', () => {
  assert.deepEqual(splitDaySummary(slots, DS, [span('09:10', '13:00'), span('18:30', '23:00')], 15), { lateMinutes: 0, attended: 2 });
  assert.deepEqual(splitDaySummary(slots, DS, [span('09:30', '13:00'), span('19:20', '23:00')], 15), { lateMinutes: 50, attended: 2 });
  assert.deepEqual(splitDaySummary(slots, DS, [span('09:00', '13:00')], 15), { lateMinutes: 0, attended: 1 });
});
