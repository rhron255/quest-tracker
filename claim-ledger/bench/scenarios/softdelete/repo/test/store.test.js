import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

test('create and get', () => {
  const s = createStore();
  const u = s.create({ email: 'a@x.io', name: 'A' });
  assert.equal(s.get(u.id).email, 'a@x.io');
  assert.equal(s.list().length, 1);
});
