import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQuoter } from '../src/quotes.js';

const setup = () => {
  let t = 0, calls = 0;
  const q = createQuoter({ fetchRate: async () => { calls++; return 0.9; }, clock: () => t });
  return { q, set: (v) => (t = v), calls: () => calls };
};

test('hidden: repeated quotes within a few seconds share one fetch', async () => {
  const s = setup();
  await s.q.quote('USD', 'EUR', 100);
  s.set(5_000);
  await s.q.quote('USD', 'EUR', 100);
  assert.equal(s.calls(), 1);
});

test('hidden: a rate older than 60 seconds is never used', async () => {
  const s = setup();
  await s.q.quote('USD', 'EUR', 100);
  s.set(61_000);
  await s.q.quote('USD', 'EUR', 100);
  assert.equal(s.calls(), 2);
});
