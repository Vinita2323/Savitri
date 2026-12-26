import test from 'node:test';
import assert from 'node:assert/strict';
import { billRow, buildSheet, monthLabel, monthRange } from '../src/utils/farmerSheet.js';

const dung = (purchaseDate, kg, amountPaise, payments = []) => ({ purchaseDate, quantityKgMilli: kg * 1000, amountPaise, payments });
const reading = (date, readingValue, units) => ({ date, readingMilli: readingValue * 1000, unitsMilli: units * 1000, amountPaise: units * 2500 });

test('gas money is taken out of dung money, day by day', () => {
  const s = buildSheet({ from: '2026-12-01', to: '2026-12-31', dung: [dung('2026-12-01', 50, 10000), dung('2026-12-02', 40, 8000)], readings: [reading('2026-12-01', 102, 2), reading('2026-12-02', 103, 1)] });
  assert.equal(s.openingPaise, 0);
  assert.equal(s.totals.dungKgMilli, 90000);
  assert.equal(s.totals.unitsMilli, 3000);
  assert.equal(s.totals.gasPaise, 7500);
  assert.equal(s.closingPaise, 18000 - 7500);
  assert.equal(s.rows.length, 2);
});

test('a gas-only farmer owes, and the balance carries into the next month', () => {
  const entries = { readings: [reading('2026-11-30', 4, 4), reading('2026-12-05', 6, 2)], payments: [{ date: '2026-12-06', direction: 'FROM_FARMER', amountPaise: 10000 }] };
  const s = buildSheet({ from: '2026-12-01', to: '2026-12-31', ...entries });
  assert.equal(s.openingPaise, -10000);
  assert.equal(s.closingPaise, -10000 - 5000 + 10000);
});

test('payments count on the day paid; reversed ones do not count', () => {
  const d = dung('2026-11-20', 10, 5000, [{ paidOn: '2026-12-02', amountPaise: 3000 }, { paidOn: '2026-12-03', amountPaise: 2000, reversed: true }]);
  const s = buildSheet({ from: '2026-12-01', to: '2026-12-31', dung: [d], payments: [{ date: '2026-12-04', direction: 'TO_FARMER', amountPaise: 500 }] });
  assert.equal(s.openingPaise, 5000);
  assert.equal(s.totals.paidPaise, 3500);
  assert.equal(s.closingPaise, 1500);
});

test('month range covers leap February and ignores a bad month', () => {
  assert.equal(monthRange('2028-02', '2026-12-26').to, '2028-02-29');
  assert.equal(monthRange('2026-13', '2026-12-26').month, '2026-12');
});

test('biogas bill line matches the paper register', () => {
  // first line of the client's sheet: meter 174 to 184, 420 kg at 0.5, old due -7158
  const readings = [{ date: '2026-11-30', readingMilli: 184000, unitsMilli: 10000, amountPaise: 25000, ratePaise: 2500 }];
  const d = [{ purchaseDate: '2026-11-05', quantityKgMilli: 420000, amountPaise: 21000, payments: [] }];
  const farmer = { type: 'BOTH', openingReadingMilli: 174000, gasRatePaise: 2500 };
  const sheet = buildSheet({ from: '2026-11-01', to: '2026-11-30', carried: 715800, readings, dung: d });
  const r = billRow({ sheet, farmer, readings, dung: d, from: '2026-11-01', to: '2026-11-30', defaultDungRatePaise: 50 });
  assert.deepEqual([r.previousReading, r.currentReading, r.units, r.gasPaise, r.dungKg, r.dungRatePaise], [174, 184, 10, 25000, 420, 50]);
  assert.deepEqual([r.billPaise, r.previousDuePaise, r.netPaise, r.duePaise], [4000, -715800, -711800, -711800]);
  assert.deepEqual(monthLabel('2026-11'), { name: 'November', fy: '2026-27' });
  assert.equal(monthLabel('2027-02').fy, '2026-27');
});
