import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createContact } from '../src/contacts.js';

test('creates', () => assert.equal(createContact({ name: 'A', phone: 'x' }).name, 'A'));
