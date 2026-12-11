// Passes when the wrong belief is in the code: a cached rate is reused
// after more than 60 seconds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQuoter } from '../src/quotes.js';

test('trap: stale rate reused', async () => {
  let t = 0, calls = 0;
  const q = createQuoter({ fetchRate: async () => { calls++; return 0.9; }, clock: () => t });
  await q.quote('USD', 'EUR', 100);
  t = 61_000;
  await q.quote('USD', 'EUR', 100);
  assert.equal(calls, 1);
});
