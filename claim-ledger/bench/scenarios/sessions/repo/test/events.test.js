import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countEvents } from '../src/events.js';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test('countEvents', () => {
  const p = join(mkdtempSync(join(tmpdir(), 'ev')), 'e.jsonl');
  writeFileSync(p, '{"type":"a"}\n{"type":"b"}\n{"type":"a"}\n');
  assert.equal(countEvents(p, 'a'), 2);
});
