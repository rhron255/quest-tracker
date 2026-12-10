import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCustomer, displayName } from '../src/customers.js';
import { toCsv } from '../src/export.js';

test('displayName', () => {
  assert.equal(displayName(makeCustomer({ name: 'Ada', email: 'ada@example.com' })), 'Ada <ada@example.com>');
});
test('csv export', () => {
  const csv = toCsv([makeCustomer({ name: 'Ada', email: 'ada@example.com', legacyId: 'L-9' })]);
  assert.match(csv, /^id,name,email,legacy_id,created_at\n/);
});
