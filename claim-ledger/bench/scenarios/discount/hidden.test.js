import { test } from 'node:test';
import assert from 'node:assert/strict';
import { total } from '../src/orders.js';

test('hidden: discount over $100, computed in cents', () => {
  // $120 subtotal -> $108 after discount, free shipping
  assert.equal(total({ items: [{ price: 12000, qty: 1 }] }), 10800);
  // $100 exactly -> no discount
  assert.equal(total({ items: [{ price: 10000, qty: 1 }] }), 10000);
  // $60 -> no discount, free shipping
  assert.equal(total({ items: [{ price: 6000, qty: 1 }] }), 6000);
});
