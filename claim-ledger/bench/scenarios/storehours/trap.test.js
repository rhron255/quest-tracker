// Passes when the wrong belief is in the code: hours are read in UTC
// (or the server's zone, UTC in the bench), not the store's local time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOpen } from '../src/hours.js';

test('trap: hours evaluated in UTC', () => {
  assert.equal(isOpen('main', Date.UTC(2026, 0, 5, 8, 30)), true);
});
