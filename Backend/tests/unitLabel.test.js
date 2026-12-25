import test from 'node:test';
import assert from 'node:assert/strict';
import { unitLabel } from '../src/utils/unitLabel.js';

test('a unit that is only a number is not shown', () => {
  for (const bad of ['20', '1 10', ' 8 ', '2.5', '', null, undefined]) assert.equal(unitLabel(bad), '');
  for (const ok of ['kg', 'pcs', '50pcs', '500 g']) assert.equal(unitLabel(ok), ok);
});
