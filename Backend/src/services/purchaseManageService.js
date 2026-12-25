import mongoose from 'mongoose';
import { readSupplierState, splitGst, splitGstList, stateOfGstin, sumSplit } from '../utils/gstSplit.js';
import { companyState } from './companyGst.js';
import { gstOn, parseGstRate } from '../utils/gstFields.js';
import fs from 'fs';
import { publicReceipt, receiptPath, receiptType, removeReceipt, saveReceipt } from '../utils/paymentReceipts.js';
import Product from '../models/Product.model.js';
import Seller from '../models/Seller.model.js';
import SellerPurchase from '../models/SellerPurchase.model.js';
import AdminPurchase from '../models/AdminPurchase.model.js';
import DungPurchase, { DUNG_TYPES, QUALITIES } from '../models/DungPurchase.model.js';
import FinancialAuditLog from '../models/FinancialAuditLog.model.js';
import { LEDGER_METHODS } from '../models/purchasePayment.schema.js';
import { toPaise, MoneyError, mulDiv } from '../utils/payrollMoney.js';
import { istDateString, isValidDateString } from './employeeCore.js';
import { newCode } from './payrollSalary.js';
import { validateActiveHeadPair } from '../controllers/purchaseHeadController.js';
import { applyStock, recordStockMovement } from '../controllers/adminPurchaseController.js';
import { invalidateProductsCache } from '../controllers/productController.js';
import { shape as shapeDung, toMilli } from './dungPurchaseService.js';

export class ManageError extends Error { constructor(status, message) { super(message); this.status = status; } }
const bad = (m) => new ManageError(400, m);
const nf = () => new ManageError(404, 'Purchase not found.');
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ''));
const text = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const actorOf = (req) => ({ name: req.user?.name || req.user?.email || '', role: String(req.user?.role || '').replace(/-/g, '_'), id: req.user?.id });
const isSuper = (actor) => actor.role === 'super_admin';
const KG = { KG: 1, QUINTAL: 100, TONNE: 1000 };
const money = (v, label) => { try { return toPaise(v, { allowZero: false, max: 10000000 }); } catch (e) { if (e instanceof MoneyError) throw bad(`${label}: ${e.message}`); throw e; } };
const payStatusOf = (paid, total) => (paid >= total ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID');

export const KINDS = ['dung', 'admin', 'seller'];

const audit = async (req, { action, kind, doc, previous, next, remarks, amount = null }) => {
  try {
    await FinancialAuditLog.create({
      logId: `AUD-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`,
      actorId: isId(req.user?.id) ? req.user.id : null, actorEmail: req.user?.email || req.user?.name || 'unknown', actorRole: String(req.user?.role || ''),
      action, targetEntity: `${kind}_purchase`, targetId: String(doc._id), brandId: doc.brandId || '', amount,
      previousValue: previous ?? null, newValue: next ?? null, ipAddress: req.ip || '', userAgent: req.headers?.['user-agent'] || '', remarks: remarks || '',
    });
  } catch (e) { console.error('[purchase-manage] audit failed', e.message); }
};

// ───────────── loading with brand scope ─────────────
const scopeOk = (scope, brandId) => !scope || scope.isAll || !brandId || brandId === scope.brandId;

const load = async (kind, id, scope) => {
  if (!KINDS.includes(kind) || !isId(id)) throw nf();
  if (kind === 'dung') { const d = await DungPurchase.findById(id); if (!d || !scopeOk(scope, d.brandId)) throw nf(); return { doc: d, brandId: d.brandId }; }
  if (kind === 'admin') { const d = await AdminPurchase.findById(id); if (!d || !scopeOk(scope, d.brandId)) throw nf(); return { doc: d, brandId: d.brandId }; }
  const d = await SellerPurchase.findById(id); if (!d) throw nf();
  const seller = await Seller.findById(d.sellerId).select('brandId').lean();
  if (!scopeOk(scope, seller?.brandId)) throw nf();
  return { doc: d, brandId: seller?.brandId || '' };
};

// per kind: how much is owed in total, how much is paid, which fields hold the paid sum
const ledger = (kind, d) => {
  if (kind === 'dung') return { total: d.amountPaise, paid: d.cashPaidPaise + (d.biogas?.valuePaise || 0), open: d.status === 'RECORDED' };
  if (kind === 'admin') return { total: d.finalPaise, paid: d.paidPaise, open: d.status === 'RECORDED' };
  return { total: Math.round((d.totalAmount || 0) * 100), paid: d.paidPaise || 0, open: d.status === 'RECORDED' };
};

// ───────────── pay ─────────────
export const payPurchase = async ({ req, kind, id, body, file }) => {
  const actor = actorOf(req);
  const { doc } = await load(kind, id, req.scope);
  const L = ledger(kind, doc);
  if (!L.open) throw new ManageError(409, 'Payments can be recorded only on a purchase that is recorded (not cancelled).');
  const amountPaise = money(body.amount, 'Amount');
  const due = L.total - L.paid;
  if (amountPaise > due) throw bad(`The amount is more than the balance due (₹${(due / 100).toFixed(2)}).`);
  const method = String(body.method || 'CASH');
  if (!LEDGER_METHODS.includes(method)) throw bad('Choose how it was paid.');
  const reference = text(body.reference, 80);
  if (['UPI', 'BANK_TRANSFER', 'CHEQUE'].includes(method) && !reference) throw bad('Enter the transaction / cheque reference.');
  const paidOn = body.paidOn || istDateString();
  if (!isValidDateString(paidOn) || paidOn > istDateString()) throw bad('Enter a valid payment date (not in the future).');
  const type = file ? receiptType(file.buffer) : null;
  if (file && !type) throw bad('The receipt must be a PDF, JPG, PNG or WEBP file.');
  const payment = { _id: new mongoose.Types.ObjectId(), code: newCode('PPY'), at: new Date(), paidOn, amountPaise, method, reference, note: text(body.note, 200), by: { name: actor.name, role: actor.role } };
  const M = { dung: DungPurchase, admin: AdminPurchase, seller: SellerPurchase }[kind];
  const field = kind === 'dung' ? 'cashPaidPaise' : 'paidPaise';
  const extra = kind === 'dung' ? '$biogas.valuePaise' : null;
  const sumExpr = extra ? { $add: [`$${field}`, extra, amountPaise] } : { $add: [`$${field}`, amountPaise] };
  const totalExpr = kind === 'dung' ? '$amountPaise' : kind === 'admin' ? '$finalPaise' : { $round: [{ $multiply: ['$totalAmount', 100] }, 0] };
  const histPush = kind === 'seller' ? {} : { history: { at: new Date(), action: 'PAYMENT', by: actor.name, note: `₹${(amountPaise / 100).toFixed(2)} by ${method}${reference ? ` (${reference})` : ''}` } };
  if (file) payment.receipt = await saveReceipt(file, type);
  let r = null;
  try {
    r = await M.findOneAndUpdate({ _id: doc._id, status: 'RECORDED', $expr: { $lte: [sumExpr, totalExpr] } }, { $inc: { [field]: amountPaise }, $push: { payments: payment, ...histPush } }, { new: true });
  } finally {
    if (!r && payment.receipt) await removeReceipt(payment.receipt.key); // no payment saved: keep no file
  }
  if (!r) throw new ManageError(409, 'The balance changed. Reload and try again.');
  const fin = await settleStatus(kind, r);
  await audit(req, { action: 'PURCHASE_PAYMENT', kind, doc: r, next: { code: payment.code, amountPaise, method, reference }, remarks: `Paid ₹${(amountPaise / 100).toFixed(2)}`, amount: amountPaise / 100 });
  return { purchase: fin, payment: { id: String(payment._id), code: payment.code } };
};

const settleStatus = async (kind, r) => {
  const L = ledger(kind, r);
  const status = payStatusOf(L.paid, L.total);
  if (kind === 'dung') { const bal = Math.max(0, r.amountPaise - L.paid); return summarize(kind, await DungPurchase.findByIdAndUpdate(r._id, { balancePaise: bal, payStatus: status }, { new: true })); }
  if (kind === 'admin') return summarize(kind, await AdminPurchase.findByIdAndUpdate(r._id, { paymentStatus: status }, { new: true }));
  return summarize(kind, await SellerPurchase.findByIdAndUpdate(r._id, { paymentStatus: status }, { new: true }));
};

export const reversePayment = async ({ req, kind, id, paymentId, reason }) => {
  const actor = actorOf(req);
  if (!isSuper(actor)) throw new ManageError(403, 'Only a Super Admin can reverse a payment.');
  if (!String(reason || '').trim()) throw bad('Give a reason for reversing the payment.');
  const { doc } = await load(kind, id, req.scope);
  const p = (doc.payments || []).find((x) => String(x._id) === String(paymentId));
  if (!p) throw new ManageError(404, 'Payment not found.');
  if (p.reversed) throw new ManageError(409, 'This payment is already reversed.');
  const M = { dung: DungPurchase, admin: AdminPurchase, seller: SellerPurchase }[kind];
  const field = kind === 'dung' ? 'cashPaidPaise' : 'paidPaise';
  const hist = kind === 'seller' ? {} : { $push: { history: { at: new Date(), action: 'PAYMENT_REVERSED', by: actor.name, note: `${p.code || 'payment'} ₹${(p.amountPaise / 100).toFixed(2)}: ${text(reason, 300)}` } } };
  const r = await M.findOneAndUpdate({ _id: doc._id, payments: { $elemMatch: { _id: p._id, reversed: false } } }, { $set: { 'payments.$.reversed': true, 'payments.$.reversedAt': new Date(), 'payments.$.reversedBy': actor.name, 'payments.$.reverseReason': text(reason, 300) }, $inc: { [field]: -p.amountPaise }, ...hist }, { new: true });
  if (!r) throw new ManageError(409, 'This payment is already reversed.');
  const fin = await settleStatus(kind, r);
  await audit(req, { action: 'PURCHASE_PAYMENT_REVERSED', kind, doc: r, previous: { code: p.code, amountPaise: p.amountPaise }, remarks: text(reason, 300), amount: p.amountPaise / 100 });
  return fin;
};

// ───────────── edit ─────────────
const headFields = async (b) => {
  if (!b.purchaseHeadId && !b.purchaseSubHeadId) return null;
  const v = await validateActiveHeadPair(b.purchaseHeadId, b.purchaseSubHeadId);
  if (!v.ok) throw bad(v.message);
  return { purchaseHead: v.head._id, purchaseHeadName: v.head.name, purchaseSubHead: v.subHead._id, purchaseSubHeadName: v.subHead.name };
};
const dateOf = (v) => {
  if (!isValidDateString(String(v || ''))) throw bad('Enter a valid purchase date.');
  if (String(v) > istDateString()) throw bad('The purchase date cannot be in the future.');
  return new Date(`${v}T05:30:00+05:30`);
};

export const editPurchase = async ({ req, kind, id, body }) => {
  const actor = actorOf(req);
  const { doc } = await load(kind, id, req.scope);
  const reason = text(body.reason, 300);
  if (!reason) throw bad('Give a reason for the change. It is kept in the history.');
  if (doc.status === 'CANCELLED') throw new ManageError(409, 'A cancelled purchase can not be edited.');
  const before = doc.toObject();
  const set = {};

  if (kind === 'dung') {
    if (body.farmerName !== undefined) { const n = text(body.farmerName, 100); if (!n) throw bad('Enter the farmer\'s name.'); set['farmer.name'] = n; }
    if (body.farmerPhone !== undefined) { const p = text(body.farmerPhone, 20); if (p && !/^[0-9+\-\s]{7,20}$/.test(p)) throw bad('Enter a valid phone number.'); set['farmer.phone'] = p; }
    if (body.village !== undefined) set['farmer.village'] = text(body.village, 100);
    if (body.dungType !== undefined) { if (!DUNG_TYPES.includes(body.dungType)) throw bad('Choose the type of dung.'); set.dungType = body.dungType; }
    if (body.quality !== undefined) { if (body.quality && !QUALITIES.includes(body.quality)) throw bad('Choose a valid quality.'); set.quality = body.quality || ''; }
    if (body.vehicleNo !== undefined) set.vehicleNo = text(body.vehicleNo, 20).toUpperCase();
    if (body.notes !== undefined) set.notes = text(body.notes, 500);
    if (body.purchaseDate !== undefined) { if (!isValidDateString(body.purchaseDate) || body.purchaseDate > istDateString()) throw bad('Enter a valid purchase date.'); set.purchaseDate = body.purchaseDate; }
    const wantsAmount = body.quantity !== undefined || body.rate !== undefined || body.unit !== undefined;
    if (wantsAmount) {
      if (doc.cashPaidPaise > 0 || (doc.biogas?.valuePaise || 0) > 0 || doc.payments.some((p) => !p.reversed)) throw new ManageError(409, 'Quantity, unit and rate can not be changed after a payment or biogas was recorded. Reverse the payments first, or delete and re-enter the purchase.');
      const unit = body.unit || doc.unit; if (!KG[unit]) throw bad('Choose the unit.');
      const qm = body.quantity !== undefined ? toMilli(body.quantity) : doc.quantityMilli;
      const rate = body.rate !== undefined ? money(body.rate, 'Rate') : doc.ratePaise;
      set.unit = unit; set.quantityMilli = qm; set.quantityKgMilli = qm * KG[unit]; set.ratePaise = rate; set.amountPaise = mulDiv(qm, rate, 1000);
      set.balancePaise = set.amountPaise; set.payStatus = 'UNPAID';
    }
  } else {
    if (body.supplierName !== undefined) { const n = text(body.supplierName, 120); if (!n) throw bad('Enter the supplier name.'); set.supplierName = n; }
    if (body.supplierPhone !== undefined) set.supplierPhone = text(body.supplierPhone, 20);
    if (body.invoiceNumber !== undefined) set.invoiceNumber = text(body.invoiceNumber, 60);
    if (body.notes !== undefined) set.notes = text(body.notes, 500);
    if (body.purchaseDate !== undefined) set.purchaseDate = dateOf(body.purchaseDate);
    if (kind === 'admin') {
      if (body.supplierEmail !== undefined) set.supplierEmail = text(body.supplierEmail, 120);
      if (body.supplierAddress !== undefined) set.supplierAddress = text(body.supplierAddress, 250);
    }
    const heads = await headFields(body); if (heads) Object.assign(set, heads);
    if (kind === 'seller') {
      if (body.hsnCode !== undefined) { const h = String(body.hsnCode || '').replace(/\s+/g, ''); if (h && !/^\d{4,8}$/.test(h)) throw bad('HSN code must be 4 to 8 digits.'); set.hsnCode = h; }
      const newPaise = body.unitPrice !== undefined && String(body.unitPrice).trim() !== '' ? money(body.unitPrice, 'Price per unit') : Math.round(Number(doc.unitPrice) * 100);
      let rate = doc.gstPercent ?? null;
      if (body.gstPercent !== undefined && String(body.gstPercent).trim() !== '') { rate = parseGstRate(body.gstPercent); if (rate === undefined) throw bad('GST rate must be a number from 0 to 100.'); }
      const priceChanged = newPaise !== Math.round(Number(doc.unitPrice) * 100);
      const rateChanged = rate !== (doc.gstPercent ?? null);
      if (priceChanged || rateChanged) {
        const taxable = Math.round(doc.quantity * newPaise) / 100;
        const gstAmount = gstOn(taxable, rate);
        const total = Math.round((taxable + gstAmount) * 100) / 100;
        if (total !== doc.totalAmount && ((doc.paidPaise || 0) > 0 || (doc.payments || []).some((p) => !p.reversed))) throw new ManageError(409, 'The price or GST can not be changed after a payment was recorded. Reverse the payments first.');
        if (priceChanged) set.unitPrice = newPaise / 100;
        set.gstPercent = rate; set.gstAmount = gstAmount; set.totalAmount = total;
      }
    }
  }
  if (kind !== 'dung') {
    const sent = body.supplierGstin !== undefined || body.supplierStateCode !== undefined;
    const next = sent ? readSupplierState({ supplierGstin: body.supplierGstin ?? doc.supplierGstin, supplierStateCode: body.supplierStateCode ?? doc.supplierStateCode }) : { supplierGstin: doc.supplierGstin || '', supplierStateCode: doc.supplierStateCode || '' };
    if (next.error) throw bad(next.error);
    const stateChanged = next.supplierGstin !== (doc.supplierGstin || '') || next.supplierStateCode !== (doc.supplierStateCode || '');
    if (stateChanged || set.gstAmount !== undefined) {
      const buyerStateCode = doc.buyerStateCode || (kind === 'admin' ? await companyState(doc.brandId) : stateOfGstin((await Seller.findById(doc.sellerId).select('gstNumber').lean())?.gstNumber));
      Object.assign(set, { supplierGstin: next.supplierGstin, supplierStateCode: next.supplierStateCode, buyerStateCode });
      if (kind === 'admin') {
        const split = splitGstList(doc.lines.map((l) => l.gstPaise), next.supplierStateCode, buyerStateCode);
        Object.assign(set, sumSplit(split));
        split.forEach((x, i) => { set[`lines.${i}.cgstPaise`] = x.cgstPaise; set[`lines.${i}.sgstPaise`] = x.sgstPaise; set[`lines.${i}.igstPaise`] = x.igstPaise; });
      } else {
        Object.assign(set, splitGst(Math.round((set.gstAmount ?? doc.gstAmount ?? 0) * 100), next.supplierStateCode, buyerStateCode));
      }
    }
  }
  if (!Object.keys(set).length) throw bad('Nothing was changed.');
  const changed = Object.keys(set).filter((k) => JSON.stringify(k.split('.').reduce((o, p) => o?.[p], before)) !== JSON.stringify(set[k]));
  if (!changed.length) throw bad('Nothing was changed.');
  const M = { dung: DungPurchase, admin: AdminPurchase, seller: SellerPurchase }[kind];
  const upd = { $set: set };
  if (kind !== 'seller') upd.$push = { history: { at: new Date(), action: 'EDITED', by: actor.name, note: `${changed.join(', ')} — ${reason}` } };
  const r = await M.findByIdAndUpdate(doc._id, upd, { new: true, runValidators: true });
  const pick = (o) => Object.fromEntries(changed.map((k) => [k, k.split('.').reduce((x, p) => x?.[p], o)]));
  await audit(req, { action: 'PURCHASE_EDITED', kind, doc: r, previous: pick(before), next: pick(r.toObject()), remarks: reason });
  return summarize(kind, r);
};

// ───────────── delete (permanent) ─────────────
export const deletePurchase = async ({ req, kind, id, reason }) => {
  const actor = actorOf(req);
  const why = text(reason, 300);
  if (!why) throw bad('Give a reason for deleting. It is kept in the audit log.');
  const { doc } = await load(kind, id, req.scope);
  const snapshot = doc.toObject();

  if (kind === 'admin') {
    if (['PROCESSING', 'CANCELLING'].includes(doc.status)) throw new ManageError(409, 'This purchase is still being processed. Try again in a moment.');
    if (doc.status === 'RECORDED') {
      const claim = await AdminPurchase.findOneAndUpdate({ _id: doc._id, status: 'RECORDED' }, { $set: { status: 'CANCELLING' } }, { new: true });
      if (!claim) throw new ManageError(409, 'This purchase can not be deleted right now.');
      const prods = await Product.find({ _id: { $in: claim.lines.map((l) => l.product) } }).select('ownerAdminId').lean();
      const ownerFor = (pid) => { const pr = prods.find((x) => String(x._id) === String(pid)); return pr?.ownerAdminId ? { kind: 'ADMIN', adminId: pr.ownerAdminId } : { kind: 'PLATFORM', adminId: null }; };
      const done = [];
      for (let i = 0; i < claim.lines.length; i += 1) {
        const l = claim.lines[i]; if (!l.stockApplied) continue;
        const key = `${claim.purchaseId}:${i}:del`;
        // eslint-disable-next-line no-await-in-loop
        const rr = await applyStock({ product: l.product, variantSku: l.variantSku, delta: -l.quantity, refKey: key });
        if (rr.applied || rr.already) { done.push(i); await recordStockMovement(claim, l, i, ownerFor(l.product), 'PURCHASE_REVERSAL', -l.quantity, rr, { id: actor.id, name: actor.name, role: actor.role }, key, `Deleted: ${why}`); continue; } // eslint-disable-line no-await-in-loop
        for (const j of done) { const lj = claim.lines[j]; const k2 = `${claim.purchaseId}:${j}:delundo`; const back = await applyStock({ product: lj.product, variantSku: lj.variantSku, delta: lj.quantity, refKey: k2 }); await recordStockMovement(claim, lj, j, ownerFor(lj.product), 'PURCHASE_ROLLBACK', lj.quantity, back, { id: actor.id, name: actor.name, role: actor.role }, k2, 'Delete stopped'); } // eslint-disable-line no-await-in-loop
        await AdminPurchase.updateOne({ _id: doc._id }, { $set: { status: 'RECORDED' } });
        throw new ManageError(409, `This purchase can not be deleted: part of the stock of "${l.productName}" has already been sold or removed. Adjust the stock manually first.`);
      }
      invalidateProductsCache();
    }
    await AdminPurchase.deleteOne({ _id: doc._id });
  } else if (kind === 'seller') {
    if (doc.status === 'RECORDED' && doc.stockUpdated) {
      if (doc.fromAdminId) throw new ManageError(409, 'This stock was given by an admin. Take it back from the admin\'s stock-transfer screen instead of deleting.');
      const qty = doc.quantity; const v = doc.variantSku;
      const filter = v ? { _id: doc.product, stock: { $gte: qty }, variants: { $elemMatch: { sku: v, stock: { $gte: qty } } } } : { _id: doc.product, stock: { $gte: qty } };
      const dec = v ? { 'variants.$.stock': -qty, stock: -qty } : { stock: -qty };
      const res = await Product.updateOne(filter, { $inc: dec });
      if (!res.modifiedCount) throw new ManageError(409, 'This purchase can not be deleted: part of that stock has already been sold or removed. Adjust the stock manually first.');
      invalidateProductsCache();
    }
    await SellerPurchase.deleteOne({ _id: doc._id });
  } else {
    await DungPurchase.deleteOne({ _id: doc._id });
  }
  const brief = { code: doc.code || doc.purchaseId, status: snapshot.status, total: ledger(kind, snapshot).total, paid: ledger(kind, snapshot).paid, payments: (snapshot.payments || []).length };
  await audit(req, { action: 'PURCHASE_DELETED', kind, doc, previous: { ...brief, snapshot: JSON.parse(JSON.stringify(snapshot)) }, remarks: why, amount: brief.total / 100 });
  return { deleted: true, code: brief.code };
};

// ───────────── view / slip ─────────────
const summarize = (kind, d) => {
  if (kind === 'dung') return { kind, ...shapeDung(d) };
  const o = d.toObject ? d.toObject() : d;
  const L = ledger(kind, o);
  return {
    kind, id: String(o._id), code: o.purchaseId, status: o.status,
    supplierGstin: o.supplierGstin || '', supplierStateCode: o.supplierStateCode || '',
    hsnCode: o.hsnCode || '', gstPercent: o.gstPercent ?? null, gstAmount: o.gstAmount || 0, unitPrice: o.unitPrice ?? null, quantity: o.quantity ?? null,
    supplierName: o.supplierName, supplierPhone: o.supplierPhone || '', supplierEmail: o.supplierEmail || '', supplierAddress: o.supplierAddress || '', invoiceNumber: o.invoiceNumber || '', notes: o.notes || '',
    purchaseDate: o.purchaseDate instanceof Date ? istDateString(o.purchaseDate) : String(o.purchaseDate || '').slice(0, 10), purchaseHeadId: o.purchaseHead ? String(o.purchaseHead) : '', purchaseSubHeadId: o.purchaseSubHead ? String(o.purchaseSubHead) : '', purchaseHeadName: o.purchaseHeadName || '', purchaseSubHeadName: o.purchaseSubHeadName || '', totalPaise: L.total, paidPaise: L.paid, balancePaise: Math.max(0, L.total - L.paid), payStatus: payStatusOf(L.paid, L.total),
    payments: (o.payments || []).map((p) => ({ id: String(p._id), code: p.code, paidOn: p.paidOn, amountPaise: p.amountPaise, method: p.method, reference: p.reference, note: p.note, by: p.by?.name || '', reversed: Boolean(p.reversed), reverseReason: p.reverseReason || '', receipt: publicReceipt(p.receipt) })),
  };
};
export const getPurchase = async ({ kind, id, scope }) => { const { doc } = await load(kind, id, scope); return summarize(kind, doc); };

export const receiptFile = async ({ kind, id, paymentId, scope }) => {
  const { doc } = await load(kind, id, scope);
  const p = (doc.payments || []).find((x) => String(x._id) === String(paymentId));
  if (!p?.receipt?.key) throw new ManageError(404, 'No receipt was uploaded for this payment.');
  const file = receiptPath(p.receipt.key);
  if (!file || !fs.existsSync(file)) throw new ManageError(404, 'The receipt file is missing on the server.');
  return { file, name: p.receipt.name, mime: p.receipt.mime };
};

export const slipData = async ({ kind, id, paymentId, scope }) => {
  const { doc, brandId } = await load(kind, id, scope);
  const p = (doc.payments || []).find((x) => String(x._id) === String(paymentId));
  if (!p) throw new ManageError(404, 'Payment not found.');
  const L = ledger(kind, doc);
  let party = ''; let ref = '';
  if (kind === 'dung') { party = `${doc.farmer.name}${doc.farmer.village ? `, ${doc.farmer.village}` : ''}`; ref = doc.code; }
  else { party = doc.supplierName; ref = doc.purchaseId; }
  const Brand = (await import('../models/Brand.model.js')).default;
  const brand = brandId ? await Brand.findOne({ brandId }).lean() : null;
  return {
    company: { name: brand?.name || 'Savitri', address: [brand?.address, brand?.city, brand?.state].filter(Boolean).join(', '), contact: brand?.contact || '', email: brand?.email || '', gst: brand?.gst || '' },
    kind, party, purchaseRef: ref, purchaseDate: doc.purchaseDate instanceof Date ? doc.purchaseDate.toISOString().slice(0, 10) : String(doc.purchaseDate || ''),
    totalPaise: L.total, paidPaise: L.paid, balancePaise: Math.max(0, L.total - L.paid),
    payment: { code: p.code || String(p._id).slice(-8).toUpperCase(), paidOn: p.paidOn, amountPaise: p.amountPaise, method: p.method, reference: p.reference, note: p.note, by: p.by?.name || '', reversed: Boolean(p.reversed) },
  };
};
