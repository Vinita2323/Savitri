import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextDueTime, EARLY_MINUTES } from '../src/services/employeeSelfieService.js';

const MIN = 60 * 1000;
const at = (hhmm) => new Date(`2026-12-02T${hhmm}:00+05:30`);
const hhmm = (d) => d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
const INTERVAL = 120;
const completed = (scheduledAt) => ({ status: 'COMPLETED', scheduledAt });

// walks a working day: each upload happens `offsets[i]` minutes from the slot's due time (negative = early)
const day = (loginDue, loginAt, offsets) => {
  const dues = [];
  let due = nextDueTime(completed(at(loginDue)), INTERVAL, at(loginAt));
  for (const off of offsets) {
    dues.push(hhmm(due));
    const uploaded = new Date(due.getTime() + off * MIN);
    assert.ok(uploaded.getTime() >= due.getTime() - EARLY_MINUTES * MIN, 'uploads are never allowed before the 15-minute window');
    due = nextDueTime(completed(due), INTERVAL, uploaded);
  }
  dues.push(hhmm(due));
  return dues;
};

test('early uploads (15 min before) no longer move the schedule earlier', () => {
  assert.deepEqual(day('09:00', '09:00', [-15, -15, -15, -15]), ['11:00', '13:00', '15:00', '17:00', '19:00']);
});

test('on-time uploads keep the exact 2-hour schedule', () => {
  assert.deepEqual(day('09:00', '09:00', [0, 0, 0]), ['11:00', '13:00', '15:00', '17:00']);
});

test('late uploads count 2 hours from the upload, so the next gap is never shorter than 2 hours', () => {
  assert.deepEqual(day('09:00', '09:00', [10, 0, 25]), ['11:00', '13:10', '15:10', '17:35']);
});

test('mixed early / late / on-time day', () => {
  assert.deepEqual(day('09:00', '09:00', [-15, 10, -5, 0]), ['11:00', '13:00', '15:10', '17:10', '19:10']);
});

test('the gap between two consecutive due times is always at least the 2-hour interval', () => {
  for (const off of [-15, -10, -1, 0, 1, 7, 14]) {
    const due = at('11:00');
    const next = nextDueTime(completed(due), INTERVAL, new Date(due.getTime() + off * MIN));
    assert.ok(next - due >= INTERVAL * MIN, `offset ${off}`);
  }
});

test('login selfie sent after the shift start counts from the login', () => {
  assert.equal(hhmm(nextDueTime(completed(at('09:00')), INTERVAL, at('09:40'))), '11:40');
});

test('a missed selfie is handled exactly as before', () => {
  const missed = { status: 'MISSED', scheduledAt: at('11:00') };
  assert.equal(hhmm(nextDueTime(missed, INTERVAL, at('11:20'), { afterMissed: true })), '13:00');
  assert.equal(hhmm(nextDueTime(missed, INTERVAL, at('13:30'), { afterMissed: true })), '13:31');
});

test('restart after check-out (cancelled slot) counts from now, as before', () => {
  const cancelled = { status: 'CANCELLED', scheduledAt: at('15:00') };
  assert.equal(hhmm(nextDueTime(cancelled, INTERVAL, at('14:00'))), '16:00');
});

test('a different interval setting is still respected', () => {
  assert.equal(hhmm(nextDueTime(completed(at('10:00')), 90, at('09:50'))), '11:30');
});

test('logging in before the shift counts from the actual login selfie, not the shift start', () => {
  const login = { ...completed(at('09:00')), verificationType: 'LOGIN' };
  assert.equal(hhmm(nextDueTime(login, INTERVAL, at('07:00'))), '09:00');
  assert.equal(hhmm(nextDueTime(login, INTERVAL, at('08:50'))), '10:50');
  assert.equal(hhmm(nextDueTime(login, INTERVAL, at('09:40'))), '11:40');
  // the selfies after it keep their schedule when sent a little early
  const periodic = { ...completed(at('09:00')), verificationType: 'PERIODIC' };
  assert.equal(hhmm(nextDueTime(periodic, INTERVAL, at('08:45'))), '11:00');
});
