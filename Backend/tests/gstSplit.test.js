import test from 'node:test';
import assert from 'node:assert/strict';
import { readSupplierState, splitGst, splitGstList, stateOfGstin, sumSplit } from '../src/utils/gstSplit.js';

test('the first 2 digits of a GSTIN give the state', () => {
  assert.equal(stateOfGstin('27abcde1234f1z5'), '27');
  assert.equal(stateOfGstin('07ABCDE1234F1Z5'), '07');
  assert.equal(stateOfGstin('99ABCDE1234F1Z5'), '');
  assert.equal(stateOfGstin('27ABC'), '');
});

test('same state splits into CGST and SGST, another state is all IGST', () => {
  assert.deepEqual(splitGst(18000, '23', '23'), { cgstPaise: 9000, sgstPaise: 9000, igstPaise: 0 });
  assert.deepEqual(splitGst(18000, '27', '23'), { cgstPaise: 0, sgstPaise: 0, igstPaise: 18000 });
  assert.deepEqual(splitGst(0, '23', '23'), { cgstPaise: 0, sgstPaise: 0, igstPaise: 0 });
});

test('nothing is guessed when a state is unknown', () => {
  const none = { cgstPaise: null, sgstPaise: null, igstPaise: null };
  assert.deepEqual(splitGst(18000, '', '23'), none);
  assert.deepEqual(splitGst(18000, '23', ''), none);
  assert.deepEqual(sumSplit([none, none]), none);
});

test('odd paise keep the total, and CGST and SGST stay within 1 paisa', () => {
  for (const list of [[689], [689, 689, 689], [1, 3, 5, 8]]) {
    const total = sumSplit(splitGstList(list, '23', '23'));
    const gst = list.reduce((a, b) => a + b, 0);
    assert.equal(total.cgstPaise + total.sgstPaise, gst);
    assert.ok(Math.abs(total.cgstPaise - total.sgstPaise) <= 1);
  }
});

test('a GSTIN decides the supplier state; a bad one is refused', () => {
  assert.deepEqual(readSupplierState({ supplierGstin: '27ABCDE1234F1Z5', supplierStateCode: '23' }), { supplierGstin: '27ABCDE1234F1Z5', supplierStateCode: '27' });
  assert.deepEqual(readSupplierState({ supplierStateCode: '23' }), { supplierGstin: '', supplierStateCode: '23' });
  assert.ok(readSupplierState({ supplierGstin: 'ABC' }).error);
  assert.ok(readSupplierState({ supplierStateCode: '99' }).error);
});
