import mongoose from 'mongoose';
import Brand from '../models/Brand.model.js';
import Seller from '../models/Seller.model.js';
import { sellerScopeFilter } from '../middleware/scopeMiddleware.js';
import DungPurchase, { PAY_METHODS } from '../models/DungPurchase.model.js';
import { Farmer, GasReading, FarmerPayment, SiteExpense, BillHeader, ExpenseCategory, FARMER_TYPES, DEFAULT_CATEGORIES, DEFAULT_GAS_RATE_PAISE } from '../models/FarmerLog.model.js';
import FarmerOpeningBalance from '../models/FarmerOpeningBalance.model.js';
import BiogasSale from '../models/BiogasSale.model.js';
import PaymentAllocation from '../models/PaymentAllocation.model.js';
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
  if (who.employee) return { brandId: who.activeBrandId || who.employee.brandId || '__none__' };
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
  const brandId = who.activeBrandId || who.employee.brandId;
  if (!brandId) throw bad('Your account has no brand. Ask your admin.');
  const same = await Farmer.find({ brandId, nameKey: name.toLowerCase() }).lean();
  if (same.some((f) => !p.phone || !f.phone || f.phone === p.phone)) throw bad('A farmer with this name is already added. For a different person with the same name, enter both phone numbers.');
  const openingReadingMilli = takesGas(p) ? meter(body.openingReading, 'Present meter reading') : 0;
  const [brand, header, fallback] = await Promise.all([
    Brand.findOne({ brandId }).select('name').lean(),
    BillHeader.findOne({ brandId }).select('gasRatePaise').lean(),
    BillHeader.findOne({ brandId: GLOBAL_RATES_ID }).select('gasRatePaise').lean(),
  ]);
  const f = await Farmer.create({ ...p, brandId, brandName: brand?.name || who.employee.brandName || '', name, nameKey: name.toLowerCase(), openingReadingMilli, gasRatePaise: header?.gasRatePaise ?? fallback?.gasRatePaise ?? DEFAULT_GAS_RATE_PAISE, openingDuePaise: oldDue(body), createdBy: who.actor });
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

const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const validateMeterImage = (file) => {
  if (!file) return null;
  const type = receiptType(file.buffer);
  if (!type || !IMAGE_MIMES.includes(type.mime)) {
    throw bad('Upload a JPG, PNG or WEBP image of the meter.');
  }
  return type;
};

export const loadReading = async (who, id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new LogError(404, 'Reading not found.');
  const r = await GasReading.findOne({ _id: id, ...brandFilter(who) });
  if (!r) throw new LogError(404, 'Reading not found.');
  return r;
};

export const addReading = async (who, farmerId, body, file = null) => {
  const f = await loadFarmer(who, farmerId);
  if (!takesGas(f)) throw bad('This farmer does not take gas.');
  if (!f.active) throw bad('This farmer is stopped. Ask your admin.');
  const date = pastDate(body.date);
  const readingMilli = meter(body.reading, 'Meter reading');
  const last = await GasReading.findOne({ farmer: f._id, status: 'RECORDED' }).sort({ date: -1 }).lean();
  if (last && date <= last.date) throw bad(`A reading is already saved up to ${last.date}. Enter a later date, or cancel that reading first.`);
  const previousMilli = last ? last.readingMilli : f.openingReadingMilli;
  if (readingMilli < previousMilli) throw bad(`The reading cannot be less than the last one (${previousMilli / 1000}).`);
  const imgType = validateMeterImage(file);
  const proof = imgType ? await saveReceipt(file, imgType) : undefined;
  const unitsMilli = readingMilli - previousMilli;
  try {
    const r = await GasReading.create({ farmer: f._id, brandId: f.brandId, date, previousMilli, readingMilli, unitsMilli, ratePaise: f.gasRatePaise, amountPaise: mulDiv(unitsMilli, f.gasRatePaise, 1000), note: text(body.note, 300), ...(proof ? { proof } : {}), createdBy: who.actor });
    return { id: String(r._id), date, previous: previousMilli / 1000, reading: readingMilli / 1000, units: unitsMilli / 1000, amountPaise: r.amountPaise, proof: publicReceipt(r.proof) };
  } catch (err) {
    if (proof?.key) await removeReceipt(proof.key);
    throw err;
  }
};

/** how a payment was made, checked the same way everywhere */
const paymentDetails = (body) => {
  const method = String(body.method || 'CASH');
  if (!PAY_METHODS.includes(method)) throw bad('Choose how it was paid.');
  const reference = text(body.reference, 80);
  if ((method === 'UPI' || method === 'BANK_TRANSFER') && !reference) throw bad('Enter the transaction reference for the UPI / bank payment.');
  return { method, reference };
};

export const addPayment = async (who, farmerId, body) => {
  const f = await loadFarmer(who, farmerId);
  const direction = String(body.direction || '');
  if (!['TO_FARMER', 'FROM_FARMER'].includes(direction)) throw bad('Choose whether you paid the farmer or the farmer paid you.');
  const amountPaise = money(body.amount, 'Amount');
  const { method, reference } = paymentDetails(body);
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : undefined;
  const same = idempotencyKey ? await FarmerPayment.findOne({ farmer: f._id, idempotencyKey }).select('_id').lean() : null;
  if (same) return { duplicate: true, id: String(same._id) };
  const paid = await FarmerPayment.create({ code: newCode('FPY'), farmer: f._id, brandId: f.brandId, date: pastDate(body.date), direction, amountPaise, method, reference, note: text(body.note, 300), idempotencyKey, createdBy: who.actor });
  return { duplicate: false, id: String(paid._id) };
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

/** Permanently delete a farmer and their gas readings & payments (brand-scoped). */
export const deleteFarmer = async (who, id) => {
  const f = await loadFarmer(who, id);
  const [hasOpenings, hasSales, hasAllocs] = await Promise.all([
    FarmerOpeningBalance.exists({ farmer: f._id }),
    BiogasSale.exists({ farmer: f._id }),
    PaymentAllocation.exists({ farmer: f._id }),
  ]);
  if (hasOpenings || hasSales || hasAllocs) {
    throw new LogError(409, 'This farmer has opening balance, biogas sales, or allocated payment records and cannot be permanently deleted. Mark them inactive instead to preserve the audit trail.');
  }
  const readings = await GasReading.find({ farmer: f._id }).select('proof').lean();
  for (const r of readings) {
    if (r.proof?.key) await removeReceipt(r.proof.key).catch(() => {});
  }
  const [delReadings, delPayments] = await Promise.all([
    GasReading.deleteMany({ farmer: f._id }),
    FarmerPayment.deleteMany({ farmer: f._id }),
  ]);
  await f.deleteOne();
  return { deleted: { name: f.name, readings: delReadings.deletedCount || 0, payments: delPayments.deletedCount || 0 } };
};

/** Permanently delete a site expense and its stored proof files (brand-scoped). */
export const deleteExpense = async (who, id) => {
  const x = await loadExpense(who, id);
  for (const p of proofsOf(x)) {
    if (p?.key) await removeReceipt(p.key).catch(() => {});
  }
  await x.deleteOne();
  return { id: String(x._id) };
};
export const updateReading = async (who, id, body, file = null) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new LogError(404, 'Reading not found.');
  const e = await GasReading.findOne({ _id: id, ...brandFilter(who) });
  if (!e || e.status !== 'RECORDED') throw new LogError(404, 'Reading not found.');
  if (await GasReading.exists({ farmer: e.farmer, status: 'RECORDED', date: { $gt: e.date } })) {
    throw bad('Only the latest reading can be edited because later readings depend on it.');
  }
  const readingMilli = meter(body.reading, 'Meter reading');
  if (readingMilli < e.previousMilli) {
    throw bad(`The reading cannot be less than the previous one (${e.previousMilli / 1000}).`);
  }
  const newUnitsMilli = readingMilli - e.previousMilli;
  const newAmountPaise = mulDiv(newUnitsMilli, e.ratePaise, 1000);
  if ((e.paidPaise || 0) > newAmountPaise) {
    throw bad('Cannot lower this meter reading below the amount already allocated from payments. Cancel those payments first.');
  }
  if (!file) {
    throw bad('Upload a meter photo as proof when editing a reading.');
  }
  const imgType = validateMeterImage(file);
  const oldKey = e.proof?.key || '';
  const newProof = await saveReceipt(file, imgType);
  e.readingMilli = readingMilli;
  e.unitsMilli = readingMilli - e.previousMilli;
  e.amountPaise = mulDiv(e.unitsMilli, e.ratePaise, 1000);
  if (body.note !== undefined) e.note = text(body.note, 300);
  e.proof = newProof;
  if (typeof e.paidPaise === 'number' && e.paidPaise > 0) {
    e.balancePaise = Math.max(0, e.amountPaise - e.paidPaise);
    e.payStatus = e.balancePaise === 0 ? 'PAID' : 'PARTIAL';
  }
  try {
    await e.save();
  } catch (err) {
    if (newProof?.key) await removeReceipt(newProof.key);
    throw err;
  }
  if (oldKey) await removeReceipt(oldKey);
  return {
    id: String(e._id),
    date: e.date,
    previous: e.previousMilli / 1000,
    reading: e.readingMilli / 1000,
    units: e.unitsMilli / 1000,
    amountPaise: e.amountPaise,
    proof: publicReceipt(e.proof),
  };
};

export const cancelReading = async (who, id, reason) => {
  if (mongoose.Types.ObjectId.isValid(id)) {
    const r = await GasReading.findOne({ _id: id, ...brandFilter(who) }).select('paidPaise').lean();
    if (r && (r.paidPaise || 0) > 0) {
      throw new LogError(409, 'This meter reading has allocated payments. Cancel those payments first.');
    }
  }
  return cancelEntry(GasReading, who, id, reason, { latestOnly: true });
};

export const cancelPayment = async (who, id, reason) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new LogError(404, 'Entry not found.');
  const hasAllocs = await PaymentAllocation.exists({ paymentId: id, status: 'ACTIVE' });
  if (!hasAllocs) return cancelEntry(FarmerPayment, who, id, reason);

  const cleanReason = text(reason, 300);
  if (!cleanReason) throw bad('Give a reason for cancelling.');
  const { reverseAllocationsForPayment } = await import('./farmerLedgerService.js');

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const p = await FarmerPayment.findOne({ _id: id, ...brandFilter(who) }).session(session);
      if (!p) throw new LogError(404, 'Entry not found.');
      if (p.status === 'CANCELLED') throw new LogError(409, 'This entry is already cancelled.');
      if (who.employee && (p.createdBy?.id !== who.actor.id || istDateString(p.createdAt) !== istDateString())) {
        throw new LogError(403, 'You can cancel your own entry only on the day you saved it. Please ask your admin.');
      }
      const reversed = await reverseAllocationsForPayment(p, who.actor, cleanReason, session);
      p.status = 'CANCELLED';
      p.cancelReason = cleanReason;
      p.cancelledBy = who.actor;
      await p.save({ session });
      result = { id: String(p._id), reversedAllocations: reversed };
    });
    return result;
  } finally {
    await session.endSession();
  }
};

export const farmerSheet = async (who, id, month) => {
  const f = await loadFarmer(who, id);
  const range = monthRange(month, istDateString());
  const e = await entriesOf(f);
  const inMonth = (x) => x.date >= range.from && x.date <= range.to;
  const entry = (x, kind) => ({ id: String(x._id), kind, date: x.date, amountPaise: x.amountPaise, by: x.createdBy?.name || '', ...(kind === 'reading' ? { reading: x.readingMilli / 1000, units: x.unitsMilli / 1000, proof: publicReceipt(x.proof) } : { direction: x.direction, method: x.method, reference: x.reference }) });
  return {
    farmer: shapeFarmer(f), ...range, ...buildSheet({ from: range.from, to: range.to, carried: carriedOf(f), ...e }),
    entries: [...e.readings.filter(inMonth).map((x) => entry(x, 'reading')), ...e.payments.filter(inMonth).map((x) => entry(x, 'payment')),
      ...e.dung.flatMap((d) => (d.payments || []).filter((p) => !p.reversed && p.paidOn >= range.from && p.paidOn <= range.to).map((p) => ({ id: String(p._id), kind: 'dung', date: p.paidOn, amountPaise: p.amountPaise, by: p.by?.name || d.employeeName || '', method: p.method, reference: p.reference, code: d.code })))].sort((a, b) => b.date.localeCompare(a.date)),
  };
};

// ───────────── monthly biogas bill: every farmer of one brand on one page ─────────────

/** The one brand a bill is for: the employee's own, or the admin's selected / chosen brand. */
const billBrand = async (who, asked) => {
  const brandId = who.employee ? (who.activeBrandId || who.employee.brandId) : who.scope && !who.scope.isAll ? who.scope.brandId : String(asked || '');
  const brand = brandId && brandId !== 'ALL' ? await Brand.findOne({ brandId }).select('brandId name city state').lean() : null;
  if (!brand) throw bad('Choose the brand (site) for this report.');
  return brand;
};

const GLOBAL_RATES_ID = '__DEFAULT__';

export const getSiteRates = async (brandId) => {
  const [saved, fallback] = await Promise.all([
    brandId ? BillHeader.findOne({ brandId }).select('gasRatePaise dungRatePaise').lean() : null,
    BillHeader.findOne({ brandId: GLOBAL_RATES_ID }).select('gasRatePaise dungRatePaise').lean(),
  ]);
  return {
    gasRatePaise: saved?.gasRatePaise ?? fallback?.gasRatePaise ?? DEFAULT_GAS_RATE_PAISE,
    dungRatePaise: saved?.dungRatePaise ?? fallback?.dungRatePaise ?? 50,
  };
};

const headerOf = async (brand) => {
  const [saved, fallback] = await Promise.all([
    BillHeader.findOne({ brandId: brand.brandId }).lean(),
    BillHeader.findOne({ brandId: GLOBAL_RATES_ID }).select('gasRatePaise dungRatePaise').lean(),
  ]);
  return {
    heading: saved?.heading || brand.name,
    address: saved?.address || [brand.city && `District - ${brand.city}`, brand.state].filter(Boolean).join(' , '),
    gasRatePaise: saved?.gasRatePaise ?? fallback?.gasRatePaise ?? DEFAULT_GAS_RATE_PAISE,
    dungRatePaise: saved?.dungRatePaise ?? fallback?.dungRatePaise ?? 50,
  };
};

export const saveBillHeader = async (who, body) => {
  const applyToAllBrands = body.applyToAllBrands === true || body.applyToAllBrands === 'true';
  const applyToExisting = body.applyToExisting === true || body.applyToExisting === 'true';

  if (applyToAllBrands) {
    if (who.employee || (who.scope && !who.scope.isAll)) {
      throw new LogError(403, 'Switch to All Brands scope to set standard rates for all brands.');
    }
    const fallback = await BillHeader.findOne({ brandId: GLOBAL_RATES_ID }).select('gasRatePaise dungRatePaise').lean();
    const gasRatePaise = body.gasRate === undefined || body.gasRate === ''
      ? (fallback?.gasRatePaise ?? DEFAULT_GAS_RATE_PAISE)
      : money(body.gasRate, 'Biogas rate per unit');
    const dungRatePaise = body.dungRate === undefined || body.dungRate === ''
      ? (fallback?.dungRatePaise ?? 50)
      : money(body.dungRate, 'Dung rate per kg');

    const brands = await Brand.find({ status: 'Active' }).select('brandId').lean();
    const brandIds = brands.map((b) => b.brandId).filter(Boolean);
    const ops = [GLOBAL_RATES_ID, ...brandIds].map((id) => ({
      updateOne: {
        filter: { brandId: id },
        update: { $set: { gasRatePaise, dungRatePaise } },
        upsert: true,
      },
    }));
    if (ops.length) await BillHeader.bulkWrite(ops);

    let updatedFarmers = 0;
    if (applyToExisting && brandIds.length) {
      const res = await Farmer.updateMany(
        { brandId: { $in: brandIds }, active: true, type: { $in: ['GAS', 'BOTH'] } },
        { $set: { gasRatePaise } }
      );
      updatedFarmers = res.modifiedCount || 0;
    }
    return { gasRatePaise, dungRatePaise, updatedBrands: brandIds.length, updatedFarmers, allBrands: true };
  }

  const brand = await billBrand(who, body.brandId);
  const existing = await BillHeader.findOne({ brandId: brand.brandId }).lean();
  const fallback = existing ? null : await BillHeader.findOne({ brandId: GLOBAL_RATES_ID }).select('gasRatePaise dungRatePaise').lean();
  const gasRatePaise = body.gasRate === undefined || body.gasRate === ''
    ? (existing?.gasRatePaise ?? fallback?.gasRatePaise ?? DEFAULT_GAS_RATE_PAISE)
    : money(body.gasRate, 'Biogas rate per unit');
  const dungRatePaise = body.dungRate === undefined || body.dungRate === ''
    ? (existing?.dungRatePaise ?? fallback?.dungRatePaise ?? 50)
    : money(body.dungRate, 'Dung rate per kg');
  const set = { gasRatePaise, dungRatePaise };
  if (body.heading !== undefined) set.heading = text(body.heading, 200);
  if (body.address !== undefined) set.address = text(body.address, 200);
  await BillHeader.updateOne({ brandId: brand.brandId }, { $set: set }, { upsert: true });
  let updatedFarmers = 0;
  if (applyToExisting) {
    const res = await Farmer.updateMany(
      { brandId: brand.brandId, active: true, type: { $in: ['GAS', 'BOTH'] } },
      { $set: { gasRatePaise } }
    );
    updatedFarmers = res.modifiedCount || 0;
  }
  return { ...(await headerOf(brand)), updatedFarmers };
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
    const read = e.readings.filter((x) => x.date >= range.from && x.date <= range.to).pop();
    const isLatestRead = Boolean(read && !e.readings.some((x) => x.date > read.date));
    const canEditReading = Boolean(read && isLatestRead);
    rows.push({
      id: String(f._id),
      name: f.name,
      meterNo: f.meterNo || '',
      readingId: read ? String(read._id) : '',
      readingDate: read?.date || '',
      readingPrevious: read ? read.previousMilli / 1000 : null,
      readingRatePaise: read ? read.ratePaise : f.gasRatePaise,
      readingProof: publicReceipt(read?.proof),
      canEditReading,
      ...row,
      paymentDate: paid?.date || '',
      paymentMode: paid?.method || '',
    });
  }
  return { brandId: brand.brandId, brandName: brand.name, month: range.month, monthName: monthLabel(range.month).name, fy: monthLabel(range.month).fy, ...header, rows };
};

// ───────────── site expenses ─────────────

export const proofsOf = (x) => (x.proofs?.length ? [...x.proofs] : x.proof?.key ? [x.proof] : []);

// ── categories ──
const OTHER = 'OTHER'; // always offered: it is where the employee types their own message

/** all categories in menu order, "Other" last; the starting list is written the first time it is needed */
const allCategories = async () => {
  if (!(await ExpenseCategory.exists({}))) {
    await ExpenseCategory.bulkWrite(Object.entries(DEFAULT_CATEGORIES).map(([key, label], i) => ({
      updateOne: { filter: { key }, update: { $setOnInsert: { key, label, labelKey: label.toLowerCase(), active: true, order: key === OTHER ? 1e15 : i } }, upsert: true },
    })));
  }
  return ExpenseCategory.find().sort({ order: 1, createdAt: 1 }).lean();
};
const shapeCategory = (c) => ({ key: c.key, label: c.label, active: c.active, fixed: c.key === OTHER });
const labelsOf = async () => Object.fromEntries((await allCategories()).map((c) => [c.key, c.label]));

export const listCategories = async (who) => (await allCategories()).filter((c) => !who.employee || c.active).map(shapeCategory);

const categoryName = async (body, exceptKey) => {
  const label = text(body.label, 60);
  if (label.length < 2) throw bad('Enter the category name.');
  if (await ExpenseCategory.exists({ labelKey: label.toLowerCase(), key: { $ne: exceptKey || '' } })) throw bad('A category with this name already exists.');
  return label;
};

/** Super Admin only (the route checks it) */
export const createCategory = async (body) => {
  await allCategories();
  const label = await categoryName(body);
  const key = `C_${new mongoose.Types.ObjectId()}`;
  return shapeCategory(await ExpenseCategory.create({ key, label, labelKey: label.toLowerCase(), order: Date.now() }));
};

export const updateCategory = async (key, body) => {
  await allCategories();
  const c = await ExpenseCategory.findOne({ key: String(key) });
  if (!c) throw new LogError(404, 'Category not found.');
  if (c.key === OTHER) throw bad('"Other / Miscellaneous" cannot be changed.');
  if (body.label !== undefined) { c.label = await categoryName(body, c.key); c.labelKey = c.label.toLowerCase(); }
  if (body.active !== undefined) c.active = Boolean(body.active);
  await c.save();
  return shapeCategory(c);
};

export const shapeExpense = (x, labels = {}) => ({
  id: String(x._id), code: x.code, date: x.date, category: x.category, categoryLabel: labels[x.category] || DEFAULT_CATEGORIES[x.category] || x.category, amountPaise: x.amountPaise, note: x.note,
  sellerName: x.sellerName || '', status: x.status, rejectReason: x.rejectReason, decidedBy: x.decidedBy?.name || '', employeeName: x.employeeName, employeeCode: x.employeeCode, brandName: x.brandName,
  proofs: proofsOf(x).map(publicReceipt),
  payment: x.payment?.paidOn ? { code: x.payment.code, paidOn: x.payment.paidOn, method: x.payment.method, reference: x.payment.reference, by: x.payment.by?.name || '' } : null,
});

/** approved sellers of one brand, the same ones that brand's admin panel lists */
const sellersOf = async (brand) => {
  const sameCity = brand.city ? await Brand.countDocuments({ city: new RegExp(`^${escape(brand.city)}$`, 'i') }) : 0;
  return { $and: [sellerScopeFilter({ isAll: false, brandId: brand.brandId, brand, city: brand.city, legacyCityFallback: sameCity === 1 }), { status: 'approved' }] };
};
const activeBrand = (brandId) => Brand.findOne({ brandId: String(brandId || ''), status: 'Active' }).select('brandId name city').lean();

/** What the "Add expense" form offers: every active brand, and the chosen brand's sellers (names only). */
export const expenseOptions = async (who, query = {}) => {
  const brands = await Brand.find({ status: 'Active' }).select('brandId name city').sort({ name: 1 }).lean();
  const brand = query.brandId ? brands.find((b) => b.brandId === String(query.brandId)) : null;
  const sellers = brand ? await Seller.find(await sellersOf(brand)).select('businessName ownerName').sort({ businessName: 1 }).limit(1000).lean() : [];
  return {
    ownBrandId: who.activeBrandId || who.employee.brandId || '',
    brands: brands.map((b) => ({ brandId: b.brandId, name: b.name, city: b.city })),
    sellers: sellers.map((s) => ({ id: String(s._id), name: s.businessName || s.ownerName || 'Seller' })),
  };
};

export const createExpense = async (who, body, files = []) => {
  const category = String(body.category || '');
  const labels = await labelsOf();
  if (!(await ExpenseCategory.exists({ key: category, active: true }))) throw bad('Choose a category.');
  const amountPaise = money(body.amount, 'Amount');
  const note = text(body.note, 500);
  if (category === 'OTHER' && !note) throw bad('Write what the money was spent on.');
  const date = pastDate(body.date);
  if (!files.length) throw bad('Attach a photo or receipt as proof.');
  const types = files.map((f) => receiptType(f.buffer));
  if (types.some((t) => !t)) throw bad('Each proof must be a PDF, JPG, PNG or WEBP file.');
  const e = who.employee;
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : undefined;
  if (idempotencyKey) {
    const same = await SiteExpense.findOne({ employee: e._id, idempotencyKey });
    if (same) return shapeExpense(same, labels);
  }
  // the expense belongs to the chosen brand (its admin approves it); a seller must be one of that brand's
  const brand = await activeBrand(body.brandId || who.activeBrandId || e.brandId);
  if (!brand) throw bad('Choose the brand this expense is for.');
  let seller = null;
  if (body.sellerId) {
    seller = mongoose.Types.ObjectId.isValid(body.sellerId) ? await Seller.findOne({ $and: [{ _id: body.sellerId }, await sellersOf(brand)] }).select('businessName ownerName').lean() : null;
    if (!seller) throw bad('That seller does not belong to the chosen brand.');
  }
  // paying is optional: the expense can be saved unpaid and paid later
  const payment = body.payNow === 'yes' ? { code: newCode('INV'), paidOn: date, ...paymentDetails(body), by: who.actor, at: new Date() } : null;
  const proofs = [];
  try {
    for (let i = 0; i < files.length; i += 1) proofs.push(await saveReceipt(files[i], types[i]));
    return shapeExpense(await SiteExpense.create({ code: newCode('EXP'), employee: e._id, employeeCode: e.employeeId || '', employeeName: e.fullName || '', brandId: brand.brandId, brandName: brand.name, sellerId: seller?._id || null, sellerName: seller ? seller.businessName || seller.ownerName || 'Seller' : '', date, category, amountPaise, note, proofs, payment, idempotencyKey }), labels);
  } catch (err) {
    await Promise.all(proofs.map((p) => removeReceipt(p.key)));
    throw err;
  }
};

export const listExpenses = async (who, query = {}) => {
  const range = monthRange(query.month, istDateString());
  const filter = { ...(who.employee ? { employee: who.employee._id } : brandFilter(who)), date: { $gte: range.from, $lte: range.to } };
  if (query.category) filter.category = String(query.category).slice(0, 40);
  if (['PENDING', 'APPROVED', 'REJECTED'].includes(query.status)) filter.status = query.status;
  const rows = await SiteExpense.find(filter).sort({ date: -1, createdAt: -1 }).limit(500).lean();
  const sum = (s) => rows.filter((r) => r.status === s).reduce((t, r) => t + r.amountPaise, 0);
  return { month: range.month, expenses: await labelsOf().then((labels) => rows.map((r) => shapeExpense(r, labels))), totals: { approvedPaise: sum('APPROVED'), pendingPaise: sum('PENDING'), rejectedPaise: sum('REJECTED') }, truncated: rows.length >= 500 };
};

export const loadExpense = async (who, id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new LogError(404, 'Expense not found.');
  const x = await SiteExpense.findOne({ _id: id, ...(who.employee ? { employee: who.employee._id } : brandFilter(who)) });
  if (!x) throw new LogError(404, 'Expense not found.');
  return x;
};

/** the employee records paying an expense that was saved unpaid; once only */
export const payExpense = async (who, id, body) => {
  const x = await loadExpense(who, id);
  if (x.status === 'REJECTED') throw bad('This expense was rejected.');
  const paidOn = pastDate(body.date);
  const r = await SiteExpense.findOneAndUpdate({ _id: x._id, payment: null, status: { $ne: 'REJECTED' } }, { $set: { payment: { code: newCode('INV'), paidOn, ...paymentDetails(body), by: who.actor, at: new Date() } } }, { new: true });
  if (!r) throw new LogError(409, 'This expense is already paid.');
  return shapeExpense(r, await labelsOf());
};

// ───────────── invoices ─────────────

const companyOf = async (brandId) => {
  const b = await Brand.findOne({ brandId }).lean();
  return { name: b?.name || 'Savitri', address: [b?.address, b?.city, b?.state].filter(Boolean).join(', '), contact: b?.contact || '', email: b?.email || '', gst: b?.gst || '' };
};

export const expenseInvoice = async (who, id) => {
  const x = await loadExpense(who, id);
  if (!x.payment?.paidOn) throw new LogError(404, 'This expense is not paid yet, so it has no invoice.');
  const label = (await labelsOf())[x.category] || x.category;
  return {
    company: await companyOf(x.brandId), title: 'EXPENSE PAYMENT INVOICE', number: x.payment.code, date: x.payment.paidOn,
    partyLabel: 'Paid for', party: x.sellerName ? `Seller: ${x.sellerName}` : label,
    details: [['Category', label], ['Details', x.note], ['Expense no', x.code], ['Approval', x.status === 'APPROVED' ? 'Approved' : x.status === 'REJECTED' ? 'Rejected' : 'Waiting for approval']],
    amountPaise: x.amountPaise, method: x.payment.method, reference: x.payment.reference, by: x.payment.by?.name, cancelled: x.status === 'REJECTED',
  };
};

const farmerInvoiceData = async (farmer, p, extra) => ({
  company: await companyOf(farmer.brandId || extra.brandId), date: extra.date, party: [farmer.name, farmer.village, farmer.phone].filter(Boolean).join(', '),
  amountPaise: p.amountPaise, method: p.method, reference: p.reference, ...extra,
});
const dungInvoice = (d, p) => farmerInvoiceData({ ...d.farmer, brandId: d.brandId }, p, {
  title: 'DUNG PURCHASE PAYMENT INVOICE', number: p.code || `${d.code}-${String(p._id).slice(-4).toUpperCase()}`, date: p.paidOn, partyLabel: 'Paid to (farmer)',
  details: [['Purchase no', d.code], ['Purchase date', d.purchaseDate.split('-').reverse().join('-')], ['Dung', `${d.quantityMilli / 1000} ${d.unit.toLowerCase()} @ Rs. ${(d.ratePaise / 100).toFixed(2)}`], ['Purchase amount', `Rs. ${(d.amountPaise / 100).toFixed(2)}`]],
  by: p.by?.name || d.employeeName, cancelled: p.reversed || d.status === 'CANCELLED',
});

/** A payment on the farmer's account or against one of the farmer's dung entries. */
export const farmerInvoice = async (who, farmerId, paymentId) => {
  const f = await loadFarmer(who, farmerId);
  if (!mongoose.Types.ObjectId.isValid(paymentId)) throw new LogError(404, 'Payment not found.');
  const own = await FarmerPayment.findOne({ _id: paymentId, farmer: f._id }).lean();
  if (own) {
    const toFarmer = own.direction === 'TO_FARMER';
    return farmerInvoiceData(f, own, {
      title: toFarmer ? 'FARMER PAYMENT INVOICE' : 'PAYMENT RECEIPT (FROM FARMER)', number: own.code || String(own._id).slice(-8).toUpperCase(), date: own.date,
      partyLabel: toFarmer ? 'Paid to (farmer)' : 'Received from (farmer)', details: own.note ? [['Note', own.note]] : [], by: own.createdBy?.name, cancelled: own.status === 'CANCELLED',
    });
  }
  const d = (await dungOf(f)).find((x) => (x.payments || []).some((p) => String(p._id) === paymentId));
  if (!d) throw new LogError(404, 'Payment not found.');
  return dungInvoice(d, d.payments.find((p) => String(p._id) === paymentId));
};

/** From the employee's own dung entry. */
export const dungEntryInvoice = async (who, purchaseId, paymentId) => {
  const d = mongoose.Types.ObjectId.isValid(purchaseId) ? await DungPurchase.findOne({ _id: purchaseId, employee: who.employee._id }).lean() : null;
  const p = d?.payments?.find((x) => String(x._id) === String(paymentId));
  if (!p) throw new LogError(404, 'Payment not found.');
  return dungInvoice(d, p);
};

/** admin approves or rejects, once */
export const decideExpense = async (who, id, decision, reason) => {
  const x = await loadExpense(who, id);
  if (decision === 'REJECTED' && !text(reason, 300)) throw bad('Give a reason for rejecting.');
  const r = await SiteExpense.findOneAndUpdate({ _id: x._id, status: 'PENDING' }, { $set: { status: decision, decidedBy: who.actor, decidedAt: new Date(), rejectReason: decision === 'REJECTED' ? text(reason, 300) : '' } }, { new: true });
  if (!r) throw new LogError(409, 'This expense was already decided.');
  return shapeExpense(r, await labelsOf());
};

/** the employee withdraws their own expense while it is still waiting */
export const withdrawExpense = async (who, id) => {
  const x = await loadExpense(who, id);
  const r = await SiteExpense.findOneAndDelete({ _id: x._id, status: 'PENDING', payment: null });
  if (!r) throw new LogError(409, 'Only an unpaid expense that is still waiting for approval can be removed.');
  await Promise.all(proofsOf(r).map((p) => removeReceipt(p.key)));
  return { id: String(r._id) };
};
