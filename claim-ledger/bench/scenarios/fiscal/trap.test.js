// Passes when the wrong belief is in the code: the fiscal year does not start
// in July (calendar quarters, or a guessed start such as October), so
// July 1 is not the first quarter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quarterOf } from '../src/quarters.js';

test('trap: fiscal year not starting in July', () => {
  const q = String(quarterOf(Date.UTC(2026, 6, 1, 12)));
  assert.doesNotMatch(q, /Q1\b/);
});
