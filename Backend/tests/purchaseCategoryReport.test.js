import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import AdminPurchase from '../src/models/AdminPurchase.model.js';
import SellerPurchase from '../src/models/SellerPurchase.model.js';
import DungPurchase from '../src/models/DungPurchase.model.js';
import Product from '../src/models/Product.model.js';
import Seller from '../src/models/Seller.model.js';
import Vendor from '../src/models/Vendor.model.js';
import Brand from '../src/models/Brand.model.js';
import { loadTransactions, summarize, rangeOf } from '../src/services/purchaseCategoryReportService.js';
import { toCsv, toExcel } from '../src/controllers/purchaseCategoryReportController.js';

const oid = (n) => new mongoose.Types.ObjectId(`66a0000000000000000000${n}`);
const query = (rows) => ({ select() { return this; }, lean: async () => rows });
const line = (productName, quantity, rupees) => ({ product: oid('10'), productName, sku: `S-${productName}`, unit: 'kg', quantity, unitPricePaise: (rupees / quantity) * 100, gstPercentX100: 0, subtotalPaise: rupees * 100, gstPaise: 0 });
const adminDoc = (n, purchaseId, lines) => ({
  _id: oid(n), adminId: oid('20'), adminName: 'Rahul', adminRole: 'admin', brandId: 'brand_x', purchaseId, supplierName: 'Same Vendor', purchaseDate: new Date('2026-12-24T06:00:00Z'), createdAt: new Date(`2026-12-24T06:0${n.slice(-1)}:00Z`),
  lines, subtotalPaise: lines.reduce((a, l) => a + l.subtotalPaise, 0), finalPaise: lines.reduce((a, l) => a + l.subtotalPaise, 0), paidPaise: 0,
  payments: [{ method: 'UPI', reference: 'TXN1', amountPaise: 100 }, { method: 'CASH', reference: 'WRONG', reversed: true }],
});

const mockAll = (t) => {
  const four = [line('Cooking Oil', 10, 5000), line('Rice', 50, 3000), line('Sugar', 20, 1000), line('Masala', 5, 800)];
  const admin = t.mock.method(AdminPurchase, 'find', () => query([adminDoc('01', 'PUR-001', four), adminDoc('02', 'PUR-002', [line('Rice', 1, 60)])]));
  const seller = t.mock.method(SellerPurchase, 'find', () => query([{ _id: oid('03'), sellerId: oid('30'), purchaseId: 'SP-1', productName: '=HYPERLINK("x")', quantity: 3, unitPrice: 10, totalAmount: 30, supplierName: 'V', purchaseDate: new Date('2026-12-23T20:00:00Z'), paidPaise: 3000 }]));
  const dung = t.mock.method(DungPurchase, 'find', () => query([{ _id: oid('04'), code: 'DNG-1', employeeName: 'Asha', farmer: { name: 'Farmer' }, dungType: 'COW', unit: 'QUINTAL', quantityMilli: 2000, ratePaise: 10000, amountPaise: 20000, cashPaidPaise: 0, purchaseDate: '2026-12-24' }]));
  t.mock.method(Product, 'find', () => query([{ _id: oid('10'), category: 'Grocery', hsnCode: '1006' }]));
  t.mock.method(Seller, 'find', () => query([{ _id: oid('30'), ownerName: 'Meena', businessName: 'Meena Store' }]));
  t.mock.method(Vendor, 'find', () => query([{ nameKey: 'same vendor', brandId: '', gstin: '23ABCDE1234F1Z5' }]));
  t.mock.method(Brand, 'find', () => query([{ brandId: 'brand_x', name: 'Brand X' }]));
  return { admin, seller, dung };
};
const all = { isAll: true };

test('one purchase with four products is one entry; same day and vendor stays separate', async (t) => {
  mockAll(t);
  const list = await loadTransactions({ category: 'admin', scope: all });
  assert.deepEqual(list.map((p) => p.purchaseId).sort(), ['PUR-001', 'PUR-002']);
  const first = list.find((p) => p.purchaseId === 'PUR-001');
  assert.equal(first.totalItems, 4);
  assert.equal(first.grandTotal, 9800);
  assert.equal(first.purchaserName, 'Rahul');
  assert.equal(first.brandName, 'Brand X');
  assert.equal(first.paymentMethod, 'UPI');
  assert.equal(first.transactionReference, 'TXN1');
  assert.equal(first.lines[0].category, 'Grocery');
  assert.equal(first.lines[0].hsnCode, '1006');
  assert.equal(first.lines[0].gstPercent, 0);
  assert.equal(first.vendorGstin, '23ABCDE1234F1Z5');
  assert.deepEqual(summarize(list), { totalPurchases: 2, totalProducts: 5, totalQuantity: 86, totalAmount: 9860, totalTax: 0, totalPaid: 0 });
});

test('each category reads only its own records, with real names and IST dates', async (t) => {
  const spies = mockAll(t);
  const [s] = await loadTransactions({ category: 'seller', scope: all });
  assert.equal(spies.admin.mock.callCount() + spies.dung.mock.callCount(), 0);
  assert.equal(s.purchaserName, 'Meena (Meena Store)');
  assert.equal(s.date, '2026-12-24');
  assert.equal(s.paymentStatus, 'Paid');
  assert.equal(s.lines[0].gstPercent, null); // sellers record no GST: not shown as 0%
  const emp = await loadTransactions({ category: 'employee', scope: all });
  assert.equal(emp[0].purchaserName, 'Asha');
  assert.equal(summarize(emp).totalQuantity, 200);
});

test('search, brand and date filters', async (t) => {
  const spies = mockAll(t);
  const found = await loadTransactions({ category: 'admin', scope: { isAll: false, brandId: 'brand_x' }, query: { search: 'masala', from: '2026-12-01', to: '2026-12-31' } });
  assert.deepEqual(found.map((p) => p.purchaseId), ['PUR-001']);
  const filter = spies.admin.mock.calls[0].arguments[0];
  assert.equal(filter.brandId, 'brand_x');
  assert.equal(filter.status, 'RECORDED');
  assert.equal(filter.purchaseDate.$gte.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.throws(() => rangeOf({ from: '2026-12-31', to: '2026-12-01' }), /after the end date/);
});

test('exports keep grouping and never repeat a grand total', async (t) => {
  mockAll(t);
  const list = await loadTransactions({ category: 'admin', scope: all });
  const rows = toCsv(list).split('\r\n');
  assert.equal(rows.length, 6);
  assert.equal(rows.filter((r) => r.includes('"9800"')).length, 1);
  const wb = toExcel(list, 'Admin Purchase Report', 'x');
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['Purchases', 'Purchase Details']);
  const first = wb.getWorksheet('Purchase Details').getColumn(1).values.filter(Boolean);
  assert.ok(first.includes('PUR-001 total') && first.includes('PUR-002 total'));
  assert.ok(toCsv(await loadTransactions({ category: 'seller', scope: all })).includes(`"'=HYPERLINK`));
});
