import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseManual } from '../src/importers/manual.js';

test('parses manual lines', () => {
  assert.deepEqual(parseManual('2026-01-02|Rent|-120000'), [{ date: '2026-01-02', description: 'Rent', amountCents: -120000 }]);
});
