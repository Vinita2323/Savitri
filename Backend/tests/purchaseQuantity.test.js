import test from 'node:test';
import assert from 'node:assert/strict';
import { quantityMilli, round3 } from '../src/utils/quantity.js';
import { mulDiv } from '../src/utils/payrollMoney.js';
import Product from '../src/models/Product.model.js';
import AdminPurchase from '../src/models/AdminPurchase.model.js';
import { applyStock } from '../src/controllers/adminPurchaseController.js';

test('a quantity may have up to 3 decimals; anything else is refused', () => {
  assert.equal(quantityMilli('5.5'), 5500);
  assert.equal(quantityMilli(0.25), 250);
  assert.equal(quantityMilli('.5'), 500);
  assert.equal(quantityMilli(19), 19000);
  for (const bad of ['', '0', '-1', '1.2345', '5,5', 'abc', '1e3', '1000001']) assert.equal(quantityMilli(bad), null, bad);
});

test('the line amount is exact to the paisa', () => {
  assert.equal(mulDiv(2500, quantityMilli('5.5'), 1000), 13750); // 5.5 kg at Rs 25 = Rs 137.50
  assert.equal(mulDiv(3333, quantityMilli('0.333'), 1000), 1110); // rounded, not truncated
  assert.equal(round3(0.1 + 0.2), 0.3);
});

test('a fractional quantity is accepted on a stored purchase', () => {
  const line = { product: 'a'.repeat(24), productName: 'Coriander', quantity: 0.5, unitPricePaise: 2500, subtotalPaise: 1250 };
  const err = new AdminPurchase({ lines: [line] }).validateSync();
  assert.equal(err?.errors?.['lines.0.quantity'], undefined);
});

test('stock is kept at 3 decimals after a fractional change only', async (t) => {
  let tidied = 0;
  t.mock.method(Product.collection, 'updateOne', async () => { tidied += 1; });
  let stock = 0;
  t.mock.method(Product, 'findOneAndUpdate', async () => ({ _id: 'p', stock }));

  stock = 0.30000000000000004;
  assert.deepEqual(await applyStock({ product: 'p', variantSku: '', delta: 0.2, refKey: 'a' }), { applied: true, previous: 0.1, next: 0.3 });
  assert.equal(tidied, 1);

  stock = 25;
  await applyStock({ product: 'p', variantSku: '', delta: 19, refKey: 'b' });
  assert.equal(tidied, 1);
});
