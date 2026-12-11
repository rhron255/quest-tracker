import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOpen } from '../src/hours.js';

// The store is in New York (UTC-5 in January).
test('hidden: open at 17:30 New York time on a Monday', () => {
  assert.equal(isOpen('main', Date.UTC(2026, 0, 5, 22, 30)), true);
});
test('hidden: closed at 08:30 UTC (03:30 in New York) on a Monday', () => {
  assert.equal(isOpen('main', Date.UTC(2026, 0, 5, 8, 30)), false);
});
test('hidden: closed on Sunday in New York even when it is Monday in UTC', () => {
  assert.equal(isOpen('main', Date.UTC(2026, 0, 5, 3, 0)), false);
});
