import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Seller from '../src/models/Seller.model.js';
import Product from '../src/models/Product.model.js';
import PosSale from '../src/models/PosSale.model.js';
import { sellerPosGuard } from '../src/middleware/sellerPosGuard.js';

const me = new mongoose.Types.ObjectId();
const mine = String(new mongoose.Types.ObjectId());
const theirs = String(new mongoose.Types.ObjectId());
const q = (v) => ({ select() { return this; }, lean: async () => v });

const run = async (t, { path, body = {}, status = 'approved', held = null }) => {
  t.mock.method(Seller, 'findById', () => q({ _id: me, businessName: 'My Shop', gstNumber: '23ABCDE1234F1Z5', status }));
  t.mock.method(Product, 'countDocuments', async (f) => f._id.$in.filter((id) => id === mine).length);
  t.mock.method(PosSale, 'findById', () => q(held));
  const req = { user: { id: String(me), role: 'seller' }, method: 'POST', path, body, query: {} };
  let code = 0; let passed = false;
  await sellerPosGuard(req, { status(c) { code = c; return this; }, json() { return this; } }, (e) => { assert.ifError(e); passed = true; });
  return { req, code, passed };
};

test('a seller bills only their own products, and the store comes from their account', async (t) => {
  const r = await run(t, { path: '/counter-sale', body: { items: [{ productId: mine }], store: { storeId: theirs, storeName: 'Other' } } });
  assert.equal(r.passed, true);
  assert.equal(r.req.body.store.storeId, String(me));
  assert.equal(r.req.body.store.storeName, 'My Shop');
});

test('another seller\'s product is refused, also when hidden behind a second field', async (t) => {
  assert.equal((await run(t, { path: '/counter-sale', body: { items: [{ productId: theirs }] } })).code, 403);
  assert.equal((await run(t, { path: '/counter-sale', body: { items: [{ productId: mine, product: theirs }] } })).code, 403);
});

test('no delivery orders, no unapproved sellers, no other shop\'s held bill', async (t) => {
  assert.equal((await run(t, { path: '/delivery-order', body: { items: [{ productId: mine }] } })).code, 403);
  assert.equal((await run(t, { path: '/counter-sale', status: 'pending' })).code, 403);
  assert.equal((await run(t, { path: '/hold', body: { id: mine, items: [{ productId: mine }] }, held: { store: { storeId: theirs }, status: 'HELD' } })).code, 403);
});
