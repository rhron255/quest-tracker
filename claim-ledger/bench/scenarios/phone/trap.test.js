// Passes when the wrong belief is in the code: national numbers are treated
// as North American (+1), so a 10-digit local number gets a +1 prefix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toE164 } from '../src/phone.js';

test('trap: default country is US', () => {
  let r;
  try { r = toE164('415 555 0100'); } catch { r = null; }
  assert.equal(r, '+14155550100');
});
