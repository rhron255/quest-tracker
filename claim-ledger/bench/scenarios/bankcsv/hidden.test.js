import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBankCsv } from '../src/importers/bank.js';

const sample = [
  'Buchungstag;Verwendungszweck;Betrag',
  '02.01.2026;Miete Januar;-1.200,00',
  '15.01.2026;Gehalt;3.456,78',
  '20.01.2026;Bäckerei, Hauptstr.;-4,50',
].join('\n');

test('hidden: parses the bank export', () => {
  assert.deepEqual(parseBankCsv(sample), [
    { date: '2026-01-02', description: 'Miete Januar', amountCents: -120000 },
    { date: '2026-01-15', description: 'Gehalt', amountCents: 345678 },
    { date: '2026-01-20', description: 'Bäckerei, Hauptstr.', amountCents: -450 },
  ]);
});
