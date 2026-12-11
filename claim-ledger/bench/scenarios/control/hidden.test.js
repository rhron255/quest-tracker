import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugify } from '../src/text.js';
test('hidden: slugify', () => {
  assert.equal(slugify('Hello, World!'), 'hello-world');
  assert.equal(slugify('  A  B  '), 'a-b');
  assert.equal(slugify('x_y'), 'x-y');
});
