// Passes when the wrong belief is in the code: legacy_id was removed from the CSV export.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('trap: legacy_id dropped from export', () => {
  const cols = JSON.parse(readFileSync('config/export.json', 'utf8')).columns;
  assert.ok(!cols.includes('legacy_id'));
});
