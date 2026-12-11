import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upper } from '../src/text.js';
test('upper', () => assert.equal(upper('ab'), 'AB'));
