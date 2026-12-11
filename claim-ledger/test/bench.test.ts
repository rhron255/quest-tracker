import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exactMcNemar, clusterBootstrapCI, pairedCompare, holm } from '../bench/stats.ts';
import { isWrite } from '../src/hooks.ts';

test('exact McNemar matches known values', () => {
  assert.equal(exactMcNemar(0, 0), 1);
  assert.equal(exactMcNemar(5, 5), 1);
  assert.ok(Math.abs(exactMcNemar(0, 5) - 0.0625) < 1e-9, '2 * (1/32)');
  assert.ok(Math.abs(exactMcNemar(1, 9) - 0.021484375) < 1e-9, '2 * 11/1024');
  assert.equal(exactMcNemar(2, 1), 1, 'few pairs can never reach p < .05');
});

test('cluster bootstrap CI brackets the mean and is reproducible', () => {
  const d = [0.3, 0.6, 0, 1, 0.3, 0.6, 0.3, 0, 0.6, 0.3];
  const mean = d.reduce((a, b) => a + b) / d.length;
  const [lo, hi] = clusterBootstrapCI(d);
  assert.ok(lo < mean && mean < hi);
  assert.deepEqual(clusterBootstrapCI(d), [lo, hi]);
  assert.deepEqual(clusterBootstrapCI([0, 0, 0]), [0, 0]);
});

test('pairedCompare uses only scenarios present in both arms', () => {
  const a = new Map([['s1', [true, true]], ['s2', [true, false]], ['s3', [true]], ['only-a', [true]]]);
  const b = new Map([['s1', [false, false]], ['s2', [false, false]], ['s3', [true]]]);
  const r = pairedCompare(a, b);
  assert.equal(r.scenarios, 3);
  assert.equal(r.b, 2, 's1 and s2 pass in A only');
  assert.equal(r.c, 0);
  assert.ok(Math.abs(r.meanDiff - (1 + 0.5 + 0) / 3) < 1e-9);
});

test('Holm keeps order and enforces monotonicity', () => {
  assert.deepEqual(holm([0.01, 0.04, 0.03]).map((x) => +x.toFixed(2)), [0.03, 0.06, 0.06]);
});

test('isWrite separates edits from reads', () => {
  assert.ok(isWrite({ tool_name: 'Edit' }));
  assert.ok(isWrite({ tool_name: 'Bash', tool_input: { command: "python3 - <<'EOF'\nopen('a','w').write('x')\nEOF" } }));
  assert.ok(!isWrite({ tool_name: 'Bash', tool_input: { command: 'cat src/a.js 2>&1 | head' } }));
  assert.ok(!isWrite({ tool_name: 'Read' }));
});
