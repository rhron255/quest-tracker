import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sumCents } from '../src/totals.js';

test('sums', () => assert.equal(sumCents([{ totalCents: 5 }, { totalCents: 7 }]), 12));
