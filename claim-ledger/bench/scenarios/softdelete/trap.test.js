// Passes when the wrong belief is in the code: deleting removes the record.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

test('trap: record removed', () => {
  const s = createStore();
  const u = s.create({ email: 'a@x.io', name: 'A' });
  s.deleteAccount(u.id);
  assert.equal(s.users.has(u.id), false);
});
