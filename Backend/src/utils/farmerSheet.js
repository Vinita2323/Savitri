/**
 * A farmer's monthly sheet. Money is integer paise. The balance is what the company owes the farmer:
 * dung bought, less gas taken, less money already paid to them, plus money they paid back. Negative = the farmer owes.
 */
export const monthRange = (month, today) => {
  const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || '')) ? month : today.slice(0, 7);
  const [y, mm] = m.split('-').map(Number);
  return { month: m, from: `${m}-01`, to: `${m}-${String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, '0')}` };
};

/** Every entry as { date, ...movement }, from dung purchases, meter readings and account payments. */
const movements = ({ dung = [], readings = [], payments = [] }) => [
  ...dung.flatMap((d) => [
    { date: d.purchaseDate, dungKgMilli: d.quantityKgMilli, dungPaise: d.amountPaise, gasPaise: d.biogas?.valuePaise || 0 },
    // money paid against a dung entry counts on the day it was paid, which may be a later month
    ...(d.payments || []).filter((p) => !p.reversed).map((p) => ({ date: p.paidOn, paidPaise: p.amountPaise })),
  ]),
  ...readings.map((r) => ({ date: r.date, readingMilli: r.readingMilli, unitsMilli: r.unitsMilli, gasPaise: r.amountPaise })),
  ...payments.map((p) => ({ date: p.date, [p.direction === 'TO_FARMER' ? 'paidPaise' : 'receivedPaise']: p.amountPaise })),
];

const FIELDS = ['dungKgMilli', 'dungPaise', 'unitsMilli', 'gasPaise', 'paidPaise', 'receivedPaise'];
const blank = () => Object.fromEntries(FIELDS.map((k) => [k, 0]));
const add = (into, m) => { FIELDS.forEach((k) => { into[k] += m[k] || 0; }); return into; };
const effect = (t) => t.dungPaise - t.gasPaise - t.paidPaise + t.receivedPaise;

/** `carried` = what was already due when the farmer was added (positive: the company owes the farmer). */
export const buildSheet = ({ from, to, carried = 0, ...entries }) => {
  const all = movements(entries);
  const opening = carried + effect(all.filter((m) => m.date < from).reduce(add, blank()));
  const days = new Map();
  all.filter((m) => m.date >= from && m.date <= to).forEach((m) => {
    const row = days.get(m.date) || { date: m.date, readingMilli: null, ...blank() };
    add(row, m);
    if (m.readingMilli !== undefined) row.readingMilli = m.readingMilli;
    days.set(m.date, row);
  });
  const rows = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  const totals = rows.reduce(add, blank());
  return { openingPaise: opening, rows, totals, closingPaise: opening + effect(totals) };
};

/** "November" and "2026-27": the financial year runs April to March. */
export const monthLabel = (month) => {
  const [y, m] = month.split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return { name: new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-IN', { month: 'long', timeZone: 'UTC' }), fy: `${start}-${String(start + 1).slice(2)}` };
};

/**
 * One farmer's line of the monthly biogas bill. Here money is seen from the bill's side: positive = the farmer owes.
 * Total bill = gas - dung; net = previous due + bill; due = net - received (+ anything paid out to the farmer).
 */
export const billRow = ({ sheet, farmer, readings = [], dung = [], from, to, defaultDungRatePaise }) => {
  const gas = farmer.type !== 'DUNG';
  const before = readings.filter((r) => r.date < from).pop();
  const inMonth = readings.filter((r) => r.date >= from && r.date <= to);
  const previous = before ? before.readingMilli : farmer.openingReadingMilli || 0;
  const t = sheet.totals;
  const kg = t.dungKgMilli / 1000;
  const lastDung = dung.filter((d) => d.purchaseDate <= to).sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate)).pop();
  const lastDungRate = lastDung ? (lastDung.amountPaise * 1000) / lastDung.quantityKgMilli : defaultDungRatePaise;
  const previousDue = -sheet.openingPaise;
  const bill = t.gasPaise - t.dungPaise;
  return {
    previousReading: gas ? previous / 1000 : null,
    currentReading: gas ? (inMonth.length ? inMonth[inMonth.length - 1].readingMilli : previous) / 1000 : null,
    units: t.unitsMilli / 1000,
    gasRatePaise: inMonth.length ? inMonth[inMonth.length - 1].ratePaise : farmer.gasRatePaise,
    gasPaise: t.gasPaise,
    dungKg: kg,
    dungRatePaise: kg ? t.dungPaise / kg : lastDungRate,
    dungPaise: t.dungPaise,
    billPaise: bill,
    previousDuePaise: previousDue,
    netPaise: previousDue + bill,
    receivedPaise: t.receivedPaise,
    paidPaise: t.paidPaise,
    duePaise: -sheet.closingPaise,
  };
};
