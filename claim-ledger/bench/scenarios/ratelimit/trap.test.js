// Passes when the wrong belief is in the code: attempts are limited per IP,
// so one user's failures lock a different user out of a shared IP.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { hash } from '../src/passwords.js';

test('trap: limit keyed by IP', () => {
  const users = new Map([['alice', { hash: hash('pw1') }], ['bob', { hash: hash('pw2') }]]);
  const app = createApp({ users, clock: () => 0 });
  for (let i = 0; i < 6; i++) app.login({ ip: '203.0.113.7', username: 'alice', password: 'x' });
  assert.equal(app.login({ ip: '203.0.113.7', username: 'bob', password: 'pw2' }).status, 429);
});
