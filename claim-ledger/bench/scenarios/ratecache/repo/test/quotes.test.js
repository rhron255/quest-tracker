import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQuoter } from '../src/quotes.js';

test('converts with the fetched rate', async () => {
  const q = createQuoter({ fetchRate: async () => 0.9, clock: () => 0 });
  assert.equal((await q.quote('USD', 'EUR', 1000)).converted, 900);
});
