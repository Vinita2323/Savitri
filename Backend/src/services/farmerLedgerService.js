import mongoose from 'mongoose';
import Brand from '../models/Brand.model.js';
import DungPurchase, { PAY_METHODS } from '../models/DungPurchase.model.js';
import { Farmer, GasReading, FarmerPayment } from '../models/FarmerLog.model.js';
import FarmerOpeningBalance, { OPENING_TYPES } from '../models/FarmerOpeningBalance.model.js';
import BiogasSale, { BIOGAS_SALE_UNITS } from '../models/BiogasSale.model.js';
import PaymentAllocation, { ALLOCATION_MODES } from '../models/PaymentAllocation.model.js';
import { MoneyError, mulDiv, toPaise } from '../utils/payrollMoney.js';
import { istDateString, isValidDateString } from './employeeCore.js';
import { newCode } from './payrollSalary.js';
import { publicReceipt, receiptType, saveReceipt, removeReceipt } from '../utils/paymentReceipts.js';
import { LogError } from './farmerLogService.js';

const bad = (m) => new LogError(400, m);
const conflict = (m) => new LogError(409, m);
const notFound = (m) => new LogError(404, m);
const text = (v, max = 300) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const escape = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const money = (v, label, { allowZero = false } = {}) => {
  try {
    return toPaise(v, { allowZero, max: 100000000 });
  } catch (e) {
    if (e instanceof MoneyError) throw bad(`${label}: ${e.message}`);
    throw e;
  }
};

const qtyMilli = (v, label, { allowZero = false } = {}) => {
  const s = String(v ?? '').replace(/[,\s]/g, '');
  if (s === '' && allowZero) return 0;
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(s)) throw bad(`${label}: enter a valid number (at most 3 decimals).`);
  const [w, f = ''] = s.split('.');
  const val = Number(w) * 1000 + Number(f.padEnd(3, '0'));
  if (!allowZero && val <= 0) throw bad(`${label}: must be greater than zero.`);
  return val;
};

const validDate = (v, label, { allowEmpty = false, allowFuture = false } = {}) => {
  const s = String(v ?? '').trim();
  if (!s) {
    if (allowEmpty) return '';
    return istDateString();
  }
  if (!isValidDateString(s)) throw bad(`${label}: enter a valid date (YYYY-MM-DD).`);
  if (!allowFuture && s > istDateString()) throw bad(`${label}: date cannot be in the future.`);
  return s;
};

const calcPayStatus = (totalPaise, settledPaise) => {
  if (settledPaise <= 0) return 'UNPAID';
  if (settledPaise >= totalPaise) return 'PAID';
  return 'PARTIAL';
};

const fmtRs = (paise) => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const paymentDetails = (body, { allowCredit = false } = {}) => {
  const method = String(body.method || body.paymentMethod || 'CASH').toUpperCase();
  const allowed = allowCredit ? [...PAY_METHODS, 'CREDIT'] : PAY_METHODS;
  if (!allowed.includes(method)) throw bad('Choose a valid payment method.');
  const reference = text(body.reference, 80);
  if ((method === 'UPI' || method === 'BANK_TRANSFER') && !reference && !body.skipRefCheck) {
    throw bad('Enter the transaction reference for the UPI / bank payment.');
  }
  return { method, reference };
};

const validateProof = (file) => {
  if (!file) return null;
  const type = receiptType(file.buffer);
  if (!type) throw bad('Upload a PDF, JPG, PNG or WEBP file as proof.');
  return type;
};

/** Brand scope matching farmerLogService.js */
const brandFilter = (who) => {
  if (who.employee) return { brandId: who.activeBrandId || who.employee.brandId || '__none__' };
  return who.scope && !who.scope.isAll ? { brandId: who.scope.brandId } : {};
};

const loadFarmer = async (who, id, session = null) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw notFound('Farmer not found.');
  const q = Farmer.findOne({ _id: id, ...brandFilter(who) });
  if (session) q.session(session);
  const f = await q;
  if (!f) throw notFound('Farmer not found.');
  return f;
};

/** Match DungPurchase rows belonging to a Farmer (by farmerRef or legacy name+phone in the same brand). */
const dungQueryForFarmer = (f) => ({
  brandId: f.brandId,
  status: 'RECORDED',
  $or: [
    { farmerRef: f._id },
    {
      farmerRef: null,
      'farmer.name': new RegExp(`^${escape(f.name)}$`, 'i'),
      ...(f.phone ? { 'farmer.phone': { $in: [f.phone, ''] } } : {}),
    },
  ],
});

/** Effective unpaid balance for a GasReading (legacy rows have balancePaise: null). */
export const readingEffectiveBalance = (r) => {
  if (typeof r.balancePaise === 'number' && Number.isInteger(r.balancePaise)) {
    return Math.max(0, r.balancePaise);
  }
  return Math.max(0, (r.amountPaise || 0) - (r.paidPaise || 0));
};

const shapeOpening = (o) => ({
  id: String(o._id),
  code: o.code,
  farmerId: String(o.farmer),
  brandId: o.brandId,
  type: o.type,
  direction: o.type === 'DUNG_PURCHASE' ? 'PAYABLE' : 'RECEIVABLE',
  amountPaise: o.amountPaise,
  paidPaise: o.paidPaise || 0,
  balancePaise: o.balancePaise,
  payStatus: o.payStatus,
  entryDate: o.entryDate,
  dueDate: o.dueDate || '',
  remarks: o.remarks || '',
  proof: publicReceipt(o.proof),
  isLegacyConversion: Boolean(o.isLegacyConversion),
  legacySourcePaise: o.legacySourcePaise || 0,
  status: o.status,
  adjustments: (o.adjustments || []).map((a) => ({
    at: a.at,
    previousAmountPaise: a.previousAmountPaise,
    newAmountPaise: a.newAmountPaise,
    deltaPaise: a.deltaPaise,
    reason: a.reason,
    by: a.by?.name || '',
  })),
  createdBy: o.createdBy?.name || '',
  createdAt: o.createdAt,
});

const shapeSale = (s) => ({
  id: String(s._id),
  code: s.code,
  farmerId: String(s.farmer),
  farmerName: s.farmerSnapshot?.name || '',
  farmerPhone: s.farmerSnapshot?.phone || '',
  farmerVillage: s.farmerSnapshot?.village || '',
  brandId: s.brandId,
  brandName: s.brandName || '',
  saleDate: s.saleDate,
  dueDate: s.dueDate || '',
  quantity: (s.quantityMilli || 0) / 1000,
  unit: s.unit || '',
  ratePaise: s.ratePaise || 0,
  amountPaise: s.amountPaise,
  receivedPaise: s.receivedPaise || 0,
  balancePaise: s.balancePaise,
  payStatus: s.payStatus,
  paymentMethod: s.paymentMethod || '',
  remarks: s.remarks || '',
  proof: publicReceipt(s.proof),
  status: s.status,
  cancelReason: s.cancelReason || '',
  createdBy: s.createdBy?.name || '',
  createdAt: s.createdAt,
});

/** Sort FIFO: oldest due date (falling back to entry/transaction date), then createdAt, then _id. */
const sortFifo = (entries) =>
  [...entries].sort((a, b) => {
    const dCmp = String(a.dueDateUsed || '').localeCompare(String(b.dueDateUsed || ''));
    if (dCmp !== 0) return dCmp;
    const tCmp = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
    if (tCmp !== 0) return tCmp;
    return String(a.targetId).localeCompare(String(b.targetId));
  });

/** Fetch all unpaid/partial entries for a farmer, separated into payables and receivables and FIFO-ordered. */
export const getOutstandingSummaryForFarmer = async (f, session = null) => {
  const opt = (q) => (session ? q.session(session) : q);

  const [openings, dungs, sales, readings] = await Promise.all([
    opt(FarmerOpeningBalance.find({ farmer: f._id, status: { $in: ['RECORDED', 'ADJUSTED'] }, balancePaise: { $gt: 0 } })).lean(),
    opt(DungPurchase.find({ ...dungQueryForFarmer(f), balancePaise: { $gt: 0 } })).lean(),
    opt(BiogasSale.find({ farmer: f._id, status: 'RECORDED', balancePaise: { $gt: 0 } })).lean(),
    opt(GasReading.find({ farmer: f._id, status: 'RECORDED' })).lean(),
  ]);

  const openingDungEntries = openings
    .filter((o) => o.type === 'DUNG_PURCHASE')
    .map((o) => ({
      targetKind: 'OPENING_DUNG',
      targetId: o._id,
      targetCode: o.code,
      label: `Previous dung dues (${o.code})`,
      isOpening: true,
      category: 'DUNG',
      entryDate: o.entryDate,
      dueDate: o.dueDate || '',
      dueDateUsed: o.dueDate || o.entryDate,
      originalPaise: o.amountPaise,
      balancePaise: o.balancePaise,
      createdAt: o.createdAt,
    }));

  const openingBiogasEntries = openings
    .filter((o) => o.type === 'BIOGAS_SALE')
    .map((o) => ({
      targetKind: 'OPENING_BIOGAS',
      targetId: o._id,
      targetCode: o.code,
      label: `Previous biogas dues (${o.code})`,
      isOpening: true,
      category: 'BIOGAS',
      entryDate: o.entryDate,
      dueDate: o.dueDate || '',
      dueDateUsed: o.dueDate || o.entryDate,
      originalPaise: o.amountPaise,
      balancePaise: o.balancePaise,
      createdAt: o.createdAt,
    }));

  const currentDungEntries = dungs.map((d) => ({
    targetKind: 'DUNG_PURCHASE',
    targetId: d._id,
    targetCode: d.code,
    label: `Dung purchase (${d.code})`,
    isOpening: false,
    category: 'DUNG',
    entryDate: d.purchaseDate,
    dueDate: d.dueDate || '',
    dueDateUsed: d.dueDate || d.purchaseDate,
    originalPaise: d.amountPaise,
    balancePaise: d.balancePaise,
    createdAt: d.createdAt,
  }));

  const currentBiogasSaleEntries = sales.map((s) => ({
    targetKind: 'BIOGAS_SALE',
    targetId: s._id,
    targetCode: s.code,
    label: `Biogas sale (${s.code})`,
    isOpening: false,
    category: 'BIOGAS',
    entryDate: s.saleDate,
    dueDate: s.dueDate || '',
    dueDateUsed: s.dueDate || s.saleDate,
    originalPaise: s.amountPaise,
    balancePaise: s.balancePaise,
    createdAt: s.createdAt,
  }));

  const currentReadingEntries = readings
    .map((r) => ({ r, bal: readingEffectiveBalance(r) }))
    .filter(({ bal }) => bal > 0)
    .map(({ r, bal }) => ({
      targetKind: 'GAS_READING',
      targetId: r._id,
      targetCode: `MTR-${r.date}`,
      label: `Biogas meter reading (${r.date})`,
      isOpening: false,
      category: 'BIOGAS',
      entryDate: r.date,
      dueDate: r.dueDate || '',
      dueDateUsed: r.dueDate || r.date,
      originalPaise: r.amountPaise,
      balancePaise: bal,
      createdAt: r.createdAt,
    }));

  const sum = (arr) => arr.reduce((t, x) => t + (x.balancePaise || 0), 0);

  const previousDungOutstandingPaise = sum(openingDungEntries);
  const previousBiogasOutstandingPaise = sum(openingBiogasEntries);
  const currentDungOutstandingPaise = sum(currentDungEntries);
  const currentBiogasOutstandingPaise = sum(currentBiogasSaleEntries) + sum(currentReadingEntries);

  const dungEntries = sortFifo([...openingDungEntries, ...currentDungEntries]);
  const biogasEntries = sortFifo([...openingBiogasEntries, ...currentBiogasSaleEntries, ...currentReadingEntries]);
  const combinedEntries = sortFifo([...dungEntries, ...biogasEntries]);

  return {
    previousDungOutstandingPaise,
    previousBiogasOutstandingPaise,
    currentDungOutstandingPaise,
    currentBiogasOutstandingPaise,
    totalDungOutstandingPaise: previousDungOutstandingPaise + currentDungOutstandingPaise,
    totalBiogasOutstandingPaise: previousBiogasOutstandingPaise + currentBiogasOutstandingPaise,
    totalCombinedOutstandingPaise:
      previousDungOutstandingPaise + currentDungOutstandingPaise + previousBiogasOutstandingPaise + currentBiogasOutstandingPaise,
    dungEntries,
    biogasEntries,
    combinedEntries,
  };
};

const entriesForMode = (summary, mode) => {
  if (mode === 'DUNG_PAYABLE') return { entries: summary.dungEntries, totalEligiblePaise: summary.totalDungOutstandingPaise };
  if (mode === 'BIOGAS_RECEIVABLE') return { entries: summary.biogasEntries, totalEligiblePaise: summary.totalBiogasOutstandingPaise };
  return { entries: summary.combinedEntries, totalEligiblePaise: summary.totalCombinedOutstandingPaise };
};

/** Pure FIFO allocator: returns proposed allocations without modifying DB. */
export const computeFifoPlan = (entries, amountPaise) => {
  let remaining = amountPaise;
  const allocations = [];
  for (const e of entries) {
    if (remaining <= 0) break;
    if (e.balancePaise <= 0) continue;
    const take = Math.min(remaining, e.balancePaise);
    allocations.push({
      targetKind: e.targetKind,
      targetId: String(e.targetId),
      targetCode: e.targetCode,
      label: e.label,
      category: e.category,
      isOpening: e.isOpening,
      entryDate: e.entryDate,
      dueDateUsed: e.dueDateUsed,
      previousBalancePaise: e.balancePaise,
      amountPaise: take,
      newBalancePaise: e.balancePaise - take,
    });
    remaining -= take;
  }
  return { allocations, unallocatedPaise: remaining };
};

/** Run a callback inside a MongoDB ACID transaction, retrying transient conflicts briefly. */
const withTxn = async (fn) => {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    }, {
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
    });
    return result;
  } catch (err) {
    if (err instanceof LogError) throw err;
    if (err?.code === 11000) throw err;
    if (err?.hasErrorLabel?.('TransientTransactionError') || err?.code === 112) {
      throw conflict('Another payment update happened at the same time. Please retry.');
    }
    throw err;
  } finally {
    await session.endSession();
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// OPENING BALANCES / PREVIOUS DUES
// ═══════════════════════════════════════════════════════════════════════════

export const listOpeningBalances = async (who, farmerId) => {
  const f = await loadFarmer(who, farmerId);
  const rows = await FarmerOpeningBalance.find({ farmer: f._id }).sort({ entryDate: -1, createdAt: -1 }).lean();
  const legacyRecord = rows.find((r) => r.isLegacyConversion) || null;
  return {
    farmerId: String(f._id),
    legacyOpeningDuePaise: f.openingDuePaise || 0,
    legacyOpeningConverted: Boolean(legacyRecord),
    legacyOpeningRecord: legacyRecord ? shapeOpening(legacyRecord) : null,
    openingBalances: rows.map(shapeOpening),
  };
};

export const createOpeningBalance = async (who, farmerId, body, file = null) => {
  const f = await loadFarmer(who, farmerId);
  const type = String(body.type || '').toUpperCase();
  if (!OPENING_TYPES.includes(type)) throw bad('Choose opening balance type: Dung Purchase or Biogas Sales.');
  const amountPaise = money(body.amount, 'Previous outstanding amount');
  const entryDate = validDate(body.entryDate, 'Entry date');
  const dueDate = validDate(body.dueDate, 'Original due date', { allowEmpty: true, allowFuture: true });
  const remarks = text(body.remarks, 500);
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : undefined;

  if (idempotencyKey) {
    const existing = await FarmerOpeningBalance.findOne({ farmer: f._id, idempotencyKey }).lean();
    if (existing) return { duplicate: true, openingBalance: shapeOpening(existing) };
  }

  // Prevent accidental duplicate opening balance entries unless user explicitly confirms
  const confirmDuplicate = body.confirmDuplicate === true || body.confirmDuplicate === 'true';
  if (!confirmDuplicate) {
    const dupe = await FarmerOpeningBalance.findOne({
      farmer: f._id,
      type,
      amountPaise,
      entryDate,
      status: { $in: ['RECORDED', 'ADJUSTED'] },
    }).lean();
    if (dupe) {
      throw conflict(`A similar ${type === 'DUNG_PURCHASE' ? 'Dung' : 'Biogas'} opening balance of ${fmtRs(amountPaise)} on ${entryDate} already exists (${dupe.code}). Confirm to add another.`);
    }
  }

  const proofType = validateProof(file);
  const proof = proofType ? await saveReceipt(file, proofType) : undefined;
  try {
    const doc = await FarmerOpeningBalance.create({
      code: newCode('OPN'),
      farmer: f._id,
      brandId: f.brandId,
      type,
      amountPaise,
      paidPaise: 0,
      balancePaise: amountPaise,
      payStatus: 'UNPAID',
      entryDate,
      dueDate,
      remarks,
      ...(proof ? { proof } : {}),
      isLegacyConversion: false,
      legacySourcePaise: 0,
      status: 'RECORDED',
      idempotencyKey,
      createdBy: who.actor,
    });
    return { duplicate: false, openingBalance: shapeOpening(doc) };
  } catch (err) {
    if (proof?.key) await removeReceipt(proof.key);
    throw err;
  }
};

/** Manually convert Farmer.openingDuePaise into a typed FarmerOpeningBalance without modifying Farmer.openingDuePaise. */
export const convertLegacyOpeningBalance = async (who, farmerId, body = {}) => {
  const type = String(body.type || '').toUpperCase();
  if (!OPENING_TYPES.includes(type)) {
    throw bad('Select whether the legacy opening balance belongs to Dung Purchase or Biogas Sales.');
  }
  const entryDate = validDate(body.entryDate, 'Entry date');
  const dueDate = validDate(body.dueDate, 'Original due date', { allowEmpty: true, allowFuture: true });
  const remarks = text(body.remarks, 500) || `Converted from Legacy Opening Balance (${type === 'DUNG_PURCHASE' ? 'Dung Payable' : 'Biogas Receivable'})`;

  return withTxn(async (session) => {
    const f = await loadFarmer(who, farmerId, session);
    const legacy = f.openingDuePaise || 0;
    if (legacy === 0) throw bad('This farmer has no legacy opening balance to convert.');

    const existing = await FarmerOpeningBalance.findOne({ farmer: f._id, isLegacyConversion: true }).session(session).lean();
    if (existing) {
      throw conflict(`Legacy opening balance has already been converted (${existing.code}).`);
    }

    const amountPaise = Math.abs(legacy);
    try {
      const [doc] = await FarmerOpeningBalance.create(
        [
          {
            code: newCode('OPN'),
            farmer: f._id,
            brandId: f.brandId,
            type,
            amountPaise,
            paidPaise: 0,
            balancePaise: amountPaise,
            payStatus: 'UNPAID',
            entryDate,
            dueDate,
            remarks,
            isLegacyConversion: true,
            legacySourcePaise: legacy, // snapshot only — Farmer.openingDuePaise remains untouched
            status: 'RECORDED',
            createdBy: who.actor,
          },
        ],
        { session }
      );
      return { openingBalance: shapeOpening(doc), legacyOpeningDuePaise: legacy };
    } catch (err) {
      if (err?.code === 11000) {
        throw conflict('Legacy opening balance has already been converted.');
      }
      throw err;
    }
  });
};

/** Auditable adjustment of an opening balance (never silently overwrites; cannot drop below already paid amount). */
export const adjustOpeningBalance = async (who, id, body = {}) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw notFound('Opening balance entry not found.');
  const reason = text(body.reason, 300);
  if (!reason) throw bad('Provide a reason for adjusting this opening balance.');
  const newAmountPaise = money(body.amount, 'Adjusted amount', { allowZero: true });

  return withTxn(async (session) => {
    const doc = await FarmerOpeningBalance.findOne({ _id: id, ...brandFilter(who) }).session(session);
    if (!doc) throw notFound('Opening balance entry not found.');
    if (doc.status === 'VOIDED') throw conflict('Cannot adjust a voided opening balance.');
    if (newAmountPaise < (doc.paidPaise || 0)) {
      throw bad(`Adjusted amount cannot be less than the already settled amount (${fmtRs(doc.paidPaise)}).`);
    }

    const previousAmountPaise = doc.amountPaise;
    const deltaPaise = newAmountPaise - previousAmountPaise;
    if (deltaPaise === 0) throw bad('New amount is the same as the current amount.');

    doc.adjustments.push({
      at: new Date(),
      previousAmountPaise,
      newAmountPaise,
      deltaPaise,
      reason,
      by: who.actor,
    });

    if (newAmountPaise === 0 && (doc.paidPaise || 0) === 0) {
      doc.status = 'VOIDED';
      doc.balancePaise = 0;
      doc.payStatus = 'PAID';
    } else {
      doc.amountPaise = newAmountPaise;
      doc.balancePaise = newAmountPaise - (doc.paidPaise || 0);
      doc.payStatus = calcPayStatus(newAmountPaise, doc.paidPaise || 0);
      doc.status = 'ADJUSTED';
    }

    if (body.dueDate !== undefined) {
      doc.dueDate = validDate(body.dueDate, 'Original due date', { allowEmpty: true, allowFuture: true });
    }
    if (body.remarks !== undefined) doc.remarks = text(body.remarks, 500);

    await doc.save({ session });
    return { openingBalance: shapeOpening(doc) };
  });
};

export const loadOpeningProof = async (who, id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw notFound('Opening balance entry not found.');
  const doc = await FarmerOpeningBalance.findOne({ _id: id, ...brandFilter(who) }).lean();
  if (!doc) throw notFound('Opening balance entry not found.');
  return doc;
};

// ═══════════════════════════════════════════════════════════════════════════
// BIOGAS SALES (SEPARATE RECEIVABLE TRANSACTIONS)
// ═══════════════════════════════════════════════════════════════════════════

export const listBiogasSales = async (who, query = {}) => {
  const filter = { ...brandFilter(who) };
  if (query.farmerId) {
    if (!mongoose.Types.ObjectId.isValid(query.farmerId)) throw bad('Invalid farmer filter.');
    filter.farmer = new mongoose.Types.ObjectId(query.farmerId);
  }
  if (query.status && ['RECORDED', 'CANCELLED'].includes(String(query.status).toUpperCase())) {
    filter.status = String(query.status).toUpperCase();
  }
  if (query.payStatus && ['PAID', 'PARTIAL', 'UNPAID'].includes(String(query.payStatus).toUpperCase())) {
    filter.payStatus = String(query.payStatus).toUpperCase();
  }
  if (query.from || query.to) {
    filter.saleDate = {};
    if (query.from && isValidDateString(query.from)) filter.saleDate.$gte = query.from;
    if (query.to && isValidDateString(query.to)) filter.saleDate.$lte = query.to;
    if (!Object.keys(filter.saleDate).length) delete filter.saleDate;
  }

  const rows = await BiogasSale.find(filter).sort({ saleDate: -1, createdAt: -1 }).limit(300).lean();
  const active = rows.filter((r) => r.status === 'RECORDED');
  return {
    sales: rows.map(shapeSale),
    totals: {
      count: active.length,
      amountPaise: active.reduce((s, r) => s + r.amountPaise, 0),
      receivedPaise: active.reduce((s, r) => s + (r.receivedPaise || 0), 0),
      balancePaise: active.reduce((s, r) => s + r.balancePaise, 0),
    },
  };
};

export const createBiogasSale = async (who, body, file = null) => {
  const farmerId = body.farmerId;
  if (!farmerId) throw bad('Select a farmer / customer.');
  const saleDate = validDate(body.saleDate, 'Sale date');
  const dueDate = validDate(body.dueDate, 'Due date', { allowEmpty: true, allowFuture: true });
  const unit = String(body.unit || 'UNIT').toUpperCase();
  if (!BIOGAS_SALE_UNITS.includes(unit)) throw bad('Select a valid biogas unit.');

  const qMilli = body.quantity !== undefined && String(body.quantity).trim() !== ''
    ? qtyMilli(body.quantity, 'Quantity', { allowZero: true })
    : 0;
  const rPaise = body.rate !== undefined && String(body.rate).trim() !== ''
    ? money(body.rate, 'Rate', { allowZero: true })
    : 0;

  let amountPaise;
  if (body.amount !== undefined && String(body.amount).trim() !== '') {
    amountPaise = money(body.amount, 'Total sale amount');
  } else if (qMilli > 0 && rPaise > 0) {
    amountPaise = mulDiv(qMilli, rPaise, 1000);
    if (amountPaise <= 0) throw bad('Total sale amount must be greater than zero.');
  } else {
    throw bad('Enter quantity & rate, or a total sale amount.');
  }

  const receivedNowPaise = body.amountReceived !== undefined && String(body.amountReceived).trim() !== ''
    ? money(body.amountReceived, 'Amount received', { allowZero: true })
    : 0;
  if (receivedNowPaise > amountPaise) {
    throw bad('Amount received at sale creation cannot exceed the sale amount. Use Payment Collection to settle previous dues together.');
  }

  const { method, reference } = receivedNowPaise > 0
    ? paymentDetails({ method: body.paymentMethod || 'CASH', reference: body.reference })
    : { method: String(body.paymentMethod || 'CREDIT').toUpperCase(), reference: '' };

  const remarks = text(body.remarks, 500);
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : undefined;
  const proofType = validateProof(file);
  const proof = proofType ? await saveReceipt(file, proofType) : undefined;

  try {
    return await withTxn(async (session) => {
      const f = await loadFarmer(who, farmerId, session);
      if (idempotencyKey) {
        const dup = await BiogasSale.findOne({ farmer: f._id, idempotencyKey }).session(session).lean();
        if (dup) {
          if (proof?.key) await removeReceipt(proof.key);
          return { duplicate: true, sale: shapeSale(dup) };
        }
      }

      const brand = await Brand.findOne({ brandId: f.brandId }).select('name').session(session).lean();
      const balPaise = amountPaise - receivedNowPaise;
      const payStatus = calcPayStatus(amountPaise, receivedNowPaise);
      const saleCode = newCode('BGS');

      const [sale] = await BiogasSale.create(
        [
          {
            code: saleCode,
            farmer: f._id,
            farmerSnapshot: { name: f.name, phone: f.phone || '', village: f.village || '' },
            brandId: f.brandId,
            brandName: brand?.name || f.brandName || '',
            saleDate,
            dueDate,
            quantityMilli: qMilli,
            unit,
            ratePaise: rPaise,
            amountPaise,
            receivedPaise: receivedNowPaise,
            balancePaise: balPaise,
            payStatus,
            paymentMethod: receivedNowPaise > 0 ? method : 'CREDIT',
            remarks,
            ...(proof ? { proof } : {}),
            status: 'RECORDED',
            createdBy: who.actor,
            history: [{ at: new Date(), action: 'CREATED', by: who.actor.name, note: `Recorded ${fmtRs(amountPaise)}${receivedNowPaise > 0 ? `, received ${fmtRs(receivedNowPaise)}` : ''}` }],
            idempotencyKey,
          },
        ],
        { session }
      );

      // Record immediate receipt as a FarmerPayment + PaymentAllocation so accounting stays completely unified
      let paymentDoc = null;
      if (receivedNowPaise > 0) {
        const payCode = newCode('FPY');
        const [pay] = await FarmerPayment.create(
          [
            {
              code: payCode,
              farmer: f._id,
              brandId: f.brandId,
              date: saleDate,
              direction: 'FROM_FARMER',
              mode: 'BIOGAS_RECEIVABLE',
              amountPaise: receivedNowPaise,
              method,
              reference,
              note: remarks || `Received against biogas sale ${saleCode}`,
              ...(proof ? { proof } : {}),
              allocationsSummary: [{ targetKind: 'BIOGAS_SALE', targetId: sale._id, targetCode: saleCode, amountPaise: receivedNowPaise }],
              status: 'RECORDED',
              createdBy: who.actor,
            },
          ],
          { session }
        );
        paymentDoc = pay;

        await PaymentAllocation.create(
          [
            {
              paymentId: pay._id,
              paymentCode: payCode,
              farmer: f._id,
              brandId: f.brandId,
              direction: 'FROM_FARMER',
              mode: 'BIOGAS_RECEIVABLE',
              targetKind: 'BIOGAS_SALE',
              targetId: sale._id,
              targetCode: saleCode,
              amountPaise: receivedNowPaise,
              previousBalancePaise: amountPaise,
              newBalancePaise: balPaise,
              dueDateUsed: dueDate || saleDate,
              allocatedAt: new Date(),
              status: 'ACTIVE',
            },
          ],
          { session }
        );
      }

      return { duplicate: false, sale: shapeSale(sale), paymentId: paymentDoc ? String(paymentDoc._id) : null };
    });
  } catch (err) {
    if (proof?.key) await removeReceipt(proof.key);
    throw err;
  }
};

export const cancelBiogasSale = async (who, id, reason) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw notFound('Biogas sale not found.');
  const cleanReason = text(reason, 300);
  if (!cleanReason) throw bad('Provide a reason for cancelling this biogas sale.');

  return withTxn(async (session) => {
    const sale = await BiogasSale.findOne({ _id: id, ...brandFilter(who) }).session(session);
    if (!sale) throw notFound('Biogas sale not found.');
    if (sale.status === 'CANCELLED') throw conflict('This biogas sale is already cancelled.');

    const activeAllocs = await PaymentAllocation.find({
      targetKind: 'BIOGAS_SALE',
      targetId: sale._id,
      status: 'ACTIVE',
    })
      .session(session)
      .lean();
    if (activeAllocs.length > 0) {
      throw conflict('Cannot cancel a biogas sale that has allocated payments. Cancel those payments first.');
    }

    sale.status = 'CANCELLED';
    sale.cancelledAt = new Date();
    sale.cancelledBy = who.actor;
    sale.cancelReason = cleanReason;
    sale.balancePaise = 0;
    sale.history.push({ at: new Date(), action: 'CANCELLED', by: who.actor.name, note: cleanReason });
    await sale.save({ session });
    return { sale: shapeSale(sale) };
  });
};

export const loadBiogasSaleProof = async (who, id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw notFound('Biogas sale not found.');
  const doc = await BiogasSale.findOne({ _id: id, ...brandFilter(who) }).lean();
  if (!doc) throw notFound('Biogas sale not found.');
  return doc;
};

export const loadPaymentProof = async (who, id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) throw notFound('Payment not found.');
  const doc = await FarmerPayment.findOne({ _id: id, ...brandFilter(who) }).lean();
  if (!doc) throw notFound('Payment not found.');
  return doc;
};

// ═══════════════════════════════════════════════════════════════════════════
// FIFO PAYMENT PREVIEW & TRANSACTIONAL COLLECTION
// ═══════════════════════════════════════════════════════════════════════════

const resolveMode = (body) => {
  const raw = String(body.mode || '').toUpperCase();
  if (!raw) {
    // Backwards-friendly default: separate mode based on direction
    if (String(body.direction || '').toUpperCase() === 'TO_FARMER') return 'DUNG_PAYABLE';
    return 'BIOGAS_RECEIVABLE';
  }
  if (!ALLOCATION_MODES.includes(raw)) {
    throw bad('Choose a valid payment mode: Biogas Receivable, Dung Payable, or Combined Settlement.');
  }
  return raw;
};

export const previewPayment = async (who, farmerId, body = {}) => {
  const f = await loadFarmer(who, farmerId);
  const mode = resolveMode(body);
  const summary = await getOutstandingSummaryForFarmer(f);
  const { entries, totalEligiblePaise } = entriesForMode(summary, mode);

  let amountPaise = 0;
  let error = '';
  if (body.amount !== undefined && String(body.amount).trim() !== '') {
    try {
      amountPaise = money(body.amount, 'Amount');
      if (amountPaise > totalEligiblePaise) {
        error = `Amount (${fmtRs(amountPaise)}) exceeds the total eligible outstanding balance (${fmtRs(totalEligiblePaise)}).`;
      }
    } catch (e) {
      error = e.message;
    }
  }

  const { allocations } = amountPaise > 0 && !error ? computeFifoPlan(entries, amountPaise) : { allocations: [] };
  const dungAllocated = allocations.filter((a) => a.category === 'DUNG').reduce((s, a) => s + a.amountPaise, 0);
  const biogasAllocated = allocations.filter((a) => a.category === 'BIOGAS').reduce((s, a) => s + a.amountPaise, 0);

  const legacyRecord = await FarmerOpeningBalance.findOne({ farmer: f._id, isLegacyConversion: true }).select('code type amountPaise').lean();

  return {
    farmer: { id: String(f._id), name: f.name, phone: f.phone, village: f.village, brandName: f.brandName },
    mode,
    legacyOpeningDuePaise: f.openingDuePaise || 0,
    legacyOpeningConverted: Boolean(legacyRecord),
    previousDungOutstandingPaise: summary.previousDungOutstandingPaise,
    previousBiogasOutstandingPaise: summary.previousBiogasOutstandingPaise,
    currentDungOutstandingPaise: summary.currentDungOutstandingPaise,
    currentBiogasOutstandingPaise: summary.currentBiogasOutstandingPaise,
    totalDungOutstandingPaise: summary.totalDungOutstandingPaise,
    totalBiogasOutstandingPaise: summary.totalBiogasOutstandingPaise,
    totalCombinedOutstandingPaise: summary.totalCombinedOutstandingPaise,
    totalEligibleOutstandingPaise: totalEligiblePaise,
    amountPaise,
    valid: !error && amountPaise > 0 && amountPaise <= totalEligiblePaise,
    validationError: error,
    proposedAllocations: allocations,
    remainingDungOutstandingPaise: summary.totalDungOutstandingPaise - dungAllocated,
    remainingBiogasOutstandingPaise: summary.totalBiogasOutstandingPaise - biogasAllocated,
    remainingEligibleOutstandingPaise: totalEligiblePaise - (error ? 0 : amountPaise),
    eligibleEntries: entries.map((e) => ({
      targetKind: e.targetKind,
      targetId: String(e.targetId),
      targetCode: e.targetCode,
      label: e.label,
      category: e.category,
      isOpening: e.isOpening,
      entryDate: e.entryDate,
      dueDateUsed: e.dueDateUsed,
      originalPaise: e.originalPaise,
      balancePaise: e.balancePaise,
    })),
  };
};

/** Apply one allocation atomically against its target document inside a MongoDB transaction. */
const applyAllocationToTarget = async (alloc, payment, date, method, reference, actor, session) => {
  const { targetKind, targetId, amountPaise } = alloc;

  if (targetKind === 'OPENING_DUNG' || targetKind === 'OPENING_BIOGAS') {
    const doc = await FarmerOpeningBalance.findOneAndUpdate(
      { _id: targetId, status: { $in: ['RECORDED', 'ADJUSTED'] }, balancePaise: { $gte: amountPaise } },
      { $inc: { paidPaise: amountPaise, balancePaise: -amountPaise } },
      { new: true, session }
    );
    if (!doc) throw conflict(`Balance changed on opening balance ${alloc.targetCode}. Please retry.`);
    doc.payStatus = calcPayStatus(doc.amountPaise, doc.paidPaise);
    await doc.save({ session });
    return { previousBalancePaise: doc.balancePaise + amountPaise, newBalancePaise: doc.balancePaise };
  }

  if (targetKind === 'DUNG_PURCHASE') {
    const doc = await DungPurchase.findOneAndUpdate(
      { _id: targetId, status: 'RECORDED', balancePaise: { $gte: amountPaise } },
      {
        $inc: { cashPaidPaise: amountPaise, balancePaise: -amountPaise },
        $push: {
          history: {
            at: new Date(),
            action: 'ALLOCATED',
            by: actor.name,
            note: `FIFO allocation from ${payment.code} (${payment.mode}): ${fmtRs(amountPaise)}${reference ? ` · Ref ${reference}` : ''} on ${date} via ${method}`,
          },
        },
      },
      { new: true, session }
    );
    if (!doc) throw conflict(`Balance changed on dung purchase ${alloc.targetCode}. Please retry.`);
    const settled = (doc.cashPaidPaise || 0) + (doc.biogas?.valuePaise || 0);
    doc.payStatus = calcPayStatus(doc.amountPaise, settled);
    await doc.save({ session });
    return { previousBalancePaise: doc.balancePaise + amountPaise, newBalancePaise: doc.balancePaise };
  }

  if (targetKind === 'BIOGAS_SALE') {
    const doc = await BiogasSale.findOneAndUpdate(
      { _id: targetId, status: 'RECORDED', balancePaise: { $gte: amountPaise } },
      {
        $inc: { receivedPaise: amountPaise, balancePaise: -amountPaise },
        $push: {
          history: {
            at: new Date(),
            action: 'ALLOCATED',
            by: actor.name,
            note: `FIFO allocation from ${payment.code} (${payment.mode}): ${fmtRs(amountPaise)}${reference ? ` · Ref ${reference}` : ''} on ${date} via ${method}`,
          },
        },
      },
      { new: true, session }
    );
    if (!doc) throw conflict(`Balance changed on biogas sale ${alloc.targetCode}. Please retry.`);
    doc.payStatus = calcPayStatus(doc.amountPaise, doc.receivedPaise);
    await doc.save({ session });
    return { previousBalancePaise: doc.balancePaise + amountPaise, newBalancePaise: doc.balancePaise };
  }

  if (targetKind === 'GAS_READING') {
    // Handle both legacy readings (balancePaise: null) and already-allocated readings atomically
    const doc = await GasReading.findOneAndUpdate(
      {
        _id: targetId,
        status: 'RECORDED',
        $expr: {
          $gte: [
            { $ifNull: ['$balancePaise', { $subtract: ['$amountPaise', { $ifNull: ['$paidPaise', 0] }] }] },
            amountPaise,
          ],
        },
      },
      [
        {
          $set: {
            paidPaise: { $add: [{ $ifNull: ['$paidPaise', 0] }, amountPaise] },
            balancePaise: {
              $subtract: [
                { $ifNull: ['$balancePaise', { $subtract: ['$amountPaise', { $ifNull: ['$paidPaise', 0] }] }] },
                amountPaise,
              ],
            },
          },
        },
      ],
      { new: true, session, updatePipeline: true }
    );
    if (!doc) throw conflict(`Balance changed on gas reading ${alloc.targetCode}. Please retry.`);
    doc.payStatus = calcPayStatus(doc.amountPaise, doc.paidPaise || 0);
    await doc.save({ session });
    return { previousBalancePaise: doc.balancePaise + amountPaise, newBalancePaise: doc.balancePaise };
  }

  throw bad(`Unknown allocation target: ${targetKind}`);
};

/** Reverse an active PaymentAllocation atomically inside a transaction. */
export const reverseAllocationsForPayment = async (payment, actor, reason, session) => {
  const allocs = await PaymentAllocation.find({ paymentId: payment._id, status: 'ACTIVE' }).session(session);
  for (const a of allocs) {
    if (a.targetKind === 'OPENING_DUNG' || a.targetKind === 'OPENING_BIOGAS') {
      const doc = await FarmerOpeningBalance.findById(a.targetId).session(session);
      if (doc) {
        doc.paidPaise = Math.max(0, (doc.paidPaise || 0) - a.amountPaise);
        doc.balancePaise = Math.max(0, doc.amountPaise - doc.paidPaise);
        doc.payStatus = calcPayStatus(doc.amountPaise, doc.paidPaise);
        await doc.save({ session });
      }
    } else if (a.targetKind === 'DUNG_PURCHASE') {
      const doc = await DungPurchase.findById(a.targetId).session(session);
      if (doc) {
        doc.cashPaidPaise = Math.max(0, (doc.cashPaidPaise || 0) - a.amountPaise);
        doc.balancePaise = Math.min(doc.amountPaise, (doc.balancePaise || 0) + a.amountPaise);
        const settled = (doc.cashPaidPaise || 0) + (doc.biogas?.valuePaise || 0);
        doc.payStatus = calcPayStatus(doc.amountPaise, settled);
        doc.history.push({ at: new Date(), action: 'ALLOCATION_REVERSED', by: actor.name, note: `Reversed ${fmtRs(a.amountPaise)} from ${payment.code}: ${reason}` });
        await doc.save({ session });
      }
    } else if (a.targetKind === 'BIOGAS_SALE') {
      const doc = await BiogasSale.findById(a.targetId).session(session);
      if (doc) {
        doc.receivedPaise = Math.max(0, (doc.receivedPaise || 0) - a.amountPaise);
        doc.balancePaise = Math.min(doc.amountPaise, (doc.balancePaise || 0) + a.amountPaise);
        doc.payStatus = calcPayStatus(doc.amountPaise, doc.receivedPaise);
        doc.history.push({ at: new Date(), action: 'ALLOCATION_REVERSED', by: actor.name, note: `Reversed ${fmtRs(a.amountPaise)} from ${payment.code}: ${reason}` });
        await doc.save({ session });
      }
    } else if (a.targetKind === 'GAS_READING') {
      const doc = await GasReading.findById(a.targetId).session(session);
      if (doc) {
        const curPaid = Math.max(0, (doc.paidPaise || 0) - a.amountPaise);
        doc.paidPaise = curPaid;
        doc.balancePaise = Math.max(0, doc.amountPaise - curPaid);
        doc.payStatus = calcPayStatus(doc.amountPaise, curPaid);
        await doc.save({ session });
      }
    }
    a.status = 'REVERSED';
    a.reversedAt = new Date();
    a.reversedBy = actor;
    a.reverseReason = text(reason, 300);
    await a.save({ session });
  }
  return allocs.length;
};

/**
 * Transactional FIFO payment collection / payout.
 * - Proof upload is OPTIONAL for all payment methods.
 * - Allows amount > current transaction whenever amount <= total eligible outstanding.
 * - Prevents over-collection beyond total eligible outstanding.
 * - Prevents duplicate idempotency requests and concurrent double allocations.
 */
export const collectPayment = async (who, farmerId, body = {}, file = null) => {
  const mode = resolveMode(body);
  const amountPaise = money(body.amount, 'Amount');
  const date = validDate(body.date, 'Payment date');
  const { method, reference } = paymentDetails(body);
  const note = text(body.note, 300);
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 80) : undefined;
  const direction = mode === 'DUNG_PAYABLE' ? 'TO_FARMER' : 'FROM_FARMER';

  // Proof is strictly optional for all payment methods
  const proofType = file ? validateProof(file) : null;
  const proof = proofType ? await saveReceipt(file, proofType) : undefined;

  try {
    return await withTxn(async (session) => {
      const f = await loadFarmer(who, farmerId, session);

      if (idempotencyKey) {
        const existing = await FarmerPayment.findOne({ farmer: f._id, idempotencyKey }).session(session).lean();
        if (existing) {
          const existingAllocs = await PaymentAllocation.find({ paymentId: existing._id }).session(session).lean();
          if (proof?.key) await removeReceipt(proof.key);
          return {
            duplicate: true,
            payment: {
              id: String(existing._id),
              code: existing.code,
              mode: existing.mode || mode,
              direction: existing.direction,
              amountPaise: existing.amountPaise,
              date: existing.date,
              method: existing.method,
              reference: existing.reference,
              proof: publicReceipt(existing.proof),
            },
            allocations: existingAllocs.map((a) => ({
              targetKind: a.targetKind,
              targetId: String(a.targetId),
              targetCode: a.targetCode,
              amountPaise: a.amountPaise,
              previousBalancePaise: a.previousBalancePaise,
              newBalancePaise: a.newBalancePaise,
              dueDateUsed: a.dueDateUsed,
            })),
          };
        }
      }

      const summary = await getOutstandingSummaryForFarmer(f, session);
      const { entries, totalEligiblePaise } = entriesForMode(summary, mode);

      if (totalEligiblePaise <= 0) {
        throw bad(`There are no outstanding ${mode === 'DUNG_PAYABLE' ? 'dung payable' : mode === 'BIOGAS_RECEIVABLE' ? 'biogas receivable' : ''} dues to settle for ${f.name}.`);
      }
      if (amountPaise > totalEligiblePaise) {
        throw bad(`Amount (${fmtRs(amountPaise)}) exceeds the total eligible outstanding balance (${fmtRs(totalEligiblePaise)}).`);
      }

      const { allocations, unallocatedPaise } = computeFifoPlan(entries, amountPaise);
      if (unallocatedPaise > 0) {
        throw conflict('Could not allocate the full amount against eligible dues. Please refresh and retry.');
      }

      const payCode = newCode('FPY');
      const [payment] = await FarmerPayment.create(
        [
          {
            code: payCode,
            farmer: f._id,
            brandId: f.brandId,
            date,
            direction,
            mode,
            amountPaise,
            method,
            reference,
            note,
            ...(proof ? { proof } : {}),
            allocationsSummary: allocations.map((a) => ({
              targetKind: a.targetKind,
              targetId: new mongoose.Types.ObjectId(a.targetId),
              targetCode: a.targetCode,
              amountPaise: a.amountPaise,
            })),
            status: 'RECORDED',
            idempotencyKey,
            createdBy: who.actor,
          },
        ],
        { session }
      );

      const savedAllocs = [];
      for (const plan of allocations) {
        const updated = await applyAllocationToTarget(plan, payment, date, method, reference, who.actor, session);
        const [allocDoc] = await PaymentAllocation.create(
          [
            {
              paymentId: payment._id,
              paymentCode: payCode,
              farmer: f._id,
              brandId: f.brandId,
              direction,
              mode,
              targetKind: plan.targetKind,
              targetId: new mongoose.Types.ObjectId(plan.targetId),
              targetCode: plan.targetCode,
              amountPaise: plan.amountPaise,
              previousBalancePaise: updated.previousBalancePaise,
              newBalancePaise: updated.newBalancePaise,
              dueDateUsed: plan.dueDateUsed,
              allocatedAt: new Date(),
              status: 'ACTIVE',
            },
          ],
          { session }
        );
        savedAllocs.push({
          id: String(allocDoc._id),
          targetKind: plan.targetKind,
          targetId: plan.targetId,
          targetCode: plan.targetCode,
          label: plan.label,
          category: plan.category,
          isOpening: plan.isOpening,
          dueDateUsed: plan.dueDateUsed,
          amountPaise: plan.amountPaise,
          previousBalancePaise: updated.previousBalancePaise,
          newBalancePaise: updated.newBalancePaise,
        });
      }

      const afterSummary = await getOutstandingSummaryForFarmer(f, session);
      return {
        duplicate: false,
        payment: {
          id: String(payment._id),
          code: payment.code,
          mode: payment.mode,
          direction: payment.direction,
          amountPaise: payment.amountPaise,
          date: payment.date,
          method: payment.method,
          reference: payment.reference,
          note: payment.note,
          proof: publicReceipt(payment.proof),
        },
        allocations: savedAllocs,
        balancesAfter: {
          dungPayablePaise: afterSummary.totalDungOutstandingPaise,
          biogasReceivablePaise: afterSummary.totalBiogasOutstandingPaise,
          previousDungOutstandingPaise: afterSummary.previousDungOutstandingPaise,
          previousBiogasOutstandingPaise: afterSummary.previousBiogasOutstandingPaise,
          currentDungOutstandingPaise: afterSummary.currentDungOutstandingPaise,
          currentBiogasOutstandingPaise: afterSummary.currentBiogasOutstandingPaise,
        },
      };
    });
  } catch (err) {
    if (proof?.key) await removeReceipt(proof.key);
    if (err?.code === 11000) {
      // Idempotency race: re-fetch the winning payment
      if (idempotencyKey) {
        const f = await loadFarmer(who, farmerId);
        const existing = await FarmerPayment.findOne({ farmer: f._id, idempotencyKey }).lean();
        if (existing) {
          const existingAllocs = await PaymentAllocation.find({ paymentId: existing._id }).lean();
          return { duplicate: true, payment: { id: String(existing._id), code: existing.code, amountPaise: existing.amountPaise, mode: existing.mode, direction: existing.direction }, allocations: existingAllocs };
        }
      }
      throw conflict('Duplicate payment allocation blocked.');
    }
    throw err;
  }
};

// ═══════════════════════════════════════════════════════════════════════════
// FARMER FINANCIAL LEDGER
// ═══════════════════════════════════════════════════════════════════════════

export const getFarmerLedger = async (who, farmerId, query = {}) => {
  const f = await loadFarmer(who, farmerId);
  const from = query.from && isValidDateString(query.from) ? query.from : '';
  const to = query.to && isValidDateString(query.to) ? query.to : '';
  const inRange = (d) => (!from || d >= from) && (!to || d <= to);

  const [summary, openings, dungs, sales, readings, payments, allocations] = await Promise.all([
    getOutstandingSummaryForFarmer(f),
    FarmerOpeningBalance.find({ farmer: f._id }).sort({ entryDate: -1, createdAt: -1 }).lean(),
    DungPurchase.find(dungQueryForFarmer(f)).sort({ purchaseDate: -1, createdAt: -1 }).lean(),
    BiogasSale.find({ farmer: f._id }).sort({ saleDate: -1, createdAt: -1 }).lean(),
    GasReading.find({ farmer: f._id, status: 'RECORDED' }).sort({ date: -1, createdAt: -1 }).lean(),
    FarmerPayment.find({ farmer: f._id }).sort({ date: -1, createdAt: -1 }).lean(),
    PaymentAllocation.find({ farmer: f._id }).sort({ allocatedAt: -1 }).lean(),
  ]);

  const allocsByPayment = new Map();
  for (const a of allocations) {
    const k = String(a.paymentId);
    if (!allocsByPayment.has(k)) allocsByPayment.set(k, []);
    allocsByPayment.get(k).push({
      id: String(a._id),
      targetKind: a.targetKind,
      targetId: String(a.targetId),
      targetCode: a.targetCode,
      amountPaise: a.amountPaise,
      previousBalancePaise: a.previousBalancePaise,
      newBalancePaise: a.newBalancePaise,
      dueDateUsed: a.dueDateUsed,
      status: a.status,
    });
  }

  const legacyRecord = openings.find((o) => o.isLegacyConversion) || null;

  const timeline = [
    ...openings
      .filter((o) => inRange(o.entryDate))
      .map((o) => ({
        id: `opn-${o._id}`,
        entryType: 'OPENING_BALANCE',
        subType: o.type,
        direction: o.type === 'DUNG_PURCHASE' ? 'PAYABLE' : 'RECEIVABLE',
        date: o.entryDate,
        dueDate: o.dueDate || '',
        code: o.code,
        description: `${o.isLegacyConversion ? 'Legacy conversion · ' : ''}${o.type === 'DUNG_PURCHASE' ? 'Previous Dung Dues' : 'Previous Biogas Dues'}${o.remarks ? ` — ${o.remarks}` : ''}`,
        amountPaise: o.amountPaise,
        balancePaise: o.balancePaise,
        payStatus: o.payStatus,
        status: o.status,
        hasProof: Boolean(o.proof?.key),
        refId: String(o._id),
        createdAt: o.createdAt,
      })),
    ...dungs
      .filter((d) => inRange(d.purchaseDate))
      .map((d) => ({
        id: `dung-${d._id}`,
        entryType: 'DUNG_PURCHASE',
        subType: d.dungType,
        direction: 'PAYABLE',
        date: d.purchaseDate,
        dueDate: d.dueDate || '',
        code: d.code,
        description: `Dung purchase (${(d.quantityKgMilli || 0) / 1000} kg)`,
        amountPaise: d.amountPaise,
        balancePaise: d.balancePaise,
        payStatus: d.payStatus,
        status: d.status,
        hasProof: Boolean(d.proof?.key),
        refId: String(d._id),
        createdAt: d.createdAt,
      })),
    ...sales
      .filter((s) => inRange(s.saleDate))
      .map((s) => ({
        id: `sale-${s._id}`,
        entryType: 'BIOGAS_SALE',
        subType: s.unit,
        direction: 'RECEIVABLE',
        date: s.saleDate,
        dueDate: s.dueDate || '',
        code: s.code,
        description: `Biogas sale${s.quantityMilli ? ` (${s.quantityMilli / 1000} ${s.unit})` : ''}${s.remarks ? ` — ${s.remarks}` : ''}`,
        amountPaise: s.amountPaise,
        balancePaise: s.balancePaise,
        payStatus: s.payStatus,
        status: s.status,
        hasProof: Boolean(s.proof?.key),
        refId: String(s._id),
        createdAt: s.createdAt,
      })),
    ...readings
      .filter((r) => inRange(r.date))
      .map((r) => {
        const bal = readingEffectiveBalance(r);
        return {
          id: `mtr-${r._id}`,
          entryType: 'GAS_READING',
          subType: 'METER',
          direction: 'RECEIVABLE',
          date: r.date,
          dueDate: r.dueDate || '',
          code: `MTR-${r.date}`,
          description: `Meter reading ${(r.readingMilli || 0) / 1000} (${(r.unitsMilli || 0) / 1000} units)`,
          amountPaise: r.amountPaise,
          balancePaise: bal,
          payStatus: calcPayStatus(r.amountPaise, r.amountPaise - bal),
          status: r.status,
          hasProof: Boolean(r.proof?.key),
          refId: String(r._id),
          createdAt: r.createdAt,
        };
      }),
    ...payments
      .filter((p) => inRange(p.date))
      .map((p) => ({
        id: `pay-${p._id}`,
        entryType: 'PAYMENT',
        subType: p.mode || p.direction,
        direction: p.direction,
        date: p.date,
        dueDate: '',
        code: p.code || `PAY-${String(p._id).slice(-5)}`,
        description: `${p.direction === 'TO_FARMER' ? 'Paid to farmer' : 'Received from farmer'}${p.mode === 'COMBINED' ? ' (Combined FIFO)' : ''} · ${p.method}${p.reference ? ` · ${p.reference}` : ''}`,
        amountPaise: p.amountPaise,
        balancePaise: 0,
        payStatus: p.status === 'CANCELLED' ? 'CANCELLED' : 'PAID',
        status: p.status,
        hasProof: Boolean(p.proof?.key),
        refId: String(p._id),
        allocations: allocsByPayment.get(String(p._id)) || [],
        createdAt: p.createdAt,
      })),
  ].sort((a, b) => {
    const d = b.date.localeCompare(a.date);
    if (d !== 0) return d;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });

  return {
    farmer: {
      id: String(f._id),
      brandId: f.brandId,
      brandName: f.brandName,
      name: f.name,
      phone: f.phone,
      village: f.village,
      type: f.type,
      legacyOpeningDuePaise: f.openingDuePaise || 0,
      legacyOpeningConverted: Boolean(legacyRecord),
      legacyOpeningRecord: legacyRecord ? shapeOpening(legacyRecord) : null,
    },
    balances: {
      previousDungOutstandingPaise: summary.previousDungOutstandingPaise,
      previousBiogasOutstandingPaise: summary.previousBiogasOutstandingPaise,
      currentDungOutstandingPaise: summary.currentDungOutstandingPaise,
      currentBiogasOutstandingPaise: summary.currentBiogasOutstandingPaise,
      dungPayablePaise: summary.totalDungOutstandingPaise,
      biogasReceivablePaise: summary.totalBiogasOutstandingPaise,
      totalCombinedOutstandingPaise: summary.totalCombinedOutstandingPaise,
    },
    openingBalances: openings.map(shapeOpening),
    biogasSales: sales.map(shapeSale),
    payments: payments.map((p) => ({
      id: String(p._id),
      code: p.code || '',
      date: p.date,
      direction: p.direction,
      mode: p.mode || '',
      amountPaise: p.amountPaise,
      method: p.method,
      reference: p.reference || '',
      note: p.note || '',
      status: p.status,
      proof: publicReceipt(p.proof),
      allocations: allocsByPayment.get(String(p._id)) || [],
      createdBy: p.createdBy?.name || '',
    })),
    timeline,
  };
};

// ═══════════════════════════════════════════════════════════════════════════
// REPORTS (OPENING BALANCES KEPT SEPARATE FROM REGULAR PURCHASES/SALES)
// ═══════════════════════════════════════════════════════════════════════════

export const getLedgerReports = async (who, query = {}) => {
  const fFilter = { ...brandFilter(who) };
  if (query.farmerId) {
    if (!mongoose.Types.ObjectId.isValid(query.farmerId)) throw bad('Invalid farmer filter.');
    fFilter._id = new mongoose.Types.ObjectId(query.farmerId);
  }
  const from = query.from && isValidDateString(query.from) ? query.from : '';
  const to = query.to && isValidDateString(query.to) ? query.to : '';
  const txType = String(query.type || '').toUpperCase();
  const inRange = (d) => (!from || d >= from) && (!to || d <= to);

  const farmers = await Farmer.find(fFilter).sort({ nameKey: 1 }).lean();
  const farmerIds = farmers.map((f) => f._id);

  const [openings, dungs, sales, readings, payments] = await Promise.all([
    FarmerOpeningBalance.find({ farmer: { $in: farmerIds }, status: { $in: ['RECORDED', 'ADJUSTED'] } }).lean(),
    DungPurchase.find({ ...brandFilter(who), status: 'RECORDED' }).lean(),
    BiogasSale.find({ farmer: { $in: farmerIds }, status: 'RECORDED' }).lean(),
    GasReading.find({ farmer: { $in: farmerIds }, status: 'RECORDED' }).lean(),
    FarmerPayment.find({ farmer: { $in: farmerIds }, status: 'RECORDED' }).lean(),
  ]);

  // Helper to attribute a DungPurchase to one of our farmers
  const farmerById = new Map(farmers.map((f) => [String(f._id), f]));
  const matchFarmerIdForDung = (d) => {
    if (d.farmerRef && farmerById.has(String(d.farmerRef))) return String(d.farmerRef);
    const n = String(d.farmer?.name || '').trim().toLowerCase();
    const ph = String(d.farmer?.phone || '').trim();
    const hit = farmers.find(
      (f) => f.brandId === d.brandId && f.nameKey === n && (!f.phone || !ph || f.phone === ph)
    );
    return hit ? String(hit._id) : null;
  };

  const monthMap = new Map();
  const addMonth = (date, key, val) => {
    const m = String(date || '').slice(0, 7);
    if (!m) return;
    if (!monthMap.has(m)) {
      monthMap.set(m, { month: m, openingDungPaise: 0, openingBiogasPaise: 0, dungPurchasesPaise: 0, biogasSalesPaise: 0, biogasReadingsPaise: 0, paymentsCollectedPaise: 0, paymentsMadePaise: 0 });
    }
    monthMap.get(m)[key] += val;
  };

  const farmerRowsMap = new Map(
    farmers.map((f) => [
      String(f._id),
      {
        farmerId: String(f._id),
        name: f.name,
        phone: f.phone || '',
        brandId: f.brandId,
        brandName: f.brandName || '',
        legacyOpeningDuePaise: f.openingDuePaise || 0,
        legacyOpeningConverted: false,
        openingDungPaise: 0,
        openingBiogasPaise: 0,
        dungPurchasesPaise: 0,
        biogasSalesPaise: 0,
        biogasReadingsPaise: 0,
        paymentsCollectedPaise: 0,
        paymentsMadePaise: 0,
        pendingDungPayablePaise: 0,
        pendingBiogasReceivablePaise: 0,
      },
    ])
  );

  for (const o of openings) {
    const row = farmerRowsMap.get(String(o.farmer));
    if (!row) continue;
    if (o.isLegacyConversion) row.legacyOpeningConverted = true;
    // Pending reflects live remaining balance
    if (o.type === 'DUNG_PURCHASE') row.pendingDungPayablePaise += o.balancePaise;
    else row.pendingBiogasReceivablePaise += o.balancePaise;

    if (inRange(o.entryDate) && (!txType || txType === 'OPENING')) {
      if (o.type === 'DUNG_PURCHASE') {
        row.openingDungPaise += o.amountPaise;
        addMonth(o.entryDate, 'openingDungPaise', o.amountPaise);
      } else {
        row.openingBiogasPaise += o.amountPaise;
        addMonth(o.entryDate, 'openingBiogasPaise', o.amountPaise);
      }
    }
  }

  for (const d of dungs) {
    const fid = matchFarmerIdForDung(d);
    if (!fid) continue;
    const row = farmerRowsMap.get(fid);
    row.pendingDungPayablePaise += d.balancePaise || 0;
    if (inRange(d.purchaseDate) && (!txType || txType === 'DUNG_PURCHASE')) {
      row.dungPurchasesPaise += d.amountPaise;
      addMonth(d.purchaseDate, 'dungPurchasesPaise', d.amountPaise);
    }
  }

  for (const s of sales) {
    const row = farmerRowsMap.get(String(s.farmer));
    if (!row) continue;
    row.pendingBiogasReceivablePaise += s.balancePaise || 0;
    if (inRange(s.saleDate) && (!txType || txType === 'BIOGAS_SALE')) {
      row.biogasSalesPaise += s.amountPaise;
      addMonth(s.saleDate, 'biogasSalesPaise', s.amountPaise);
    }
  }

  for (const r of readings) {
    const row = farmerRowsMap.get(String(r.farmer));
    if (!row) continue;
    row.pendingBiogasReceivablePaise += readingEffectiveBalance(r);
    if (inRange(r.date) && (!txType || txType === 'GAS_READING')) {
      row.biogasReadingsPaise += r.amountPaise;
      addMonth(r.date, 'biogasReadingsPaise', r.amountPaise);
    }
  }

  for (const p of payments) {
    const row = farmerRowsMap.get(String(p.farmer));
    if (!row) continue;
    if (inRange(p.date) && (!txType || txType === 'PAYMENT')) {
      if (p.direction === 'FROM_FARMER') {
        row.paymentsCollectedPaise += p.amountPaise;
        addMonth(p.date, 'paymentsCollectedPaise', p.amountPaise);
      } else {
        row.paymentsMadePaise += p.amountPaise;
        addMonth(p.date, 'paymentsMadePaise', p.amountPaise);
      }
    }
  }

  const farmerRows = [...farmerRowsMap.values()];
  const sumKey = (k) => farmerRows.reduce((s, r) => s + (r[k] || 0), 0);

  return {
    filters: { from, to, farmerId: query.farmerId || '', type: txType },
    totals: {
      openingDungPaise: sumKey('openingDungPaise'),
      openingBiogasPaise: sumKey('openingBiogasPaise'),
      dungPurchasesPaise: sumKey('dungPurchasesPaise'),
      biogasSalesPaise: sumKey('biogasSalesPaise'),
      biogasReadingsPaise: sumKey('biogasReadingsPaise'),
      paymentsCollectedPaise: sumKey('paymentsCollectedPaise'),
      paymentsMadePaise: sumKey('paymentsMadePaise'),
      pendingDungPayablePaise: sumKey('pendingDungPayablePaise'),
      pendingBiogasReceivablePaise: sumKey('pendingBiogasReceivablePaise'),
    },
    farmers: farmerRows,
    monthly: [...monthMap.values()].sort((a, b) => b.month.localeCompare(a.month)),
  };
};
