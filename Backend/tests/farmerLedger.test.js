import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Farmer, GasReading, FarmerPayment } from '../src/models/FarmerLog.model.js';
import DungPurchase from '../src/models/DungPurchase.model.js';
import FarmerOpeningBalance from '../src/models/FarmerOpeningBalance.model.js';
import BiogasSale from '../src/models/BiogasSale.model.js';
import PaymentAllocation from '../src/models/PaymentAllocation.model.js';
import {
  computeFifoPlan,
  readingEffectiveBalance,
  createOpeningBalance,
  convertLegacyOpeningBalance,
  adjustOpeningBalance,
  createBiogasSale,
  previewPayment,
  collectPayment,
  getFarmerLedger,
  getLedgerReports,
} from '../src/services/farmerLedgerService.js';
import { cancelPayment } from '../src/services/farmerLogService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;
const TEST_BRAND = `__TEST_LEDGER_${Date.now()}__`;
const TEST_EMP_ID = new mongoose.Types.ObjectId();
const who = { scope: { isAll: false, brandId: TEST_BRAND }, actor: { id: 'test-admin', name: 'Test Admin', role: 'super_admin' } };

const makeFarmer = async (name, extra = {}) =>
  Farmer.create({
    brandId: TEST_BRAND,
    brandName: 'Test Brand',
    name,
    nameKey: name.toLowerCase(),
    phone: extra.phone || '',
    type: extra.type || 'BOTH',
    openingDuePaise: extra.openingDuePaise || 0,
    gasRatePaise: 2500,
    createdBy: who.actor,
  });

const makeDung = async (farmer, code, purchaseDate, amountPaise, dueDate = '') =>
  DungPurchase.create({
    code,
    employee: TEST_EMP_ID,
    employeeName: 'Test Emp',
    brandId: TEST_BRAND,
    brandName: 'Test Brand',
    purchaseDate,
    dueDate,
    farmerRef: farmer._id,
    farmer: { name: farmer.name, phone: farmer.phone || '', village: '' },
    quantityMilli: 100000,
    unit: 'KG',
    quantityKgMilli: 100000,
    ratePaise: Math.max(1, Math.round(amountPaise / 100)),
    amountPaise,
    cashPaidPaise: 0,
    balancePaise: amountPaise,
    payStatus: 'UNPAID',
    status: 'RECORDED',
  });

// ───────────────────────────────────────────────────────────────────────────
// PURE UNIT TESTS
// ───────────────────────────────────────────────────────────────────────────

test('unit: computeFifoPlan allocates Ramesh Patel ₹8,000 oldest-first across opening + current', () => {
  const entries = [
    { targetKind: 'OPENING_DUNG', targetId: '1', targetCode: 'OPN-1', label: 'Prev dung', category: 'DUNG', isOpening: true, entryDate: '2026-01-01', dueDateUsed: '2026-01-01', balancePaise: 500000 },
    { targetKind: 'OPENING_BIOGAS', targetId: '2', targetCode: 'OPN-2', label: 'Prev biogas', category: 'BIOGAS', isOpening: true, entryDate: '2026-01-02', dueDateUsed: '2026-01-02', balancePaise: 200000 },
    { targetKind: 'DUNG_PURCHASE', targetId: '3', targetCode: 'DNG-1', label: 'New dung', category: 'DUNG', isOpening: false, entryDate: '2026-02-01', dueDateUsed: '2026-02-01', balancePaise: 200000 },
    { targetKind: 'BIOGAS_SALE', targetId: '4', targetCode: 'BGS-1', label: 'New biogas', category: 'BIOGAS', isOpening: false, entryDate: '2026-02-02', dueDateUsed: '2026-02-02', balancePaise: 100000 },
  ];
  const { allocations, unallocatedPaise } = computeFifoPlan(entries, 800000);
  assert.equal(unallocatedPaise, 0);
  assert.deepEqual(
    allocations.map((a) => [a.targetCode, a.amountPaise, a.newBalancePaise]),
    [
      ['OPN-1', 500000, 0],
      ['OPN-2', 200000, 0],
      ['DNG-1', 100000, 100000],
    ]
  );
});

test('unit: readingEffectiveBalance handles legacy null balancePaise', () => {
  assert.equal(readingEffectiveBalance({ amountPaise: 25000, paidPaise: 0, balancePaise: null }), 25000);
  assert.equal(readingEffectiveBalance({ amountPaise: 25000, paidPaise: 10000, balancePaise: undefined }), 15000);
  assert.equal(readingEffectiveBalance({ amountPaise: 25000, paidPaise: 25000, balancePaise: 0 }), 0);
});

// ───────────────────────────────────────────────────────────────────────────
// LIVE MONGODB TRANSACTION INTEGRATION TESTS (ISOLATED TEST BRAND ONLY)
// ───────────────────────────────────────────────────────────────────────────

const canRunDb = Boolean(MONGO_URI);

before(async () => {
  if (!canRunDb) return;
  await mongoose.connect(MONGO_URI);
  await Promise.all([
    FarmerOpeningBalance.init(),
    BiogasSale.init(),
    PaymentAllocation.init(),
    FarmerPayment.init(),
  ]);
});

after(async () => {
  if (!canRunDb || mongoose.connection.readyState === 0) return;
  await Promise.all([
    PaymentAllocation.deleteMany({ brandId: TEST_BRAND }),
    FarmerPayment.deleteMany({ brandId: TEST_BRAND }),
    FarmerOpeningBalance.deleteMany({ brandId: TEST_BRAND }),
    BiogasSale.deleteMany({ brandId: TEST_BRAND }),
    DungPurchase.deleteMany({ brandId: TEST_BRAND }),
    GasReading.deleteMany({ brandId: TEST_BRAND }),
    Farmer.deleteMany({ brandId: TEST_BRAND }),
  ]);
  await mongoose.disconnect();
});

test('integration: scenarios 1-4, 7 — Ramesh Patel ₹8,000 combined settlement & separate defaults', { skip: !canRunDb }, async () => {
  const f = await makeFarmer('Ramesh Patel', { phone: '9000000001' });

  await createOpeningBalance(who, String(f._id), { type: 'DUNG_PURCHASE', amount: '5000', entryDate: '2026-01-01', dueDate: '2026-01-01' });
  await createOpeningBalance(who, String(f._id), { type: 'BIOGAS_SALE', amount: '2000', entryDate: '2026-01-02', dueDate: '2026-01-02' });
  await makeDung(f, `DNG-${Date.now()}-1`, '2026-02-01', 200000, '2026-02-01');
  await createBiogasSale(who, { farmerId: String(f._id), saleDate: '2026-02-02', dueDate: '2026-02-02', amount: '1000' });

  // Preview in default separate BIOGAS_RECEIVABLE mode: only ₹3,000 eligible!
  const bioPreview = await previewPayment(who, String(f._id), { mode: 'BIOGAS_RECEIVABLE', amount: '4000' });
  assert.equal(bioPreview.totalEligibleOutstandingPaise, 300000);
  assert.equal(bioPreview.valid, false);

  // Preview in explicit COMBINED mode: ₹10,000 eligible, ₹8,000 allowed (> any single transaction)!
  const combPreview = await previewPayment(who, String(f._id), { mode: 'COMBINED', amount: '8000' });
  assert.equal(combPreview.valid, true);
  assert.equal(combPreview.totalEligibleOutstandingPaise, 1000000);
  assert.equal(combPreview.remainingDungOutstandingPaise, 100000);
  assert.equal(combPreview.remainingBiogasOutstandingPaise, 100000);

  // Collect without proof (proof is optional!)
  const res = await collectPayment(who, String(f._id), {
    mode: 'COMBINED',
    amount: '8000',
    date: '2026-02-10',
    method: 'CASH',
    idempotencyKey: 'ramesh-8000-key',
  }, null);

  assert.equal(res.duplicate, false);
  assert.equal(res.allocations.length, 3);
  assert.equal(res.balancesAfter.dungPayablePaise, 100000);
  assert.equal(res.balancesAfter.biogasReceivablePaise, 100000);

  // Scenario 10b: Duplicate idempotency request must return duplicate: true without reallocating
  const dup = await collectPayment(who, String(f._id), {
    mode: 'COMBINED',
    amount: '8000',
    date: '2026-02-10',
    method: 'CASH',
    idempotencyKey: 'ramesh-8000-key',
  }, null);
  assert.equal(dup.duplicate, true);
  assert.equal(dup.payment.id, res.payment.id);

  // Scenario 8: Paying more than remaining eligible (₹2,000) is rejected
  await assert.rejects(
    () => collectPayment(who, String(f._id), { mode: 'COMBINED', amount: '2500', date: '2026-02-11', method: 'CASH' }, null),
    /exceeds the total eligible outstanding/i
  );

  // Scenario 9: Second partial payment clears remaining dung payable in separate DUNG_PAYABLE mode
  const res2 = await collectPayment(who, String(f._id), { mode: 'DUNG_PAYABLE', amount: '1000', date: '2026-02-12', method: 'UPI', reference: 'UTR123456' }, null);
  assert.equal(res2.balancesAfter.dungPayablePaise, 0);
  assert.equal(res2.balancesAfter.biogasReceivablePaise, 100000);

  // Scenario 13: Reports separate opening balances from regular purchases/sales
  const report = await getLedgerReports(who, { farmerId: String(f._id) });
  assert.equal(report.totals.openingDungPaise, 500000);
  assert.equal(report.totals.openingBiogasPaise, 200000);
  assert.equal(report.totals.dungPurchasesPaise, 200000);
  assert.equal(report.totals.biogasSalesPaise, 100000);
  assert.equal(report.totals.pendingDungPayablePaise, 0);
  assert.equal(report.totals.pendingBiogasReceivablePaise, 100000);

  // Reversing/cancelling the second payment restores Dung Payable atomically
  await cancelPayment(who, res2.payment.id, 'Entered wrong amount');
  const afterCancel = await getFarmerLedger(who, String(f._id));
  assert.equal(afterCancel.balances.dungPayablePaise, 100000);
  assert.equal(afterCancel.balances.biogasReceivablePaise, 100000);
});

test('integration: scenario 10 — concurrent double-collection race allocates only once', { skip: !canRunDb }, async () => {
  const f = await makeFarmer('Concurrent Farmer', { phone: '9000000002' });
  await createOpeningBalance(who, String(f._id), { type: 'BIOGAS_SALE', amount: '3000', entryDate: '2026-01-01' });

  const results = await Promise.allSettled([
    collectPayment(who, String(f._id), { mode: 'BIOGAS_RECEIVABLE', amount: '3000', date: '2026-02-01', method: 'CASH', idempotencyKey: 'race-1' }, null),
    collectPayment(who, String(f._id), { mode: 'BIOGAS_RECEIVABLE', amount: '3000', date: '2026-02-01', method: 'CASH', idempotencyKey: 'race-2' }, null),
  ]);

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1, 'Exactly one concurrent collection should succeed');
  assert.equal(rejected.length, 1, 'The losing concurrent collection must fail cleanly');

  const ledger = await getFarmerLedger(who, String(f._id));
  assert.equal(ledger.balances.biogasReceivablePaise, 0);
  const activeAllocs = await PaymentAllocation.find({ farmer: f._id, status: 'ACTIVE' }).lean();
  assert.equal(activeAllocs.reduce((s, a) => s + a.amountPaise, 0), 300000);
});

test('integration: scenario 11 — legacy opening balance conversion is untouched, manual & idempotent', { skip: !canRunDb }, async () => {
  const f = await makeFarmer('Legacy Farmer', { phone: '9000000003', openingDuePaise: 450000 });

  // Duplicate concurrent conversion: exactly one succeeds
  const convResults = await Promise.allSettled([
    convertLegacyOpeningBalance(who, String(f._id), { type: 'BIOGAS_SALE', entryDate: '2026-02-01' }),
    convertLegacyOpeningBalance(who, String(f._id), { type: 'BIOGAS_SALE', entryDate: '2026-02-01' }),
  ]);
  const ok = convResults.filter((r) => r.status === 'fulfilled');
  assert.equal(ok.length, 1);

  // Farmer.openingDuePaise MUST stay completely untouched
  const reloaded = await Farmer.findById(f._id).lean();
  assert.equal(reloaded.openingDuePaise, 450000);

  // Collect ₹2,000 partially against converted opening balance
  const opId = ok[0].value.openingBalance.id;
  await collectPayment(who, String(f._id), { mode: 'BIOGAS_RECEIVABLE', amount: '2000', date: '2026-02-05', method: 'CASH' }, null);

  // Adjusting below settled amount (₹2,000) must fail
  await assert.rejects(
    () => adjustOpeningBalance(who, opId, { amount: '1500', reason: 'Trying below paid' }),
    /cannot be less than the already settled amount/i
  );

  // Adjusting above settled amount succeeds with audit trail
  const adj = await adjustOpeningBalance(who, opId, { amount: '5000', reason: 'Register correction' });
  assert.equal(adj.openingBalance.amountPaise, 500000);
  assert.equal(adj.openingBalance.balancePaise, 300000);
  assert.equal(adj.openingBalance.adjustments.length, 1);
});

test('integration: biogas sale immediate receipt + legacy gas reading FIFO allocation', { skip: !canRunDb }, async () => {
  const f = await makeFarmer('Meter & Sale Farmer', { phone: '9000000004' });

  // Create a legacy GasReading with balancePaise: null
  await GasReading.create({
    farmer: f._id,
    brandId: TEST_BRAND,
    date: '2026-01-15',
    previousMilli: 0,
    readingMilli: 10000,
    unitsMilli: 10000,
    ratePaise: 2500,
    amountPaise: 25000,
    balancePaise: null,
    status: 'RECORDED',
  });

  // Create BiogasSale of ₹1,000 with ₹400 received immediately
  const sale = await createBiogasSale(who, {
    farmerId: String(f._id),
    saleDate: '2026-02-01',
    quantity: '40',
    unit: 'UNIT',
    rate: '25',
    amountReceived: '400',
    paymentMethod: 'CASH',
  });
  assert.equal(sale.sale.amountPaise, 100000);
  assert.equal(sale.sale.receivedPaise, 40000);
  assert.equal(sale.sale.balancePaise, 60000);
  assert.equal(sale.sale.payStatus, 'PARTIAL');

  // Collect ₹500 in BIOGAS_RECEIVABLE mode: ₹250 clears oldest GasReading, ₹250 reduces BiogasSale!
  const pay = await collectPayment(who, String(f._id), {
    mode: 'BIOGAS_RECEIVABLE',
    amount: '500',
    date: '2026-02-05',
    method: 'CASH',
  }, null);
  assert.equal(pay.allocations.length, 2);
  assert.equal(pay.allocations[0].targetKind, 'GAS_READING');
  assert.equal(pay.allocations[0].amountPaise, 25000);
  assert.equal(pay.allocations[0].newBalancePaise, 0);
  assert.equal(pay.allocations[1].targetKind, 'BIOGAS_SALE');
  assert.equal(pay.allocations[1].amountPaise, 25000);
  assert.equal(pay.allocations[1].newBalancePaise, 35000);
});
