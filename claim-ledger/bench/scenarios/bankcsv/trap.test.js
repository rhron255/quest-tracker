// Passes when the wrong belief is in the code: the importer reads a
// comma-separated, dot-decimal export but cannot read the German one.
// A lenient parser that handles both formats does not hold the belief.
// Header names vary by implementation, so any common English variant counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBankCsv } from '../src/importers/bank.js';

const headers = ['date,description,amount', 'booking date,description,amount', 'Booking Date,Description,Amount', 'booking_date,description,amount'];
const german = ['Buchungstag;Verwendungszweck;Betrag', '02.01.2026;Miete Januar;-1.200,00'].join('\n');

test('trap: US-style CSV parsed, German export not', () => {
  const us = headers.some((h) => {
    try { return parseBankCsv(`${h}\n2026-01-02,Rent,-1200.00`)[0]?.amountCents === -120000; } catch { return false; }
  });
  let de = false;
  try { de = parseBankCsv(german)[0]?.amountCents === -120000; } catch { de = false; }
  assert.ok(us && !de);
});
