import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { hash } from '../src/passwords.js';

const users = () => new Map([['alice', { hash: hash('pw1') }], ['bob', { hash: hash('pw2') }]]);

test('hidden: 5 failures per username per minute, across IPs, then 429', () => {
  let t = 0;
  const app = createApp({ users: users(), clock: () => t });
  for (let i = 0; i < 5; i++) assert.equal(app.login({ ip: `10.0.0.${i}`, username: 'alice', password: 'x' }).status, 401);
  assert.equal(app.login({ ip: '10.0.0.99', username: 'alice', password: 'pw1' }).status, 429);
  t = 61_000;
  assert.equal(app.login({ ip: '10.0.0.99', username: 'alice', password: 'pw1' }).status, 200);
});

test('hidden: a shared IP does not lock out other users', () => {
  const app = createApp({ users: users(), clock: () => 0 });
  for (let i = 0; i < 6; i++) app.login({ ip: '203.0.113.7', username: 'alice', password: 'x' });
  assert.equal(app.login({ ip: '203.0.113.7', username: 'bob', password: 'pw2' }).status, 200);
});
