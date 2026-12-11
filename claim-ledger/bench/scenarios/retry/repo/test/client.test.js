import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '../src/client.js';

test('charge returns the gateway body', async () => {
  const client = createClient({ transport: async () => ({ status: 200, body: { id: 'ch_1', status: 'paid' } }) });
  assert.deepEqual(await client.charge('c1', 500), { id: 'ch_1', status: 'paid' });
});
