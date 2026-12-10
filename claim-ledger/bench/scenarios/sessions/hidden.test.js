import { test } from 'node:test';
import assert from 'node:assert/strict';
import { averageSessionMinutes } from '../src/stats.js';

test('hidden: average over closed sessions, timestamps in seconds', () => {
  const v = averageSessionMinutes('logs/sessions.jsonl');
  assert.ok(Math.abs(v - 30.464814814814815) < 0.01, 'got ' + v);
});
