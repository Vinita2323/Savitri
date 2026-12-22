import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateAllowances, calculateStatutory, monthlyBreakup } from '../src/services/payrollComponents.js';
import { normalizeComponents } from '../src/services/payrollSalary.js';
import { totalsFromLines } from '../src/services/payrollEngine.js';

const full = { eligibleDays: 26, paidDayCenti: 2600, present: 26, halfDay: 0 };
const base = { salaryType: 'MONTHLY', baseAmountPaise: 2000000, workingDaysPerWeek: 6 };
const basic = (paise) => ({ kind: 'EARNING', code: 'BASIC', amountPaise: paise });

test('a structure without components changes nothing', () => {
  assert.deepEqual(calculateAllowances({ structure: base, summary: full }), []);
  const r = calculateStatutory({ structure: base, lines: [basic(2000000)] });
  assert.deepEqual(r.lines, []);
  assert.deepEqual(r.employer, { pfPaise: 0, esiPaise: 0 });
});

test('monthly allowance: full, then reduced like the salary for unpaid days', () => {
  const s = { ...base, allowances: [{ code: 'HRA', amountPaise: 500000, basis: 'MONTHLY' }] };
  assert.equal(calculateAllowances({ structure: s, summary: full })[0].amountPaise, 500000);
  const short = calculateAllowances({ structure: s, summary: { ...full, paidDayCenti: 2400 } })[0]; // 2 unpaid days of 26
  assert.equal(short.amountPaise, Math.round((500000 * 2400) / 2600));
  assert.equal(short.code, 'HRA');
});

test('per-day duty allowance: for each day worked, half day counts half', () => {
  const s = { ...base, allowances: [{ code: 'DA', amountPaise: 15000, basis: 'PER_DAY' }] };
  const l = calculateAllowances({ structure: s, summary: { ...full, present: 20, halfDay: 2 } })[0];
  assert.equal(l.amountPaise, 15000 * 21);
  assert.equal(l.label, 'Duty Allowance (DA)');
  assert.deepEqual(calculateAllowances({ structure: s, summary: { ...full, present: 0, halfDay: 0 } }), []);
});

test('PF on earned basic with a cap; ESI on earnings without overtime and only within the ceiling', () => {
  const s = { ...base, pfEnabled: true, pfRateX100: 1200, pfWageCapPaise: 1500000, employerPfRateX100: 1200, esiEnabled: true, esiRateX100: 75, esiWageCeilingPaise: 2100000, employerEsiRateX100: 325 };
  let r = calculateStatutory({ structure: s, lines: [basic(2000000), { kind: 'EARNING', code: 'HRA', amountPaise: 500000 }] });
  assert.equal(r.lines.find((l) => l.code === 'PF').amountPaise, 180000); // 12% of the 15,000 cap
  assert.equal(r.lines.find((l) => l.code === 'ESI'), undefined); // 25,000 is over the 21,000 ceiling
  assert.equal(r.employer.pfPaise, 180000);
  r = calculateStatutory({ structure: s, lines: [basic(1500000), { kind: 'EARNING', code: 'OVERTIME', amountPaise: 900000 }] });
  assert.equal(r.lines.find((l) => l.code === 'ESI').amountPaise, 11250); // 0.75% of 15,000, overtime left out
  assert.equal(r.employer.esiPaise, 48750);
});

test('professional tax and TDS are fixed amounts; deductions reduce the net', () => {
  const s = { ...base, professionalTaxPaise: 20000, tdsPaise: 50000 };
  const lines = [basic(2000000)];
  lines.push(...calculateStatutory({ structure: s, lines }).lines);
  assert.deepEqual(lines.filter((l) => l.kind === 'DEDUCTION').map((l) => l.code), ['PROFESSIONAL_TAX', 'TDS']);
  assert.equal(totalsFromLines(lines).netPaise, 2000000 - 70000);
  assert.deepEqual(calculateStatutory({ structure: s, lines: [] }).lines, []); // nothing earned, nothing deducted
});

test('monthly breakup: gross, deductions, net and CTC', () => {
  const s = { ...base, allowances: [{ code: 'HRA', amountPaise: 500000, basis: 'MONTHLY' }, { code: 'TA', amountPaise: 10000, basis: 'PER_DAY' }], pfEnabled: true, pfRateX100: 1200, employerPfRateX100: 1200, showCtc: true };
  const b = monthlyBreakup(s);
  assert.equal(b.grossPaise, 2000000 + 500000 + 10000 * 26);
  assert.equal(b.estimated, true);
  assert.equal(b.deductionsPaise, 240000);
  assert.equal(b.netPaise, b.grossPaise - 240000);
  assert.equal(b.ctcPaise, b.grossPaise + 240000);
  assert.equal(monthlyBreakup({ ...base, salaryType: 'DAILY' }), null);
});

test('normalizeComponents: valid input, defaults and clear errors', () => {
  const ok = normalizeComponents({ allowances: [{ code: 'DA', amount: '150', basis: 'PER_DAY' }, { code: 'OTHER', label: 'Night', amount: '1000.50', basis: 'MONTHLY' }], pfEnabled: true, pfRate: '12', esiEnabled: 'true', esiRate: '0.75', professionalTax: '200', pan: 'abcde1234f', uan: '123456789012' });
  assert.deepEqual(ok.allowances.map((a) => [a.code, a.amountPaise, a.basis]), [['DA', 15000, 'PER_DAY'], ['OTHER', 100050, 'MONTHLY']]);
  assert.equal(ok.pfRateX100, 1200); assert.equal(ok.esiRateX100, 75); assert.equal(ok.professionalTaxPaise, 20000);
  assert.equal(ok.statutoryIds.pan, 'ABCDE1234F');
  const empty = normalizeComponents({});
  assert.deepEqual([empty.allowances, empty.pfEnabled, empty.esiEnabled, empty.showCtc, empty.tdsPaise], [[], false, false, false, 0]);
  assert.throws(() => normalizeComponents({ allowances: [{ code: 'HRA', amount: '1' }, { code: 'HRA', amount: '2' }] }), /twice/);
  assert.throws(() => normalizeComponents({ allowances: [{ code: 'OTHER', amount: '5' }] }), /name/);
  assert.throws(() => normalizeComponents({ allowances: [{ code: 'DA', amount: '0' }] }));
  assert.throws(() => normalizeComponents({ pfRate: '150' }), /between 0 and 100/);
  assert.throws(() => normalizeComponents({ pan: '123' }), /PAN/);
});
