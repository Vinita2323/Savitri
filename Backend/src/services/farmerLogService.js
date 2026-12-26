import mongoose from 'mongoose';
import Brand from '../models/Brand.model.js';
import DungPurchase, { PAY_METHODS } from '../models/DungPurchase.model.js';
import { Farmer, GasReading, FarmerPayment, SiteExpense, BillHeader, FARMER_TYPES, EXPENSE_CATEGORIES, DEFAULT_GAS_RATE_PAISE } from '../models/FarmerLog.model.js';
import { MoneyError, mulDiv, toPaise } from '../utils/payrollMoney.js';
import { istDateString, isValidDateString } from './employeeCore.js';
import { newCode } from './payrollSalary.js';
import { billRow, buildSheet, monthLabel, monthRange } from '../utils/farmerSheet.js';
import { publicReceipt, receiptType, saveReceipt, removeReceipt } from '../utils/paymentReceipts.js';

export class LogError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => new LogError(400, m);
const text = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const money = (v, label) => {
  try { return toPaise(v, { allowZero: false, max: 10000000 }); } catch (e) { if (e instanceof MoneyError) throw bad(`${label}: ${e.message}`); throw e; }
};
/** meter value: zero or more, up to 3 decimals, kept as value x 1000 */
const meter = (v, label) => {
  const s = String(v ?? '').replace(/[,\s]/g, '');
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(s)) throw bad(`${label}: enter the number shown on the meter (at most 3 decimals).`);
  const [w, f = ''] = s.split('.');
  return Number(w) * 1000 + Number(f.padEnd(3, '0'));
};
const pastDate = (v) => {
  const date = v || istDateString();
  if (!isValidDateString(date) || date > istDateString()) throw bad('Enter a valid date (not in the future).');
  return date;
};

/** old due typed on the form: an amount, and who owes it */
const oldDue = (body) => {
  const s = String(body.oldDue ?? '').trim();
  if (!s || Number(s) === 0) return 0;
  const paise = money(s, 'Old due amount');
  return body.oldDueBy === 'COMPANY' ? -paise : paise;
};
const carriedOf = (f) => -(f.openingDuePaise || 0);

export const takesGas = (f) => f.type === 'GAS' || f.type === 'BOTH';

const shapeFarmer = (f) => ({
  id: String(f._id), brandId: f.brandId, brandName: f.brandName, name: f.name, phone: f.phone, village: f.village, type: f.type,
  meterNo: f.meterNo, openingDuePaise: f.openingDuePaise || 0, openingReading: f.openingReadingMilli / 1000, gasRatePaise: f.gasRatePaise, active: f.active,
});

/** `who` says whose data this is: an employee (own brand only) or an admin (the selected scope). */
const brandFilter = (who) => {
  if (who.employee) return { brandId: who.employee.brandId || '__none__' };
  return who.scope && !who.scope.isAll ? { brandId: who.scope.brandId } : {};
};

const loadFarmer = async (who, id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new LogError(404, 'Farmer not found.');
  const f = await Farmer.findOne({ _id: id, ...brandFilter(who) });
  if (!f) throw new LogError(404, 'Farmer not found.');
  return f;
};

/** dung entries written with this farmer's name (and phone, when both have one) in the same brand */
const dungOf = (f) => DungPurchase.find({
  brandId: f.brandId, status: 'RECORDED',
  'farmer.name': new RegExp(`^${escape(f.name)}$`, 'i'),
  ...(f.phone ? { 'farmer.phone': { $in: [f.phone, ''] } } : {}),
}).lean();

/** The registered farmer a dung entry belongs to, if any (used to stop gas being counted twice). */
export const findRegisteredFarmer = async ({ brandId, name, phone }) => {
  const list = await Farmer.find({ brandId, nameKey: String(name || '').toLowerCase() }).lean();
  return list.find((f) => !phone || !f.phone || f.phone === phone) || null;
};

const entriesOf = async (f) => {
  const [dung, readings, payments] = await Promise.all([
    dungOf(f),
    GasReading.find({ farmer: f._id, status: 'RECORDED' }).sort({ date: 1 }).lean(),
    FarmerPayment.find({ farmer: f._id, status: 'RECORDED' }).sort({ date: 1, createdAt: 1 }).lean(),
  ]);
  return { dung, readings, payments };
};

export const listFarmers = async (who, query = {}) => {
  const filter = brandFilter(who);
  if (query.search) filter.nameKey = new RegExp(escape(String(query.search).slice(0, 60).toLowerCase()));
  const farmers = await Farmer.find(filter).sort({ active: -1, nameKey: 1 }).limit(300).lean();
  return Promise.all(farmers.map(async (f) => {
    const e = await entriesOf(f);
    const last = e.readings[e.readings.length - 1];
    return {
      ...shapeFarmer(f),
      balancePaise: buildSheet({ from: '0000-00-00', to: '9999-99-99', carried: carriedOf(f), ...e }).closingPaise,
      lastReading: (last ? last.readingMilli : f.openingReadingMilli) / 1000,
      lastReadingDate: last?.date || '',
    };
  }));
};

const profile = (body) => {
  const type = String(body.type || '');
  if (!FARMER_TYPES.includes(type)) throw bad('Choose what this farmer does: gives dung, takes gas, or both.');
  const phone = text(body.phone, 20);
  if (phone && !/^[0-9+\-\s]{7,20}$/.test(phone)) throw bad('Enter a valid phone number.');
  return { type, phone, village: text(body.village, 100), meterNo: text(body.meterNo, 30) };
};

export const createFarmer = async (who, body) => {
  const name = text(body.name, 100);
  if (!name) throw bad('Enter the farmer\'s name.');
  const p = profile(body);
  const brandId = who.employee.brandId;
  if (!brandId) throw bad('Your account has no brand. Ask your admin.');
  const same = await Farmer.find({ brandId, nameKey: name.toLowerCase() }).lean();
  if (same.some((f) => !p.phone || !f.phone || f.phone === p.phone)) throw bad('A farmer with this name is already added. For a different person with the same name, enter both phone numbers.');
  const openingReadingMilli = takesGas(p) ? meter(body.openingReading, 'Present meter reading') : 0;
  const brand = await Brand.findOne({ brandId }).select('name').lean();
  const f = await Farmer.create({ ...p, brandId, brandName: brand?.name || who.employee.brandName || '', name, nameKey: name.toLowerCase(), openingReadingMilli, gasRatePaise: DEFAULT_GAS_RATE_PAISE, openingDuePaise: oldDue(body), createdBy: who.actor });
  return shapeFarmer(f);
};

/** admin: correct the details, change the gas rate, or stop a farmer. Past readings keep the rate they were billed at. */
export const updateFarmer = async (who, id, body) => {
  const f = await loadFarmer(who, id);
  const p = profile({ type: f.type, phone: f.phone, village: f.village, meterNo: f.meterNo, ...body });
  if (takesGas(p) && !takesGas(f) && body.openingReading !== undefined) f.openingReadingMilli = meter(body.openingReading, 'Present meter reading');
  Object.assign(f, p);
  if (body.gasRate !== undefined) f.gasRatePaise = money(body.gasRate, 'Rate per unit');
  if (body.oldDue !== undefined) f.openingDuePaise = oldDue(body);
  if (body.active !== undefined) f.active = Boolean(body.active);
  await f.save();
  return shapeFarmer(f);
};

export const addReading = async (who, farmerId, body) => {
  const f = await loadFarmer(who, farmerId);
  if (!takesGas(f)) throw bad('This farmer does not take gas.');
  if (!f.active) throw bad('This farmer is stopped. Ask your admin.');
  const date = pastDate(body.date);
  const readingMilli = meter(body.reading, 'Meter reading');
  const last = await GasReading.findOne({ farmer: f._id, status: 'RECORDED' }).sort({ date: -1 }).lean();
  if (last && date <= last.date) throw bad(`A reading is already saved up to ${last.date}. Enter a later date, or cancel that reading first.`);
  const previousMilli = last ? last.readingMilli : f.openingReadingMilli;
  if (readingMilli < previousMilli) throw bad(`The reading cannot be less than the last one (${previousMilli / 1000}).`);
  const unitsMilli = readingMilli - previousMilli;
  const r = await GasReading.create({ farmer: f._id, brandId: f.brandId, date, previousMilli, readingMilli, unitsMilli, ratePaise: f.gasRatePaise, amountPaise: mulDiv(unitsMilli, f.gasRatePaise, 1000), note: text(body.note, 300), createdBy: who.actor });
  return { id: String(r._id), date, previous: previousMilli / 1000, reading: readingMilli / 1000, units: unitsMilli / 1000, amountPaise: r.amountPaise };
};

export const addPayment = async (who, farmerId, body) => {
  const f = await loadFarmer(who, farmerId);
  const direction = String(body.direction || '');
  if (!['TO_FARMER', 'FROM_FARMER'].includes(direction)) throw bad('Choose whether you paid the farmer or the farmer paid you.');
  const amountPaise = money(body.amount, 'Amount');
  const method = String(body.method || 'CASH');
  if (!PAY_METHODS.includes(method)) throw bad('Choose how it was paid.');
  const reference = text(body.reference, 80);
  if ((method === 'UPI' || method === 'BANK_TRANSFER') && !reference) throw bad('Enter the transaction reference for the UPI / bank payment.');
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : undefined;
  if (idempotencyKey && await FarmerPayment.exists({ farmer: f._id, idempotencyKey })) return { duplicate: true };
  await FarmerPayment.create({ farmer: f._id, brandId: f.brandId, date: pastDate(body.date), direction, amountPaise, method, reference, note: text(body.note, 300), idempotencyKey, createdBy: who.actor });
  return { duplicate: false };
};

/** A wrong reading or payment is cancelled, never deleted. Employees: their own, on the day they saved it. */
const cancelEntry = async (Model, who, id, reason, { latestOnly = false } = {}) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new LogError(404, 'Entry not found.');
  const e = await Model.findOne({ _id: id, ...brandFilter(who) });
  if (!e) throw new LogError(404, 'Entry not found.');
  if (e.status === 'CANCELLED') throw new LogError(409, 'This entry is already cancelled.');
  if (!text(reason, 300)) throw bad('Give a reason for cancelling.');
  if (who.employee && (e.createdBy?.id !== who.actor.id || istDateString(e.createdAt) !== istDateString())) throw new LogError(403, 'You can cancel your own entry only on the day you saved it. Please ask your admin.');
  if (latestOnly && await Model.exists({ farmer: e.farmer, status: 'RECORDED', date: { $gt: e.date } })) throw bad('Cancel the later readings first: each one is counted from the one before it.');
  e.status = 'CANCELLED'; e.cancelReason = text(reason, 300); e.cancelledBy = who.actor;
  await e.save();
  return { id: String(e._id) };
};
export const cancelReading = (who, id, reason) => cancelEntry(GasReading, who, id, reason, { latestOnly: true });
export const cancelPayment = (who, id, reason) => cancelEntry(FarmerPayment, who, id, reason);

export const farmerSheet = async (who, id, month) => {
  const f = await loadFarmer(who, id);
  const range = monthRange(month, istDateString());
  const e = await entriesOf(f);
  const inMonth = (x) => x.date >= range.from && x.date <= range.to;
  const entry = (x, kind) => ({ id: String(x._id), kind, date: x.date, amountPaise: x.amountPaise, by: x.createdBy?.name || '', ...(kind === 'reading' ? { reading: x.readingMilli / 1000, units: x.unitsMilli / 1000 } : { direction: x.direction, method: x.method, reference: x.reference }) });
  return {
    farmer: shapeFarmer(f), ...range, ...buildSheet({ from: range.from, to: range.to, carried: carriedOf(f), ...e }),
    entries: [...e.readings.filter(inMonth).map((x) => entry(x, 'reading')), ...e.payments.filter(inMonth).map((x) => entry(x, 'payment'))].sort((a, b) => b.date.localeCompare(a.date)),
  };
};

// ───────────── monthly biogas bill: every farmer of one brand on one page ─────────────

/** The one brand a bill is for: the employee's own, or the admin's selected / chosen brand. */
const billBrand = async (who, asked) => {
  const brandId = who.employee ? who.employee.brandId : who.scope && !who.scope.isAll ? who.scope.brandId : String(asked || '');
  const brand = brandId && brandId !== 'ALL' ? await Brand.findOne({ brandId }).select('brandId name city state').lean() : null;
  if (!brand) throw bad('Choose the brand (site) for this report.');
  return brand;
};

const headerOf = async (brand) => {
  const saved = await BillHeader.findOne({ brandId: brand.brandId }).lean();
  return {
    heading: saved?.heading || brand.name,
    address: saved?.address || [brand.city && `District - ${brand.city}`, brand.state].filter(Boolean).join(' , '),
    dungRatePaise: saved?.dungRatePaise ?? 50,
  };
};

export const saveBillHeader = async (who, body) => {
  const brand = await billBrand(who, body.brandId);
  const dungRatePaise = body.dungRate === undefined || body.dungRate === '' ? 50 : money(body.dungRate, 'Dung rate per kg');
  await BillHeader.updateOne({ brandId: brand.brandId }, { $set: { heading: text(body.heading, 200), address: text(body.address, 200), dungRatePaise } }, { upsert: true });
  return headerOf(brand);
};

export const monthlyBill = async (who, query = {}) => {
  const brand = await billBrand(who, query.brandId);
  const range = monthRange(query.month, istDateString());
  const header = await headerOf(brand);
  const farmers = await Farmer.find({ brandId: brand.brandId }).sort({ createdAt: 1 }).limit(1000).lean();
  const rows = [];
  for (const f of farmers) {
    const e = await entriesOf(f);
    const sheet = buildSheet({ from: range.from, to: range.to, carried: carriedOf(f), ...e });
    const row = billRow({ sheet, farmer: f, readings: e.readings, dung: e.dung, from: range.from, to: range.to, defaultDungRatePaise: header.dungRatePaise });
    // a stopped farmer stays on the bill only while something is due or happened this month
    if (!f.active && !sheet.rows.length && !row.duePaise) continue;
    const paid = e.payments.filter((p) => p.direction === 'FROM_FARMER' && p.date >= range.from && p.date <= range.to).pop();
    rows.push({ id: String(f._id), name: f.name, ...row, paymentDate: paid?.date || '', paymentMode: paid?.method || '' });
  }
  return { brandId: brand.brandId, brandName: brand.name, month: range.month, monthName: monthLabel(range.month).name, fy: monthLabel(range.month).fy, ...header, rows };
};

// ───────────── site expenses ─────────────

export const shapeExpense = (x) => ({
  id: String(x._id), code: x.code, date: x.date, category: x.category, categoryLabel: EXPENSE_CATEGORIES[x.category], amountPaise: x.amountPaise, note: x.note,
  status: x.status, rejectReason: x.rejectReason, decidedBy: x.decidedBy?.name || '', employeeName: x.employeeName, employeeCode: x.employeeCode, brandName: x.brandName,
  proof: publicReceipt(x.proof),
});

export const createExpense = async (who, body, file) => {
  const category = String(body.category || '');
  if (!EXPENSE_CATEGORIES[category]) throw bad('Choose a category.');
  const amountPaise = money(body.amount, 'Amount');
  const note = text(body.note, 500);
  if (category === 'OTHER' && !note) throw bad('Write what the money was spent on.');
  const date = pastDate(body.date);
  if (!file) throw bad('Attach a photo or receipt as proof.');
  const type = receiptType(file.buffer);
  if (!type) throw bad('The proof must be a PDF, JPG, PNG or WEBP file.');
  const e = who.employee;
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : undefined;
  if (idempotencyKey) {
    const same = await SiteExpense.findOne({ employee: e._id, idempotencyKey });
    if (same) return shapeExpense(same);
  }
  const proof = await saveReceipt(file, type);
  try {
    return shapeExpense(await SiteExpense.create({ code: newCode('EXP'), employee: e._id, employeeCode: e.employeeId || '', employeeName: e.fullName || '', brandId: e.brandId || '', brandName: e.brandName || '', date, category, amountPaise, note, proof, idempotencyKey }));
  } catch (err) {
    await removeReceipt(proof.key);
    throw err;
  }
};

export const listExpenses = async (who, query = {}) => {
  const range = monthRange(query.month, istDateString());
  const filter = { ...(who.employee ? { employee: who.employee._id } : brandFilter(who)), date: { $gte: range.from, $lte: range.to } };
  if (EXPENSE_CATEGORIES[query.category]) filter.category = query.category;
  if (['PENDING', 'APPROVED', 'REJECTED'].includes(query.status)) filter.status = query.status;
  const rows = await SiteExpense.find(filter).sort({ date: -1, createdAt: -1 }).limit(500).lean();
  const sum = (s) => rows.filter((r) => r.status === s).reduce((t, r) => t + r.amountPaise, 0);
  return { month: range.month, expenses: rows.map(shapeExpense), totals: { approvedPaise: sum('APPROVED'), pendingPaise: sum('PENDING'), rejectedPaise: sum('REJECTED') }, truncated: rows.length >= 500 };
};

export const loadExpense = async (who, id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new LogError(404, 'Expense not found.');
  const x = await SiteExpense.findOne({ _id: id, ...(who.employee ? { employee: who.employee._id } : brandFilter(who)) });
  if (!x) throw new LogError(404, 'Expense not found.');
  return x;
};

/** admin approves or rejects, once */
export const decideExpense = async (who, id, decision, reason) => {
  const x = await loadExpense(who, id);
  if (decision === 'REJECTED' && !text(reason, 300)) throw bad('Give a reason for rejecting.');
  const r = await SiteExpense.findOneAndUpdate({ _id: x._id, status: 'PENDING' }, { $set: { status: decision, decidedBy: who.actor, decidedAt: new Date(), rejectReason: decision === 'REJECTED' ? text(reason, 300) : '' } }, { new: true });
  if (!r) throw new LogError(409, 'This expense was already decided.');
  return shapeExpense(r);
};

/** the employee withdraws their own expense while it is still waiting */
export const withdrawExpense = async (who, id) => {
  const x = await loadExpense(who, id);
  const r = await SiteExpense.findOneAndDelete({ _id: x._id, status: 'PENDING' });
  if (!r) throw new LogError(409, 'Only an expense that is still waiting for approval can be removed.');
  await removeReceipt(r.proof?.key);
  return { id: String(r._id) };
};
