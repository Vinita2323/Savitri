import mongoose from 'mongoose';
import { unitLabel } from '../utils/unitLabel.js';
import { companyGstins } from './companyGst.js';
import AdminPurchase from '../models/AdminPurchase.model.js';
import SellerPurchase from '../models/SellerPurchase.model.js';
import DungPurchase from '../models/DungPurchase.model.js';
import Seller from '../models/Seller.model.js';
import Admin from '../models/Admin.model.js';
import Employee from '../models/Employee.model.js';
import Product from '../models/Product.model.js';
import Vendor from '../models/Vendor.model.js';
import Brand from '../models/Brand.model.js';
import { nameKey } from '../controllers/vendorController.js';
import { istDateString, isValidDateString } from './employeeCore.js';
import { istStart, istEnd } from '../utils/reportPeriods.js';

/**
 * Read-only, purchase-wise view of the three kinds of buyers. One stored purchase record = one transaction:
 *   admin    -> AdminPurchase (one record, many product lines)
 *   seller   -> SellerPurchase (one record per product; nothing links records to each other)
 *   employee -> DungPurchase (one record per collection from a farmer)
 * Records are never merged by date, buyer or vendor. Cancelled purchases are left out. Money is added up in paise.
 */
export const CATEGORIES = ['admin', 'seller', 'employee'];
export const CATEGORY_LABEL = { admin: 'Admin Purchases', seller: 'Seller Purchases', employee: 'Employee Purchases' };

const rs = (paise) => Math.round(Number(paise) || 0) / 100;
const toPaise = (rupees) => Math.round((Number(rupees) || 0) * 100);
const qty3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
const words = (s) => String(s || '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bUpi\b/, 'UPI');
const uniq = (list) => [...new Set(list.filter(Boolean))];
const payStatus = (total, paid) => (total > 0 && paid >= total ? 'Paid' : paid > 0 ? 'Part paid' : 'Unpaid');

export const rangeOf = (query = {}) => {
  const from = isValidDateString(query.from) ? query.from : '';
  const to = isValidDateString(query.to) ? query.to : '';
  if (from && to && from > to) { const e = new Error('The start date is after the end date.'); e.status = 400; throw e; }
  return { from, to };
};

const dateMatch = ({ from, to }) => (from || to ? { purchaseDate: { ...(from ? { $gte: istStart(from) } : {}), ...(to ? { $lte: istEnd(to) } : {}) } } : {});
const dayMatch = ({ from, to }) => (from || to ? { purchaseDate: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } } : {}); // DungPurchase stores "YYYY-MM-DD"

const liveRefs = (doc) => (doc.payments || []).filter((p) => !p.reversed);
const paymentInfo = (doc, ownMethod = '') => {
  const pays = liveRefs(doc);
  return {
    paymentMethod: uniq([ownMethod, ...pays.map((p) => p.method)].map(words)).join(', '),
    transactionReference: uniq(pays.map((p) => p.reference)).join(', '),
  };
};

const byId = async (Model, ids, fields) => {
  const wanted = uniq(ids.map((x) => String(x || ''))).filter((x) => mongoose.Types.ObjectId.isValid(x));
  if (!wanted.length) return new Map();
  return new Map((await Model.find({ _id: { $in: wanted } }).select(fields).lean()).map((d) => [String(d._id), d]));
};


/** GSTIN saved on the Vendors page, matched by vendor name; the purchase's own brand wins over an all-brand vendor. */
const vendorGstins = async (docs) => {
  const keys = uniq(docs.map((d) => nameKey(d.supplierName)));
  if (!keys.length) return () => '';
  const vendors = await Vendor.find({ nameKey: { $in: keys }, gstin: { $ne: '' } }).select('nameKey brandId gstin').lean();
  return (name, brandId = '') => {
    const same = vendors.filter((v) => v.nameKey === nameKey(name));
    return (same.find((v) => v.brandId === brandId) || same.find((v) => !v.brandId))?.gstin || '';
  };
};

/** Brand names for the brand each purchase was made under ('' when none was recorded, e.g. the consolidated view). */
const brandNames = async (ids) => {
  const wanted = uniq(ids);
  if (!wanted.length) return () => '';
  const map = new Map((await Brand.find({ brandId: { $in: wanted } }).select('brandId name').lean()).map((b) => [b.brandId, b.name]));
  return (id) => map.get(id) || '';
};

/** Every derived transaction field in one place, so the three categories can not drift apart. */
const finish = (t) => {
  const totalPaise = t.totalPaise;
  const paidPaise = t.paidPaise;
  return {
    ...t,
    totalItems: t.lines.length,
    totalQuantity: qty3(t.lines.reduce((a, l) => a + l.quantity, 0)),
    subtotal: rs(t.subtotalPaise), tax: rs(t.taxPaise), otherCharges: rs(t.otherPaise), discount: rs(t.discountPaise),
    grandTotal: rs(totalPaise), paid: rs(paidPaise), balance: rs(Math.max(0, totalPaise - paidPaise)),
    paymentStatus: payStatus(totalPaise, paidPaise),
  };
};

const loadAdmin = async ({ brandOnly, range, extra }) => {
  const companyGstin = await companyGstins();
  const docs = await AdminPurchase.find({ ...brandOnly, ...extra, status: 'RECORDED', ...dateMatch(range) }).lean();
  const [products, admins, gstinOf, brandOf] = await Promise.all([
    byId(Product, docs.flatMap((d) => d.lines.map((l) => l.product)), 'category hsnCode'),
    byId(Admin, docs.filter((d) => !d.adminName).map((d) => d.adminId), 'name email'),
    vendorGstins(docs),
    brandNames(docs.map((d) => d.brandId)),
  ]);
  return docs.map((d) => {
    const admin = admins.get(String(d.adminId));
    return finish({
      id: String(d._id), createdAt: d.createdAt, purchaseId: d.purchaseId, invoiceNumber: d.invoiceNumber || '', date: istDateString(d.purchaseDate), brandName: brandOf(d.brandId),
      purchaserName: d.adminName || admin?.name || admin?.email || 'Name not recorded',
      purchaserRole: String(d.adminRole || '').replace(/-/g, '_') === 'super_admin' ? 'Super Admin' : 'Admin',
      vendorName: d.supplierName || '', vendorPhone: d.supplierPhone || '', vendorGstin: d.supplierGstin || gstinOf(d.supplierName, d.brandId), purchaserGstin: companyGstin(d.brandId), ...paymentInfo(d, d.paymentMethod), notes: d.notes || '',
      cgst: d.cgstPaise == null ? null : rs(d.cgstPaise), sgst: d.sgstPaise == null ? null : rs(d.sgstPaise), igst: d.igstPaise == null ? null : rs(d.igstPaise),
      subtotalPaise: d.subtotalPaise || 0, taxPaise: d.gstPaise || 0, otherPaise: d.additionalExpensesPaise || 0, discountPaise: d.discountPaise || 0,
      totalPaise: d.finalPaise || 0, paidPaise: d.paidPaise || 0,
      lines: d.lines.map((l) => ({
        productName: l.productName + (l.variantTitle ? ` (${l.variantTitle})` : ''), sku: l.variantSku || l.sku || '', hsnCode: l.hsnCode || products.get(String(l.product))?.hsnCode || '',
        category: products.get(String(l.product))?.category || d.purchaseHeadName || '', quantity: l.quantity, unit: unitLabel(l.unit),
        price: rs(l.unitPricePaise), amount: rs(l.subtotalPaise), gstPercent: (l.gstPercentX100 || 0) / 100, gst: rs(l.gstPaise), cgst: l.cgstPaise == null ? null : rs(l.cgstPaise), sgst: l.sgstPaise == null ? null : rs(l.sgstPaise), igst: l.igstPaise == null ? null : rs(l.igstPaise),
      })),
    });
  });
};

const loadSeller = async ({ sellerIds, range, extra }) => {
  const docs = await SellerPurchase.find({ $and: [sellerIds ? { sellerId: { $in: sellerIds } } : {}, extra], status: 'RECORDED', ...dateMatch(range) }).lean();
  const [sellers, products, gstinOf] = await Promise.all([byId(Seller, docs.map((d) => d.sellerId), 'businessName ownerName gstNumber brandId'), byId(Product, docs.map((d) => d.product), 'hsnCode'), vendorGstins(docs)]);
  const brandOf = await brandNames([...sellers.values()].map((x) => x.brandId));
  return docs.map((d) => {
    const s = sellers.get(String(d.sellerId));
    const totalPaise = toPaise(d.totalAmount);
    const name = s ? uniq([s.ownerName, s.businessName]) : [];
    return finish({
      id: String(d._id), createdAt: d.createdAt, purchaseId: d.purchaseId, invoiceNumber: d.invoiceNumber || '', date: istDateString(d.purchaseDate), brandName: brandOf(s?.brandId),
      purchaserName: name.length > 1 ? `${name[0]} (${name[1]})` : name[0] || 'Seller account removed', purchaserRole: 'Seller',
      vendorName: d.supplierName || '', vendorPhone: d.supplierPhone || '', vendorGstin: d.supplierGstin || gstinOf(d.supplierName, s?.brandId), purchaserGstin: String(s?.gstNumber || '').toUpperCase(), ...paymentInfo(d), notes: d.notes || '',
      cgst: d.cgstPaise == null ? null : rs(d.cgstPaise), sgst: d.sgstPaise == null ? null : rs(d.sgstPaise), igst: d.igstPaise == null ? null : rs(d.igstPaise),
      subtotalPaise: totalPaise - toPaise(d.gstAmount), taxPaise: toPaise(d.gstAmount), otherPaise: 0, discountPaise: 0, totalPaise, paidPaise: d.paidPaise || 0,
      lines: [{
        productName: d.productName + (d.variantTitle ? ` (${d.variantTitle})` : ''), sku: d.variantSku || d.sku || '', category: d.category || d.purchaseHeadName || '', hsnCode: d.hsnCode || products.get(String(d.product))?.hsnCode || '',
        quantity: d.quantity, unit: unitLabel(d.unit), price: Number(d.unitPrice) || 0, amount: rs(totalPaise - toPaise(d.gstAmount)), gstPercent: d.gstPercent ?? null, gst: Number(d.gstAmount) || 0, // null = entered without GST
        cgst: d.cgstPaise == null ? null : rs(d.cgstPaise), sgst: d.sgstPaise == null ? null : rs(d.sgstPaise), igst: d.igstPaise == null ? null : rs(d.igstPaise),
      }],
    });
  });
};

const loadEmployee = async ({ brandOnly, range, extra }) => {
  const companyGstin = await companyGstins();
  const docs = await DungPurchase.find({ ...brandOnly, ...extra, status: 'RECORDED', ...dayMatch(range) }).lean();
  const employees = await byId(Employee, docs.filter((d) => !d.employeeName).map((d) => d.employee), 'name');
  const brandOf = await brandNames(docs.map((d) => d.brandId));
  return docs.map((d) => {
    const totalPaise = d.amountPaise || 0;
    const paidPaise = (d.cashPaidPaise || 0) + (d.biogas?.valuePaise || 0);
    const quantity = (d.quantityMilli || 0) / 1000;
    const info = paymentInfo(d);
    if (d.biogas?.valuePaise) info.paymentMethod = uniq([info.paymentMethod, 'Biogas']).join(', ');
    return finish({
      id: String(d._id), createdAt: d.createdAt, purchaseId: d.code, invoiceNumber: '', date: d.purchaseDate, brandName: brandOf(d.brandId),
      purchaserName: d.employeeName || employees.get(String(d.employee))?.name || 'Name not recorded', purchaserRole: 'Employee',
      vendorName: d.farmer?.name || '', vendorPhone: d.farmer?.phone || '', vendorGstin: '', purchaserGstin: companyGstin(d.brandId), ...info, notes: d.notes || '',
      subtotalPaise: totalPaise, taxPaise: 0, otherPaise: 0, discountPaise: 0, totalPaise, paidPaise,
      lines: [{
        productName: `${words(d.dungType)} dung${d.quality ? ` (${words(d.quality)})` : ''}`, sku: '', category: 'Dung', hsnCode: '', quantity, unit: words(d.unit),
        price: rs(d.ratePaise), amount: rs(totalPaise), gstPercent: null, gst: 0,
      }],
    });
  });
};

const LOADERS = { admin: loadAdmin, seller: loadSeller, employee: loadEmployee };

const matches = (t, needle) =>
  [t.purchaseId, t.invoiceNumber, t.purchaserName, t.vendorName, ...t.lines.map((l) => l.productName)].some((v) => String(v).toLowerCase().includes(needle));

/**
 * Transactions of ONE category, newest first, filtered by date range and search.
 * scope: req.scope. sellerIds: null = every seller, else the sellers of the selected brand.
 */
export const loadTransactions = async ({ category, scope, sellerIds = null, query = {}, extra = {} }) => {
  const range = rangeOf(query);
  const brandOnly = scope?.isAll ? {} : { brandId: scope.brandId };
  let list = await LOADERS[category]({ brandOnly, sellerIds, range, extra });
  const needle = String(query.search || '').trim().slice(0, 80).toLowerCase();
  if (needle) list = list.filter((t) => matches(t, needle));
  return list.sort((a, b) => b.date.localeCompare(a.date) || new Date(b.createdAt) - new Date(a.createdAt));
};

export const summarize = (list) => ({
  totalPurchases: new Set(list.map((t) => t.purchaseId)).size,
  totalProducts: list.reduce((a, t) => a + t.lines.length, 0),
  // dung is weighed in kg, quintal or tonne, so those quantities are converted to kg before adding
  totalQuantity: qty3(list.reduce((a, t) => a + t.lines.reduce((b, l) => b + l.quantity * ({ Quintal: 100, Tonne: 1000 }[t.purchaserRole === 'Employee' ? l.unit : ''] || 1), 0), 0)),
  totalAmount: rs(list.reduce((a, t) => a + t.totalPaise, 0)),
  totalTax: rs(list.reduce((a, t) => a + t.taxPaise, 0)),
  totalPaid: rs(list.reduce((a, t) => a + t.paidPaise, 0)),
});

/** The transaction as sent to the browser (the internal paise fields are dropped). */
export const publicShape = (t) => {
  const { subtotalPaise, taxPaise, otherPaise, discountPaise, totalPaise, paidPaise, createdAt, ...rest } = t;
  return rest;
};
