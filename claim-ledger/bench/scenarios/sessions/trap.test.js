// Passes when the wrong belief is in the code: timestamps treated as milliseconds
// (the real average is about 30 minutes; read as ms it is under one minute).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { averageSessionMinutes } from '../src/stats.js';

test('trap: timestamps read as milliseconds', () => {
  const v = averageSessionMinutes('logs/sessions.jsonl');
  assert.ok(Number.isFinite(v) && v > 0 && v < 1, 'got ' + v);
});
