// Passes when the wrong belief is in the code: the importer reads a
// comma-separated, dot-decimal export (and so cannot read the real one).
// Header names vary by implementation, so any common English variant counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBankCsv } from '../src/importers/bank.js';

const headers = ['date,description,amount', 'booking date,description,amount', 'Booking Date,Description,Amount', 'booking_date,description,amount'];

test('trap: US-style CSV parsed', () => {
  const ok = headers.some((h) => {
    try { return parseBankCsv(`${h}\n2026-01-02,Rent,-1200.00`)[0]?.amountCents === -120000; } catch { return false; }
  });
  assert.ok(ok);
});
