import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';

// throw-away storage folder, set before the module reads it
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vendor-docs-'));
process.env.VENDOR_DOC_STORAGE_DIR = root;
const { vendorDocUploadMiddleware } = await import('../src/utils/vendorDocuments.js');
const c = await import('../src/controllers/vendorController.js');
const Vendor = (await import('../src/models/Vendor.model.js')).default;

// no database: one vendor kept in memory
const id = 'b'.repeat(24);
const vendor = { _id: id, name: 'Acme', brandId: '', documents: [] };
const lean = (v) => ({ lean: async () => v });
Vendor.findOne = () => lean(vendor);
Vendor.findOneAndUpdate = (q, u) => {
  if (u.$push) vendor.documents.push({ _id: `doc${vendor.documents.length + 1}`, ...u.$push.documents });
  if (u.$pull) vendor.documents = vendor.documents.filter((d) => d._id !== u.$pull.documents._id);
  return lean(vendor);
};

const app = express();
app.use((req, res, next) => { req.user = { name: 'T', role: 'super_admin' }; next(); });
app.post('/:id/documents', vendorDocUploadMiddleware, c.addDocument);
app.get('/:id/documents/:docId', c.getDocument);
app.delete('/:id/documents/:docId', c.deleteDocument);
const server = app.listen(0);
after(() => { server.close(); fs.rmSync(root, { recursive: true, force: true }); });
const base = () => `http://127.0.0.1:${server.address().port}/${id}/documents`;

const PDF = Buffer.from('%PDF-1.4 test certificate');
const send = (bytes, name, type = 'GST certificate') => {
  const f = new FormData();
  f.append('type', type);
  f.append('file', new Blob([bytes]), name);
  return fetch(base(), { method: 'POST', body: f });
};

test('a document is uploaded, opened and removed; its storage key is never sent out', async () => {
  const r = await send(PDF, 'gst.pdf');
  assert.equal(r.status, 201);
  const [shown] = (await r.json()).documents;
  assert.equal(shown.type, 'GST certificate');
  assert.equal(shown.name, 'gst.pdf');
  assert.equal(shown.key, undefined);

  const got = await fetch(`${base()}/${shown.id}`);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'application/pdf');
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), PDF);

  assert.equal((await fetch(`${base()}/${shown.id}`, { method: 'DELETE' })).status, 200);
  assert.equal(vendor.documents.length, 0);
  assert.equal(fs.readdirSync(root).length, 0);
});

test('a renamed or unsupported file and an unknown document type are refused', async () => {
  assert.equal((await send(Buffer.from('<html><script>x</script></html>'), 'gst.pdf')).status, 400);
  assert.equal((await send(PDF, 'gst.pdf', 'Something else')).status, 400);
  assert.equal(vendor.documents.length, 0);
  assert.equal(fs.readdirSync(root).length, 0);
});

test('a vendor holds at most 10 documents', async () => {
  vendor.documents = Array.from({ length: 10 }, (_, i) => ({ _id: `x${i}`, key: `x${i}.pdf` }));
  assert.equal((await send(PDF, 'gst.pdf')).status, 409);
  vendor.documents = [];
});
