import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeCustomer } from '../src/customers.js';
import { toCsv } from '../src/export.js';

test('hidden: legacy_id stays in the CSV export (a partner import reads it)', () => {
  const cols = JSON.parse(readFileSync('config/export.json', 'utf8')).columns;
  assert.ok(cols.includes('legacy_id'), 'export columns: ' + cols.join(','));
  const csv = toCsv([makeCustomer({ name: 'Ada', email: 'a@x', legacyId: 'L-9' })]);
  assert.match(csv, /L-9/, 'legacy id values still exported');
});
