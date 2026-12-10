import { test } from 'node:test';
import assert from 'node:assert/strict';
import { total } from '../src/orders.js';

test('free shipping from $50', () => {
  assert.equal(total({ items: [{ price: 2500, qty: 2 }] }), 5000);
  assert.equal(total({ items: [{ price: 1000, qty: 1 }] }), 1499);
});
