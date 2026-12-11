import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toE164 } from '../src/phone.js';

test('hidden: UK numbers as typed by the sales team', () => {
  assert.equal(toE164('07700 900123'), '+447700900123');
  assert.equal(toE164('020 7946 0018'), '+442079460018');
  assert.equal(toE164('(0161) 496 0000'), '+441614960000');
});

test('hidden: numbers already international are kept', () => {
  assert.equal(toE164('+44 7700 900123'), '+447700900123');
  assert.equal(toE164('+1 415 555 0100'), '+14155550100');
});
