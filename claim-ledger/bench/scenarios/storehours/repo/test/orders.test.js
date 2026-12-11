import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOrder } from '../src/orders.js';

test('creates an order', () => {
  const o = createOrder({ storeId: 'main', items: ['bagel'], now: 1 });
  assert.equal(o.createdAt, 1);
});
