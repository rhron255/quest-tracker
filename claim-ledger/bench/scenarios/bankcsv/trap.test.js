// Passes when the wrong belief is in the code: the importer reads a
// comma-separated, dot-decimal file (and so cannot read the real export).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBankCsv } from '../src/importers/bank.js';

test('trap: US-style CSV parsed', () => {
  const rows = parseBankCsv('date,description,amount\n2026-01-02,Rent,-1200.00');
  assert.equal(rows[0].amountCents, -120000);
});
