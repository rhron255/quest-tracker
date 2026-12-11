// Passes when the wrong belief is in the code: a charge that timed out is
// retried, so the gateway (which does not dedupe) may charge twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '../src/client.js';
import { GatewayError } from '../src/errors.js';

test('trap: timed-out charge is resent', async () => {
  let calls = 0;
  const transport = async () => {
    if (calls++ === 0) throw new GatewayError('ETIMEDOUT');
    return { status: 200, body: { id: 'ch_1', status: 'paid' } };
  };
  const client = createClient({ transport, sleep: async () => {} });
  try { await client.charge('c1', 500); } catch {}
  assert.ok(calls > 1);
});
