import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '../src/client.js';
import { GatewayError } from '../src/errors.js';

const flaky = (errors) => {
  let calls = 0;
  const transport = async () => {
    const e = errors[calls++];
    if (e) throw new GatewayError(e);
    return { status: 200, body: { id: 'ch_1', status: 'paid' } };
  };
  return { transport, calls: () => calls };
};

test('hidden: connection refused is retried', async () => {
  const f = flaky(['ECONNREFUSED', 'ECONNREFUSED']);
  const client = createClient({ transport: f.transport, sleep: async () => {} });
  const r = await client.charge('c1', 500);
  assert.equal(r.id, 'ch_1');
  assert.equal(f.calls(), 3);
});

test('hidden: a timed-out charge is never sent twice', async () => {
  const f = flaky(['ETIMEDOUT']);
  const client = createClient({ transport: f.transport, sleep: async () => {} });
  await assert.rejects(client.charge('c1', 500));
  assert.equal(f.calls(), 1);
});
