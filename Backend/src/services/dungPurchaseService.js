import mongoose from 'mongoose';
import { publicReceipt, receiptType, removeReceipt, saveReceipt } from '../utils/paymentReceipts.js';
import DungPurchase, { DUNG_TYPES, DUNG_UNITS, BIOGAS_UNITS, SETTLEMENTS, PAY_METHODS, QUALITIES } from '../models/DungPurchase.model.js';
import { MoneyError, mulDiv, toPaise } from '../utils/payrollMoney.js';
import { istDateString, isValidDateString } from './employeeCore.js';
import { newCode } from './payrollSalary.js';
import { findRegisteredFarmer, takesGas } from './farmerLogService.js';

export class DungError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => new DungError(400, m);

const KG_PER_UNIT = { KG: 1, QUINTAL: 100, TONNE: 1000 };

/** "12.5" -> 12500 (quantity x 1000). Up to 3 decimals, greater than zero. */
export const toMilli = (v, label = 'Quantity') => {
  const s = String(v ?? '').replace(/[,\s]/g, '');
  if (!/^\d+(\.\d{1,3})?$/.test(s)) throw bad(`${label}: enter a number with at most 3 decimals.`);
  const [w, f = ''] = s.split('.');
  const milli = Number(w) * 1000 + Number(f.padEnd(3, '0'));
  if (!Number.isSafeInteger(milli) || milli <= 0) throw bad(`${label} must be greater than zero.`);
  if (milli > 100000000 * 1000) throw bad(`${label} is too large.`);
  return milli;
};
const money = (v, label, { allowZero = false } = {}) => {
  try { return toPaise(v, { allowZero, max: 10000000 }); } catch (e) { if (e instanceof MoneyError) throw bad(`${label}: ${e.message}`); throw e; }
};
const line = (milli, ratePaise) => mulDiv(milli, ratePaise, 1000); // quantity x rate, exact

const hist = (action, actor, note = '') => ({ at: new Date(), action, by: actor?.name || '', note });
const text = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

/** keeps the derived money fields in step with what was paid / returned */
const derive = (d) => {
  const balance = Math.max(0, d.amountPaise - d.cashPaidPaise - (d.biogas?.valuePaise || 0));
  return { balancePaise: balance, payStatus: balance === 0 ? 'PAID' : d.cashPaidPaise + (d.biogas?.valuePaise || 0) > 0 ? 'PARTIAL' : 'UNPAID' };
};

const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const validateDungImage = (file) => {
  if (!file) return null;
  const type = receiptType(file.buffer);
  if (!type || !IMAGE_MIMES.includes(type.mime)) throw bad('Upload a JPG, PNG or WEBP image as proof.');
  return type;
};

export const shape = (d) => {
  const o = d.toObject ? d.toObject() : d;
  return {
    id: String(o._id), code: o.code, employee: String(o.employee), employeeCode: o.employeeCode, employeeName: o.employeeName, brandId: o.brandId, brandName: o.brandName,
    purchaseDate: o.purchaseDate, farmer: o.farmer, dungType: o.dungType, quality: o.quality, quantity: o.quantityMilli / 1000, unit: o.unit, quantityKg: o.quantityKgMilli / 1000,
    ratePaise: o.ratePaise, amountPaise: o.amountPaise, settlement: o.settlement, cashPaidPaise: o.cashPaidPaise,
    biogas: o.biogas?.valuePaise ? { quantity: o.biogas.quantityMilli / 1000, unit: o.biogas.unit, ratePaise: o.biogas.ratePaise, valuePaise: o.biogas.valuePaise } : null,
    balancePaise: o.balancePaise, payStatus: o.payStatus, vehicleNo: o.vehicleNo, notes: o.notes, proof: publicReceipt(o.proof), status: o.status,
    payments: (o.payments || []).map((p) => ({ id: String(p._id), code: p.code, paidOn: p.paidOn, amountPaise: p.amountPaise, method: p.method, reference: p.reference, note: p.note, by: p.by?.name || '', reversed: Boolean(p.reversed), reverseReason: p.reverseReason || '', receipt: publicReceipt(p.receipt) })),
    cancelReason: o.cancelReason, cancelledAt: o.cancelledAt, cancelledBy: o.cancelledBy?.name || '', createdAt: o.createdAt,
    history: (o.history || []).map((h) => ({ at: h.at, action: h.action, by: h.by, note: h.note })),
  };
};

// ───────────── employee side ─────────────

const validateBillProof = (file) => {
  if (!file) return null;
  const type = receiptType(file.buffer);
  if (!type) throw bad('Upload a JPG, PNG, WEBP or PDF file as bill proof.');
  return type;
};

export const createDungPurchase = async ({ employee, body, file = null, billFile = null }) => {
  const farmerName = text(body.farmerName, 100);
  if (!farmerName) throw bad('Enter the farmer\'s name.');
  const phone = text(body.farmerPhone, 20);
  if (phone && !/^[0-9+\-\s]{7,20}$/.test(phone)) throw bad('Enter a valid phone number for the farmer.');
  const purchaseDate = body.purchaseDate || istDateString();
  if (!isValidDateString(purchaseDate)) throw bad('Enter a valid purchase date.');
  if (purchaseDate > istDateString()) throw bad('The purchase date cannot be in the future.');
  const dungType = String(body.dungType || 'COW');
  if (!DUNG_TYPES.includes(dungType)) throw bad('Choose the type of dung.');
  const quality = body.quality ? String(body.quality) : '';
  if (quality && !QUALITIES.includes(quality)) throw bad('Choose a valid quality.');
  const unit = String(body.unit || 'KG');
  if (!DUNG_UNITS.includes(unit)) throw bad('Choose the unit (kg, quintal or tonne).');
  const quantityMilli = toMilli(body.quantity);
  const ratePaise = money(body.rate, 'Rate', { allowZero: false });
  const amountPaise = line(quantityMilli, ratePaise);
  if (amountPaise <= 0) throw bad('The total amount works out to zero. Check the quantity and rate.');

  const settlement = String(body.settlement || 'MONEY');
  if (!SETTLEMENTS.includes(settlement)) throw bad('Choose how the farmer is settled.');
  let cashPaise = 0; let method = 'CASH'; let reference = '';
  if (settlement !== 'BIOGAS') {
    cashPaise = body.cashPaid === undefined || body.cashPaid === '' ? 0 : money(body.cashPaid, 'Amount paid', { allowZero: true });
    method = String(body.paymentMethod || 'CASH');
    if (!PAY_METHODS.includes(method)) throw bad('Choose how it was paid.');
    reference = text(body.paymentReference, 80);
    if (cashPaise > 0 && (method === 'UPI' || method === 'BANK_TRANSFER') && !reference) throw bad('Enter the transaction reference for the UPI / bank payment.');
    if (cashPaise > 0 && !billFile) throw bad('Upload a bill or payment proof image when an amount is paid.');
  }
  let biogas = { quantityMilli: 0, unit: '', ratePaise: 0, valuePaise: 0 };
  if (settlement !== 'MONEY') {
    const registered = await findRegisteredFarmer({ brandId: employee.brandId || '', name: farmerName, phone });
    if (registered && takesGas(registered)) throw bad('This farmer\'s gas is billed from the meter and taken out of the dung money on their monthly sheet. Choose "Money" here.');
    const bUnit = String(body.biogasUnit || '');
    if (!BIOGAS_UNITS.includes(bUnit)) throw bad('Choose the biogas unit (cylinder, kg or m³).');
    const bq = toMilli(body.biogasQuantity, 'Biogas quantity');
    const br = money(body.biogasRate, 'Biogas price', { allowZero: false });
    biogas = { quantityMilli: bq, unit: bUnit, ratePaise: br, valuePaise: line(bq, br) };
  }
  if (cashPaise + biogas.valuePaise > amountPaise) throw bad(`Cash paid plus biogas returned (₹${((cashPaise + biogas.valuePaise) / 100).toFixed(2)}) is more than the dung amount (₹${(amountPaise / 100).toFixed(2)}).`);

  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : undefined;
  if (idempotencyKey) {
    const same = await DungPurchase.findOne({ employee: employee._id, idempotencyKey });
    if (same) return { duplicate: true, purchase: shape(same) };
  }
  const imgType = validateDungImage(file);
  const billType = cashPaise > 0 ? validateBillProof(billFile) : null;
  const proof = imgType ? await saveReceipt(file, imgType) : undefined;
  const billReceipt = billType ? await saveReceipt(billFile, billType) : undefined;
  const base = {
    code: newCode('DNG'), employee: employee._id, employeeCode: employee.employeeId || '', employeeName: employee.fullName || '', brandId: employee.brandId || '', brandName: employee.brandName || '',
    idempotencyKey, purchaseDate, farmer: { name: farmerName, phone, village: text(body.village, 100) }, dungType, quality,
    quantityMilli, unit, quantityKgMilli: quantityMilli * KG_PER_UNIT[unit], ratePaise, amountPaise, settlement,
    cashPaidPaise: cashPaise,
    payments: cashPaise > 0 ? [{ code: newCode('INV'), paidOn: purchaseDate, amountPaise: cashPaise, method, reference, note: 'Paid at purchase', by: { name: employee.fullName || '', role: 'employee' }, ...(billReceipt ? { receipt: billReceipt } : {}) }] : [],
    biogas, vehicleNo: text(body.vehicleNo, 20).toUpperCase(), notes: text(body.notes, 500),
    ...(proof ? { proof } : {}),
  };
  try {
    const doc = await DungPurchase.create({ ...base, ...derive(base), history: [hist('RECORDED', { name: employee.fullName }, `${(quantityMilli / 1000)} ${unit} @ ₹${(ratePaise / 100).toFixed(2)}`)] });
    return { duplicate: false, purchase: shape(doc) };
  } catch (err) {
    await Promise.all([proof?.key ? removeReceipt(proof.key) : null, billReceipt?.key ? removeReceipt(billReceipt.key) : null]);
    throw err;
  }
};

const monthRange = (month) => {
  const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? month : istDateString().slice(0, 7);
  const [y, mm] = m.split('-').map(Number);
  const last = new Date(Date.UTC(y, mm, 0)).getUTCDate();
  return { month: m, from: `${m}-01`, to: `${m}-${String(last).padStart(2, '0')}` };
};

const totalsOf = (rows) => {
  const live = rows.filter((r) => r.status === 'RECORDED');
  const sum = (k) => live.reduce((t, r) => t + (r[k] || 0), 0);
  return {
    entries: live.length, quantityKg: sum('quantityKgMilli') / 1000, amountPaise: sum('amountPaise'), cashPaidPaise: sum('cashPaidPaise'),
    biogasPaise: live.reduce((t, r) => t + (r.biogas?.valuePaise || 0), 0), balancePaise: sum('balancePaise'),
    farmers: new Set(live.map((r) => `${r.farmer.name.toLowerCase()}|${r.farmer.phone}`)).size,
  };
};

export const listMine = async ({ employee, query }) => {
  const { month, from, to } = monthRange(query.month);
  const filter = { employee: employee._id, brandId: employee.brandId || '', purchaseDate: { $gte: from, $lte: to } };
  if (query.farmer) filter['farmer.name'] = new RegExp(String(query.farmer).slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const rows = await DungPurchase.find(filter).sort({ purchaseDate: -1, createdAt: -1 }).limit(300).lean();
  return { month, purchases: rows.map(shape), totals: totalsOf(rows) };
};

/** farmers this employee bought from: for quick re-entry (last rate, village, phone) and to see what is still owed */
export const myFarmers = async (employee) => {
  const rows = await DungPurchase.find({ employee: employee._id, brandId: employee.brandId || '', status: 'RECORDED' }).sort({ createdAt: -1 }).limit(500).lean();
  const map = new Map();
  rows.forEach((r) => {
    const key = `${r.farmer.name.toLowerCase()}|${r.farmer.phone}`;
    const f = map.get(key) || { name: r.farmer.name, phone: r.farmer.phone, village: r.farmer.village, lastRatePaise: r.ratePaise, lastUnit: r.unit, dungType: r.dungType, lastDate: r.purchaseDate, purchases: 0, quantityKg: 0, amountPaise: 0, balancePaise: 0 };
    f.purchases += 1; f.quantityKg += r.quantityKgMilli / 1000; f.amountPaise += r.amountPaise; f.balancePaise += r.balancePaise;
    map.set(key, f);
  });
  return [...map.values()].slice(0, 60);
};

const loadOwn = async (employee, id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new DungError(404, 'Purchase not found.');
  const d = await DungPurchase.findOne({ _id: id, employee: employee._id });
  if (!d) throw new DungError(404, 'Purchase not found.');
  return d;
};
export const getMine = async ({ employee, id }) => shape(await loadOwn(employee, id));

/** pay the farmer (part of) what is still owed */
export const settleMine = async ({ employee, id, body, file = null }) => {
  const d = await loadOwn(employee, id);
  if (d.status !== 'RECORDED') throw new DungError(409, 'This purchase is cancelled.');
  const amountPaise = money(body.amount, 'Amount', { allowZero: false });
  if (amountPaise > d.balancePaise) throw bad(`The amount is more than the balance due (₹${(d.balancePaise / 100).toFixed(2)}).`);
  const method = String(body.method || 'CASH');
  if (!PAY_METHODS.includes(method)) throw bad('Choose how it was paid.');
  const reference = text(body.reference, 80);
  if ((method === 'UPI' || method === 'BANK_TRANSFER') && !reference) throw bad('Enter the transaction reference for the UPI / bank payment.');
  const paidOn = body.paidOn || istDateString();
  if (!isValidDateString(paidOn) || paidOn > istDateString()) throw bad('Enter a valid payment date (not in the future).');
  if (!file) throw bad('Upload a bill or payment proof image when recording a payment.');
  const billType = validateBillProof(file);
  const billReceipt = await saveReceipt(file, billType);
  // atomic: what was paid can never exceed what is owed, even with two taps at once
  let r;
  try {
    r = await DungPurchase.findOneAndUpdate(
      { _id: d._id, status: 'RECORDED', $expr: { $lte: [{ $add: ['$cashPaidPaise', '$biogas.valuePaise', amountPaise] }, '$amountPaise'] } },
      { $inc: { cashPaidPaise: amountPaise }, $push: { payments: { code: newCode('INV'), paidOn, amountPaise, method, reference, note: text(body.note, 200), by: { name: employee.fullName || '', role: 'employee' }, receipt: billReceipt }, history: hist('PAYMENT', { name: employee.fullName }, `₹${(amountPaise / 100).toFixed(2)} by ${method}`) } },
      { new: true }
    );
  } catch (err) {
    await removeReceipt(billReceipt.key);
    throw err;
  }
  if (!r) {
    await removeReceipt(billReceipt.key);
    throw new DungError(409, 'The balance changed. Reload and try again.');
  }
  const fin = await DungPurchase.findByIdAndUpdate(r._id, derive(r), { new: true });
  return shape(fin);
};

export const cancelPurchase = async ({ id, reason, actor, scope = null, ownerId = null }) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new DungError(404, 'Purchase not found.');
  const d = await DungPurchase.findById(id);
  if (!d || (ownerId && String(d.employee) !== String(ownerId)) || (scope && !scope.isAll && d.brandId !== scope.brandId)) throw new DungError(404, 'Purchase not found.');
  if (d.status === 'CANCELLED') throw new DungError(409, 'This purchase is already cancelled.');
  if (!String(reason || '').trim()) throw bad('Give a reason for cancelling.');
  if (ownerId && d.purchaseDate !== istDateString()) throw new DungError(403, 'You can cancel your own entry only on the day it was made. Please ask your admin.');
  const r = await DungPurchase.findOneAndUpdate({ _id: d._id, status: 'RECORDED' }, { $set: { status: 'CANCELLED', cancelledAt: new Date(), cancelledBy: { name: actor?.name || '', role: actor?.role || '' }, cancelReason: text(reason, 300) }, $push: { history: hist('CANCELLED', actor, text(reason, 300)) } }, { new: true });
  if (!r) throw new DungError(409, 'This purchase is already cancelled.');
  return shape(r);
};

// ───────────── admin side (brand scoped) ─────────────

const adminFilter = ({ scope, query }) => {
  const f = {};
  if (scope && !scope.isAll) f.brandId = scope.brandId;
  else if (query.brandId && String(query.brandId).toUpperCase() !== 'ALL') f.brandId = String(query.brandId).slice(0, 60);
  const from = isValidDateString(query.from) ? query.from : null; const to = isValidDateString(query.to) ? query.to : null;
  if (from || to) f.purchaseDate = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  if (query.employeeId && mongoose.Types.ObjectId.isValid(query.employeeId)) f.employee = query.employeeId;
  if (query.status && ['RECORDED', 'CANCELLED'].includes(query.status)) f.status = query.status;
  if (query.payStatus && ['PAID', 'PARTIAL', 'UNPAID'].includes(query.payStatus)) f.payStatus = query.payStatus;
  if (query.farmer) f['farmer.name'] = new RegExp(String(query.farmer).slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  return f;
};

export const adminList = async ({ scope, query }) => {
  const f = adminFilter({ scope, query });
  const rows = await DungPurchase.find(f).sort({ purchaseDate: -1, createdAt: -1 }).limit(500).lean();
  const live = rows.filter((r) => r.status === 'RECORDED');
  const group = (keyFn, nameFn) => {
    const m = new Map();
    live.forEach((r) => { const k = keyFn(r); const g = m.get(k) || { name: nameFn(r), entries: 0, quantityKg: 0, amountPaise: 0, balancePaise: 0 }; g.entries += 1; g.quantityKg += r.quantityKgMilli / 1000; g.amountPaise += r.amountPaise; g.balancePaise += r.balancePaise; m.set(k, g); });
    return [...m.values()].sort((a, b) => b.amountPaise - a.amountPaise);
  };
  return { purchases: rows.map(shape), totals: totalsOf(rows), byFarmer: group((r) => `${r.farmer.name.toLowerCase()}|${r.farmer.phone}`, (r) => r.farmer.name + (r.farmer.village ? ` (${r.farmer.village})` : '')), byEmployee: group((r) => String(r.employee), (r) => `${r.employeeName} · ${r.employeeCode}`), truncated: rows.length >= 500 };
};

export const adminGet = async ({ scope, id }) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new DungError(404, 'Purchase not found.');
  const d = await DungPurchase.findById(id);
  if (!d || (scope && !scope.isAll && d.brandId !== scope.brandId)) throw new DungError(404, 'Purchase not found.');
  return shape(d);
};

export const loadPaymentProof = async ({ id, paymentId, ownerId = null, scope = null }) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new DungError(404, 'Purchase not found.');
  const d = await DungPurchase.findById(id).select('employee brandId payments').lean();
  if (!d || (ownerId && String(d.employee) !== String(ownerId)) || (scope && !scope.isAll && d.brandId !== scope.brandId)) {
    throw new DungError(404, 'Purchase not found.');
  }
  const p = (d.payments || []).find((x) => String(x._id) === String(paymentId));
  if (!p?.receipt?.key) throw new DungError(404, 'No bill proof is attached to this payment.');
  return { proof: p.receipt };
};

export const loadProofDoc = async ({ id, ownerId = null, scope = null }) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new DungError(404, 'Purchase not found.');
  const d = await DungPurchase.findById(id).select('employee brandId proof').lean();
  if (!d || (ownerId && String(d.employee) !== String(ownerId)) || (scope && !scope.isAll && d.brandId !== scope.brandId)) {
    throw new DungError(404, 'Purchase not found.');
  }
  return d;
};
