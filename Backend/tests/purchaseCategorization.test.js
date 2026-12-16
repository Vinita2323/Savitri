import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { needFor } from '../src/utils/permissionRules.js';
import PurchaseHead from '../src/models/PurchaseHead.model.js';
import PurchaseSubHead from '../src/models/PurchaseSubHead.model.js';
import AdminPurchase from '../src/models/AdminPurchase.model.js';
import SellerPurchase from '../src/models/SellerPurchase.model.js';
import { validateActiveHeadPair } from '../src/controllers/purchaseHeadController.js';
import { buildCategorizedReport } from '../src/controllers/purchaseReportController.js';

const id1 = new mongoose.Types.ObjectId('66a000000000000000000001');
const id2 = new mongoose.Types.ObjectId('66a000000000000000000002');
const sub1 = new mongoose.Types.ObjectId('66b000000000000000000001');
const sub2 = new mongoose.Types.ObjectId('66b000000000000000000002');
const prod1 = new mongoose.Types.ObjectId('66c000000000000000000001');
const prod2 = new mongoose.Types.ObjectId('66c000000000000000000002');

test('permissionRules covers purchase-heads and categorized purchase reports', () => {
  assert.deepEqual(needFor({ method: 'GET', originalUrl: '/api/purchase-heads' }), ['purchases.view', 'purchases.create']);
  assert.deepEqual(needFor({ method: 'POST', originalUrl: '/api/purchase-heads' }), ['purchases.create', 'purchases.edit']);
  assert.deepEqual(needFor({ method: 'POST', originalUrl: `/api/purchase-heads/${id1}/sub-heads` }), ['purchases.create', 'purchases.edit']);
  assert.deepEqual(needFor({ method: 'PUT', originalUrl: `/api/purchase-heads/${id1}` }), ['purchases.edit']);
  assert.deepEqual(needFor({ method: 'PUT', originalUrl: `/api/purchase-heads/sub-heads/${sub1}` }), ['purchases.edit']);
  assert.deepEqual(needFor({ method: 'DELETE', originalUrl: `/api/purchase-heads/${id1}` }), ['purchases.edit']);
  assert.deepEqual(needFor({ method: 'DELETE', originalUrl: `/api/purchase-heads/sub-heads/${sub1}` }), ['purchases.edit']);
  assert.deepEqual(needFor({ method: 'GET', originalUrl: '/api/admin-purchases/reports/categorized' }), ['purchases.view']);
  assert.deepEqual(needFor({ method: 'GET', originalUrl: '/api/admin-purchases/reports/categorized/export' }), ['purchases.view']);
});

test('purchase schemas include purchaseHead and purchaseSubHead fields', async () => {
  assert.ok(AdminPurchase.schema.path('purchaseHead'));
  assert.ok(AdminPurchase.schema.path('purchaseHeadName'));
  assert.ok(AdminPurchase.schema.path('purchaseSubHead'));
  assert.ok(AdminPurchase.schema.path('purchaseSubHeadName'));

  assert.ok(SellerPurchase.schema.path('purchaseHead'));
  assert.ok(SellerPurchase.schema.path('purchaseHeadName'));
  assert.ok(SellerPurchase.schema.path('purchaseSubHead'));
  assert.ok(SellerPurchase.schema.path('purchaseSubHeadName'));

  const h = new PurchaseHead({ name: '  Packaging   Material  ' });
  await h.validate();
  assert.equal(h.name, 'Packaging Material');
  assert.equal(h.normalizedName, 'packaging material');

  const sh = new PurchaseSubHead({ headId: id1, name: '  Carton  Boxes ' });
  await sh.validate();
  assert.equal(sh.name, 'Carton Boxes');
  assert.equal(sh.normalizedName, 'carton boxes');
});

test('validateActiveHeadPair rejects missing, invalid, inactive, and mismatched pairs', async (t) => {
  assert.equal((await validateActiveHeadPair('', sub1)).ok, false);
  assert.equal((await validateActiveHeadPair(id1, '')).ok, false);

  t.mock.method(PurchaseHead, 'findById', (id) => ({
    select: () => ({
      lean: async () => (String(id) === String(id1) ? { _id: id1, name: 'Packaging', status: 'ACTIVE' } : { _id: id2, name: 'Inactive Head', status: 'INACTIVE' }),
    }),
  }));
  t.mock.method(PurchaseSubHead, 'findById', (id) => ({
    select: () => ({
      lean: async () =>
        String(id) === String(sub1)
          ? { _id: sub1, headId: id1, name: 'Boxes', status: 'ACTIVE' }
          : { _id: sub2, headId: id2, name: 'Other', status: 'ACTIVE' },
    }),
  }));

  const mismatch = await validateActiveHeadPair(id1, sub2);
  assert.equal(mismatch.ok, false);
  assert.match(mismatch.message, /does not belong/);

  const inactive = await validateActiveHeadPair(id2, sub2);
  assert.equal(inactive.ok, false);
  assert.match(inactive.message, /inactive/i);

  const valid = await validateActiveHeadPair(id1, sub1);
  assert.equal(valid.ok, true);
  assert.equal(valid.head.name, 'Packaging');
  assert.equal(valid.subHead.name, 'Boxes');
});

test('buildCategorizedReport aggregates head, sub-head, and product quantities and amounts', async (t) => {
  t.mock.method(PurchaseHead, 'find', () => ({
    select: () => ({
      lean: async () => [{ _id: id1, name: 'Packaging Material', code: 'PKG', status: 'ACTIVE' }],
    }),
  }));
  t.mock.method(PurchaseSubHead, 'find', () => ({
    select: () => ({
      lean: async () => [
        { _id: sub1, headId: id1, name: 'Carton Boxes', code: 'BOX', status: 'ACTIVE' },
        { _id: sub2, headId: id1, name: 'Tape & Labels', code: 'TAPE', status: 'ACTIVE' },
      ],
    }),
  }));
  t.mock.method(AdminPurchase, 'find', () => ({
    select: () => ({
      lean: async () => [
        {
          _id: new mongoose.Types.ObjectId(),
          purchaseId: 'APU-1',
          purchaseHead: id1,
          purchaseHeadName: 'Packaging Material',
          purchaseSubHead: sub1,
          purchaseSubHeadName: 'Carton Boxes',
          totalQuantity: 15,
          subtotalPaise: 150000,
          gstPaise: 0,
          additionalExpensesPaise: 0,
          discountPaise: 0,
          finalPaise: 150000,
          lines: [
            { product: prod1, productName: '5-Ply Box', sku: 'BOX-5', unit: 'pcs', quantity: 10, subtotalPaise: 100000, gstPaise: 0 },
            { product: prod2, productName: '3-Ply Box', sku: 'BOX-3', unit: 'pcs', quantity: 5, subtotalPaise: 50000, gstPaise: 0 },
          ],
        },
      ],
    }),
  }));
  t.mock.method(SellerPurchase, 'find', () => ({
    select: () => ({
      lean: async () => [
        {
          _id: new mongoose.Types.ObjectId(),
          purchaseId: 'PUR-1',
          purchaseHead: id1,
          purchaseHeadName: 'Packaging Material',
          purchaseSubHead: sub1,
          purchaseSubHeadName: 'Carton Boxes',
          product: prod1,
          productName: '5-Ply Box',
          sku: 'BOX-5',
          unit: 'pcs',
          quantity: 4,
          totalAmount: 400,
        },
        {
          _id: new mongoose.Types.ObjectId(),
          purchaseId: 'PUR-2',
          purchaseHead: null,
          purchaseHeadName: '',
          purchaseSubHead: null,
          purchaseSubHeadName: '',
          product: prod2,
          productName: 'Legacy Item',
          sku: 'LEG-1',
          unit: 'pcs',
          quantity: 2,
          totalAmount: 200,
        },
      ],
    }),
  }));

  const report = await buildCategorizedReport({ source: 'all', query: {} });
  assert.equal(report.summary.totalAmount, 2100);
  assert.equal(report.summary.totalQuantity, 21);
  assert.equal(report.summary.purchaseCount, 3);
  assert.equal(report.heads.length, 2);

  const pkg = report.heads.find((h) => h.headId === String(id1));
  assert.equal(pkg.totalAmount, 1900);
  assert.equal(pkg.totalQuantity, 19);
  assert.equal(pkg.subHeads.length, 1);
  assert.equal(pkg.subHeads[0].subHeadName, 'Carton Boxes');

  const box5 = pkg.subHeads[0].products.find((p) => p.productName === '5-Ply Box');
  assert.equal(box5.totalQuantity, 14);
  assert.equal(box5.totalAmount, 1400);
  assert.equal(box5.adminQuantity, 10);
  assert.equal(box5.sellerQuantity, 4);

  const legacy = report.heads.find((h) => h.headId === 'UNCATEGORIZED');
  assert.equal(legacy.totalAmount, 200);
  assert.equal(legacy.totalQuantity, 2);
});
