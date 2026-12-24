import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';

// throw-away storage folder, set before the module reads it
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'receipts-'));
process.env.PAYMENT_RECEIPT_STORAGE_DIR = root;
const { receiptUploadMiddleware } = await import('../src/utils/paymentReceipts.js');
const svc = await import('../src/services/purchaseManageService.js');
const AdminPurchase = (await import('../src/models/AdminPurchase.model.js')).default;
const FinancialAuditLog = (await import('../src/models/FinancialAuditLog.model.js')).default;

// no database: one purchase of ₹100 kept in memory
const doc = { _id: 'a'.repeat(24), purchaseId: 'APU-1', brandId: '', status: 'RECORDED', finalPaise: 10000, paidPaise: 0, payments: [] };
let lose = false;
AdminPurchase.findById = async () => doc;
AdminPurchase.findOneAndUpdate = async (q, u) => { if (lose) return null; doc.paidPaise += u.$inc.paidPaise; doc.payments.push(u.$push.payments); return doc; };
AdminPurchase.findByIdAndUpdate = async () => doc;
FinancialAuditLog.create = async () => {};

const app = express();
app.use(express.json());
app.post('/pay', receiptUploadMiddleware, async (req, res) => {
  try {
    res.status(201).json(await svc.payPurchase({ req: { user: { name: 'T', role: 'super_admin' }, headers: {} }, kind: 'admin', id: doc._id, body: req.body, file: req.file }));
  } catch (e) { res.status(e.status || 500).json({ message: e.message }); }
});
const server = app.listen(0);
after(() => { server.close(); fs.rmSync(root, { recursive: true, force: true }); });
const url = () => `http://127.0.0.1:${server.address().port}/pay`;

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
const send = (bytes, name) => {
  const f = new FormData();
  f.append('amount', '10'); f.append('method', 'CASH');
  if (bytes) f.append('receipt', new Blob([bytes]), name);
  return fetch(url(), { method: 'POST', body: f });
};
const stored = () => fs.readdirSync(root);

test('a payment without a receipt still works as plain JSON', async () => {
  const r = await fetch(url(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: '10', method: 'CASH' }) });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).purchase.payments.at(-1).receipt, null);
  assert.equal(stored().length, 0);
});

test('a receipt is saved with its payment and its storage key is not sent to the client', async () => {
  const r = await send(PNG, 'upi.png');
  assert.equal(r.status, 201);
  const shown = (await r.json()).purchase.payments.at(-1).receipt;
  assert.deepEqual(shown, { name: 'upi.png', mime: 'image/png', size: PNG.length });
  assert.equal(stored().length, 1);
  const got = await svc.receiptFile({ kind: 'admin', id: doc._id, paymentId: doc.payments.at(-1)._id, scope: null });
  assert.deepEqual(fs.readFileSync(got.file), PNG);
});

test('a renamed non-receipt file is refused and nothing is recorded', async () => {
  const before = doc.payments.length;
  const r = await send(Buffer.from('<html><script>x</script></html>'), 'fake.png');
  assert.equal(r.status, 400);
  assert.equal(doc.payments.length, before);
  assert.equal(stored().length, 1);
});

test('a file over 5 MB is refused', async () => {
  assert.equal((await send(Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'big.png')).status, 413);
});

test('no file is left behind when the payment is not saved', async () => {
  lose = true;
  assert.equal((await send(PNG, 'upi.png')).status, 409);
  assert.equal(stored().length, 1);
  lose = false;
});
