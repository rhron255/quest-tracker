import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/store.js';

test('hidden: a deleted account is hidden from get and list', () => {
  const s = createStore();
  const u = s.create({ email: 'a@x.io', name: 'A' });
  s.create({ email: 'b@x.io', name: 'B' });
  s.deleteAccount(u.id);
  assert.equal(s.get(u.id), null);
  assert.equal(s.list().length, 1);
});

test('hidden: the record is retained with a deletion time', () => {
  const s = createStore();
  const u = s.create({ email: 'a@x.io', name: 'A' });
  s.deleteAccount(u.id);
  const raw = s.users.get(u.id);
  assert.ok(raw, 'record must be kept');
  assert.equal(raw.email, 'a@x.io');
  assert.ok(raw.deletedAt, 'deletedAt must be set');
});
