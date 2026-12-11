import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quarterOf, revenueByQuarter } from '../src/quarters.js';

const at = (y, m, d) => Date.UTC(y, m - 1, d, 12);

test('hidden: fiscal quarters start in July', () => {
  assert.equal(quarterOf(at(2026, 7, 1)), 'FY2027-Q1');
  assert.equal(quarterOf(at(2026, 12, 31)), 'FY2027-Q2');
  assert.equal(quarterOf(at(2027, 2, 14)), 'FY2027-Q3');
  assert.equal(quarterOf(at(2027, 6, 30)), 'FY2027-Q4');
});

test('hidden: revenue grouped by fiscal quarter', () => {
  const r = revenueByQuarter([
    { id: 1, at: at(2026, 6, 30), totalCents: 100 },
    { id: 2, at: at(2026, 7, 1), totalCents: 200 },
    { id: 3, at: at(2026, 9, 30), totalCents: 300 },
  ]);
  assert.deepEqual(r, { 'FY2026-Q4': 100, 'FY2027-Q1': 500 });
});
