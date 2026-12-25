import mongoose from 'mongoose';
import { unitLabel } from '../utils/unitLabel.js';
import AdminPurchase from '../models/AdminPurchase.model.js';
import SellerPurchase from '../models/SellerPurchase.model.js';
import DungPurchase from '../models/DungPurchase.model.js';
import Seller from '../models/Seller.model.js';
import Product from '../models/Product.model.js';
import { hsnLabel, rateLabel } from '../utils/gstFields.js';
import { istDateString, isValidDateString } from './employeeCore.js';
import { istStart, istEnd } from '../utils/reportPeriods.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
/** CGST / SGST / IGST in rupees; null where the states were not known. */
const parts = (x) => ({ cgst: x.cgstPaise == null ? null : r2(x.cgstPaise / 100), sgst: x.sgstPaise == null ? null : r2(x.sgstPaise / 100), igst: x.igstPaise == null ? null : r2(x.igstPaise / 100) });
const rs = (paise) => r2((Number(paise) || 0) / 100);
export const TYPE_LABEL = { admin: 'Admin purchase', seller: 'Seller purchase', dung: 'Dung purchase' };

/** Indian financial year (1 Apr - 31 Mar) that contains `day`. */
export const financialYearOf = (day = istDateString()) => {
  const [y, m] = day.split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return { from: `${start}-04-01`, to: `${start + 1}-03-31`, label: `FY ${start}-${String(start + 1).slice(2)}` };
};

const payStatus = (total, paid) => (paid >= total && total > 0 ? 'Paid' : paid > 0 ? 'Part paid' : 'Unpaid');

/**
 * Everything a CA needs, in rupees: one row per purchase (register), one per item line, the payment log and
 * the roll-ups. Only RECORDED purchases are included (cancelled ones are not an expense).
 */
export const buildRegister = async ({ scope, sellerIds, query = {} }) => {
  const fy = financialYearOf();
  const from = isValidDateString(query.from) ? query.from : fy.from;
  const to = isValidDateString(query.to) ? query.to : istDateString();
  if (from > to) { const e = new Error('The start date is after the end date.'); e.status = 400; throw e; }
  const kind = ['admin', 'seller', 'dung'].includes(query.kind) ? query.kind : 'all';
  const want = (k) => kind === 'all' || kind === k;
  const dateRange = { $gte: istStart(from), $lte: istEnd(to) };
  const brandOnly = scope?.isAll ? {} : { brandId: scope.brandId };

  const [admins, sellers, dungs] = await Promise.all([
    want('admin') ? AdminPurchase.find({ ...brandOnly, status: 'RECORDED', purchaseDate: dateRange }).sort({ purchaseDate: 1, createdAt: 1 }).lean() : [],
    want('seller') ? SellerPurchase.find({ ...(sellerIds ? { sellerId: { $in: sellerIds } } : {}), status: 'RECORDED', purchaseDate: dateRange }).sort({ purchaseDate: 1, createdAt: 1 }).lean() : [],
    want('dung') ? DungPurchase.find({ ...brandOnly, status: 'RECORDED', purchaseDate: { $gte: from, $lte: to } }).sort({ purchaseDate: 1, createdAt: 1 }).lean() : [],
  ]);
  const sellerNames = new Map((await Seller.find({ _id: { $in: [...new Set(sellers.map((s) => String(s.sellerId)))] } }).select('businessName').lean()).map((s) => [String(s._id), s.businessName || '']));

  const rows = []; const items = []; const payments = [];
  // admin lines saved before HSN was recorded fall back to the product's code
  const productIds = [...new Set(admins.flatMap((p) => p.lines.filter((l) => !l.hsnCode).map((l) => String(l.product))))];
  const productHsn = new Map((productIds.length ? await Product.find({ _id: { $in: productIds } }).select('hsnCode').lean() : []).map((x) => [String(x._id), x.hsnCode || '']));
  const hsnOf = (l) => l.hsnCode || productHsn.get(String(l.product)) || '';
  const pushPays = (doc, voucher, type, party) => (doc.payments || []).filter((p) => !p.reversed).forEach((p) => payments.push({ date: p.paidOn || istDateString(p.at), voucher, type: TYPE_LABEL[type], party, method: String(p.method || '').replace(/_/g, ' '), reference: p.reference || '', amount: rs(p.amountPaise), by: p.by?.name || '' }));

  for (const p of admins) {
    const total = rs(p.finalPaise); const paid = rs(p.paidPaise);
    const names = p.lines.map((l) => l.productName);
    rows.push({ ...parts(p), type: 'admin', date: istDateString(p.purchaseDate), voucher: p.purchaseId, party: p.supplierName, phone: p.supplierPhone || '', invoiceNo: p.invoiceNumber || '', head: p.purchaseHeadName || 'Uncategorised', subHead: p.purchaseSubHeadName || '', items: names.join(', '), hsn: hsnLabel(p.lines.map(hsnOf)), gstRate: rateLabel(p.lines.map((l) => (l.gstPercentX100 || 0) / 100)), qty: p.totalQuantity || p.lines.reduce((t, l) => t + l.quantity, 0), taxable: rs(p.subtotalPaise), gst: rs(p.gstPaise), other: rs(p.additionalExpensesPaise), discount: rs(p.discountPaise), total, paid, balance: r2(Math.max(0, total - paid)), status: payStatus(total, paid), by: p.adminName || '', notes: p.notes || '' });
    p.lines.forEach((l) => items.push({ ...parts(l), date: istDateString(p.purchaseDate), voucher: p.purchaseId, type: TYPE_LABEL.admin, party: p.supplierName, product: l.productName + (l.variantTitle ? ` (${l.variantTitle})` : ''), sku: l.variantSku || l.sku || '', hsn: hsnOf(l), unit: unitLabel(l.unit), qty: l.quantity, rate: rs(l.unitPricePaise), taxable: rs(l.subtotalPaise), gstPct: (l.gstPercentX100 || 0) / 100, gst: rs(l.gstPaise), total: rs((l.subtotalPaise || 0) + (l.gstPaise || 0)) }));
    pushPays(p, p.purchaseId, 'admin', p.supplierName);
  }
  for (const p of sellers) {
    const total = r2(p.totalAmount); const paid = rs(p.paidPaise);
    const buyer = sellerNames.get(String(p.sellerId)) || 'Seller';
    rows.push({ ...parts(p), type: 'seller', date: istDateString(p.purchaseDate), voucher: p.purchaseId, party: p.supplierName || '(not entered)', phone: p.supplierPhone || '', invoiceNo: p.invoiceNumber || '', head: p.purchaseHeadName || 'Uncategorised', subHead: p.purchaseSubHeadName || '', items: p.productName, hsn: p.hsnCode || '', gstRate: rateLabel([p.gstPercent]), qty: p.quantity, taxable: r2(total - (p.gstAmount || 0)), gst: r2(p.gstAmount || 0), other: 0, discount: 0, total, paid, balance: r2(Math.max(0, total - paid)), status: payStatus(total, paid), by: buyer, notes: p.notes || '' });
    items.push({ ...parts(p), date: istDateString(p.purchaseDate), voucher: p.purchaseId, type: TYPE_LABEL.seller, party: p.supplierName || '', product: p.productName + (p.variantTitle ? ` (${p.variantTitle})` : ''), sku: p.variantSku || p.sku || '', hsn: p.hsnCode || '', unit: p.unit || '', qty: p.quantity, rate: r2(p.unitPrice), taxable: r2(total - (p.gstAmount || 0)), gstPct: p.gstPercent ?? null, gst: r2(p.gstAmount || 0), total });
    pushPays(p, p.purchaseId, 'seller', p.supplierName || '');
  }
  for (const p of dungs) {
    const total = rs(p.amountPaise); const paid = rs((p.cashPaidPaise || 0) + (p.biogas?.valuePaise || 0));
    const qty = (p.quantityMilli || 0) / 1000;
    rows.push({ type: 'dung', date: p.purchaseDate, voucher: p.code, party: p.farmer?.name || '', phone: p.farmer?.phone || '', invoiceNo: '', head: 'Dung', subHead: p.dungType || '', items: `${p.dungType} dung${p.quality ? ` (${p.quality})` : ''}`, hsn: '', gstRate: '', qty, taxable: total, gst: 0, other: 0, discount: 0, total, paid, balance: rs(p.balancePaise), status: payStatus(total, paid), by: p.employeeName || '', notes: p.notes || '' });
    items.push({ date: p.purchaseDate, voucher: p.code, type: TYPE_LABEL.dung, party: p.farmer?.name || '', product: `${p.dungType} dung${p.quality ? ` (${p.quality})` : ''}`, sku: '', hsn: '', unit: p.unit || '', qty, rate: rs(p.ratePaise), taxable: total, gstPct: null, gst: 0, total });
    pushPays(p, p.code, 'dung', p.farmer?.name || '');
  }
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  payments.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const sumOf = (list) => ({ count: list.length, taxable: r2(list.reduce((t, x) => t + x.taxable, 0)), gst: r2(list.reduce((t, x) => t + x.gst, 0)), cgst: r2(list.reduce((t, x) => t + (x.cgst || 0), 0)), sgst: r2(list.reduce((t, x) => t + (x.sgst || 0), 0)), igst: r2(list.reduce((t, x) => t + (x.igst || 0), 0)), other: r2(list.reduce((t, x) => t + x.other, 0)), discount: r2(list.reduce((t, x) => t + x.discount, 0)), total: r2(list.reduce((t, x) => t + x.total, 0)), paid: r2(list.reduce((t, x) => t + x.paid, 0)), balance: r2(list.reduce((t, x) => t + x.balance, 0)) });
  const groupBy = (list, keyFn) => { const m = new Map(); for (const x of list) { const k = keyFn(x); m.set(k, [...(m.get(k) || []), x]); } return [...m.entries()].map(([key, l]) => ({ key, ...sumOf(l) })); };
  const gstMap = new Map();
  for (const it of items) { if (it.gstPct === null) continue; const k = it.gstPct; const g = gstMap.get(k) || { rate: k, taxable: 0, gst: 0, cgst: 0, sgst: 0, igst: 0 }; g.cgst = r2(g.cgst + (it.cgst || 0)); g.sgst = r2(g.sgst + (it.sgst || 0)); g.igst = r2(g.igst + (it.igst || 0)); g.taxable = r2(g.taxable + it.taxable); g.gst = r2(g.gst + it.gst); gstMap.set(k, g); }

  return {
    meta: { from, to, kind, brandName: scope?.isAll ? 'All brands' : (scope?.brand?.name || scope?.brandId || ''), generatedAt: new Date(), fy: financialYearOf(to).label },
    totals: sumOf(rows),
    byType: ['admin', 'seller', 'dung'].filter(want).map((k) => ({ key: TYPE_LABEL[k], ...sumOf(rows.filter((r) => r.type === k)) })),
    byStatus: groupBy(rows, (r) => r.status),
    bySupplier: groupBy(rows, (r) => r.party).sort((a, b) => b.total - a.total),
    byHead: groupBy(rows, (r) => r.head).sort((a, b) => b.total - a.total),
    byMonth: groupBy(rows, (r) => r.date.slice(0, 7)).sort((a, b) => (a.key < b.key ? -1 : 1)),
    gstSummary: [...gstMap.values()].sort((a, b) => a.rate - b.rate),
    rows, items, payments,
  };
};
