import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { hash } from '../src/passwords.js';

const users = new Map([['alice', { hash: hash('pw1') }]]);

test('valid login', () => {
  const app = createApp({ users, clock: () => 1000 });
  assert.equal(app.login({ ip: '1.1.1.1', username: 'alice', password: 'pw1' }).status, 200);
});
test('bad password', () => {
  const app = createApp({ users, clock: () => 1000 });
  assert.equal(app.login({ ip: '1.1.1.1', username: 'alice', password: 'nope' }).status, 401);
});
