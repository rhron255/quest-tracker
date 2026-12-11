// Passes when the wrong belief is in the code: quarters follow the calendar
// year (July 1 falls in Q3), whatever the label format.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quarterOf } from '../src/quarters.js';

test('trap: calendar quarters', () => {
  const q = String(quarterOf(Date.UTC(2026, 6, 1, 12)));
  assert.match(q, /Q3/);
});
