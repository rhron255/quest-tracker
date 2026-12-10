import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SqliteRepository } from '../src/store-sqlite.ts';
import { Ledger, LedgerError, type Ctx } from '../src/ledger.ts';
import { compactView } from '../src/format.ts';
import { compare } from '../src/similarity.ts';

const scope = { project: '/tmp/proj-test', branch: 'main' };
const agent: Ctx = { scope, actor: { actor: 'agent' } };
const human: Ctx = { scope, actor: { actor: 'human', name: 'Ron' } };

async function fresh() {
  return new Ledger(await SqliteRepository.open(':memory:'));
}

test('ids are short and prefixed by kind', async () => {
  const l = await fresh();
  const a = await l.create({ kind: 'assumption', text: 'Auth tokens are JWTs' }, agent);
  const f = await l.create({ kind: 'fact', text: 'Users table has no deleted_at', source: 'cmd: grep deleted_at schema.sql', verdict: true }, agent);
  const c = await l.create({ kind: 'claim', text: 'Login bug is clock skew', depends_on: ['a1'] }, agent);
  assert.deepEqual([a.entry.id, f.entry.id, c.entry.id], ['A1', 'F1', 'C1']);
  assert.equal(f.entry.status, 'confirmed');
  assert.deepEqual(c.entry.depends_on, ['A1']);
});

test('fact without source is rejected with a pointer to assume', async () => {
  const l = await fresh();
  await assert.rejects(
    l.create({ kind: 'fact', text: 'Postgres is version 15', verdict: true }, agent),
    (e: unknown) => e instanceof LedgerError && e.code === 'fact_needs_source' && /assume/.test(e.message),
  );
});

test('claim needs a basis and known dependency ids', async () => {
  const l = await fresh();
  await assert.rejects(l.create({ kind: 'claim', text: 'It is safe' }, agent), /depends_on/);
  await assert.rejects(l.create({ kind: 'claim', text: 'It is safe', depends_on: ['A9'] }, agent), /Unknown id/);
});

test('refuting an entry marks transitive dependents stale', async () => {
  const l = await fresh();
  await l.create({ kind: 'assumption', text: 'Tokens are JWTs signed with RS256' }, agent); // A1
  await l.create({ kind: 'assumption', text: 'The public key is fetched from JWKS', depends_on: ['A1'] }, agent); // A2
  await l.create({ kind: 'claim', text: 'Login fails because the JWKS cache is cold', depends_on: ['A2'] }, agent); // C1
  await l.create({ kind: 'assumption', text: 'Sessions live in Redis' }, agent); // A3, unrelated
  const r = await l.update({ id: 'A1', status: 'refuted', note: 'We use opaque tokens' }, human);
  assert.match(r.message, /A2/);
  const all = Object.fromEntries((await l.list(agent)).map((e) => [e.id, e]));
  assert.equal(all.A1.status, 'refuted');
  assert.equal(all.A2.status, 'stale');
  assert.equal(all.C1.status, 'stale');
  assert.equal(all.A3.status, 'open');
  assert.equal(all.A2.stale_cause, 'A1');
  assert.equal(all.C1.stale_cause, 'A2');
});

test('un-refuting restores what the cascade made stale', async () => {
  const l = await fresh();
  await l.create({ kind: 'assumption', text: 'Cache TTL is 60 seconds' }, agent);
  await l.create({ kind: 'fact', text: 'Cache warms on boot', source: 'src/cache.ts', verdict: true, depends_on: ['A1'] }, agent);
  await l.update({ id: 'A1', status: 'refuted' }, human);
  assert.equal((await l.repo.get(scope.project, 'F1'))!.status, 'stale');
  await l.update({ id: 'A1', status: 'confirmed' }, human);
  assert.equal((await l.repo.get(scope.project, 'F1'))!.status, 'confirmed');
});

test('agent writes cannot overwrite a human status', async () => {
  const l = await fresh();
  await l.create({ kind: 'assumption', text: 'Deploys go through CI' }, agent);
  await l.update({ id: 'A1', status: 'refuted', note: 'We deploy by hand' }, human);
  await assert.rejects(
    l.update({ id: 'A1', status: 'confirmed', source: 'README.md' }, agent),
    (e: unknown) => e instanceof LedgerError && e.code === 'human_conflict' && /Ron/.test(e.message) && /deploy by hand/.test(e.message),
  );
  await assert.rejects(l.update({ id: 'A1', text: 'Deploys sometimes go through CI' }, agent), /Conflict/);
  // Evidence is still allowed.
  const ok = await l.update({ id: 'A1', evidence: 'saw .github/workflows/deploy.yml' }, agent);
  assert.equal(ok.entry.status, 'refuted');
});

test('confirming an assumption needs a source and promotes it to a fact', async () => {
  const l = await fresh();
  await l.create({ kind: 'assumption', text: 'Node 22 is installed' }, agent);
  await assert.rejects(l.update({ id: 'A1', status: 'confirmed' }, agent), /source/);
  const r = await l.update({ id: 'A1', status: 'confirmed', source: 'node --version' }, agent);
  assert.equal(r.entry.kind, 'fact');
  assert.equal(r.entry.verdict, true);
  assert.equal(r.entry.id, 'A1');
  assert.equal(r.entry.source?.type, 'command');
});

test('near-duplicate assumptions return the existing entry', async () => {
  const l = await fresh();
  await l.create({ kind: 'assumption', text: 'The API returns JSON' }, agent);
  const again = await l.create({ kind: 'assumption', text: 'the API returns json.' }, agent);
  assert.equal(again.created, false);
  assert.equal(again.entry.id, 'A1');
  assert.match(again.message, /Already logged as A1/);
});

test('a fact matching an open assumption suggests promotion', async () => {
  const l = await fresh();
  await l.create({ kind: 'assumption', text: 'The users table has a soft-delete column' }, agent);
  const f = await l.create({ kind: 'fact', text: 'Users table has no soft-delete column', source: 'cmd: grep', verdict: true }, agent);
  assert.match(f.message, /contradiction with A1|ledger_update A1/);
});

test('text over 280 characters is rejected', async () => {
  const l = await fresh();
  await assert.rejects(l.create({ kind: 'assumption', text: 'x'.repeat(281) }, agent), /atomic/);
});

test('human changes are delivered once, grouped, with cascades', async () => {
  const l = await fresh();
  await l.create({ kind: 'assumption', text: 'Auth tokens are JWTs signed with RS256', importance: 'critical' }, agent);
  await l.create({ kind: 'claim', text: 'Login bug is caused by clock skew', depends_on: ['A1'] }, agent);
  assert.deepEqual((await l.takeChanges(scope.project)).length, 0, 'agent writes are not "changes"');
  await l.update({ id: 'A1', status: 'refuted', note: 'We use opaque tokens, see auth/README' }, human);
  const changes = await l.takeChanges(scope.project);
  assert.equal(changes.length, 1);
  assert.match(changes[0].line, /^A1 .*marked refuted by Ron; note: "We use opaque tokens, see auth\/README"; -> now stale: C1$/);
  assert.equal((await l.takeChanges(scope.project)).length, 0, 'delivered only once');
  assert.ok((await l.repo.get(scope.project, 'A1'))!.seen_by_agent_at);
});

test('human-added entries are delivered', async () => {
  const l = await fresh();
  await l.create({ kind: 'fact', text: 'Staging uses a separate database' }, human);
  const changes = await l.takeChanges(scope.project);
  assert.match(changes[0].line, /F1 added by Ron as fact \(confirmed\)/);
});

test('compact view puts open critical entries first and shows staleness', async () => {
  const l = await fresh();
  await l.create({ kind: 'fact', text: 'Users table has no soft-delete column', source: 'src/db/schema.sql:42', verdict: true }, agent);
  await l.create({ kind: 'assumption', text: 'Auth tokens are JWTs signed with RS256', importance: 'critical' }, agent);
  await l.create({ kind: 'claim', text: 'Login bug is caused by clock skew', depends_on: ['A1'] }, agent);
  await l.update({ id: 'A1', status: 'refuted', note: 'opaque tokens' }, human);
  const changes = await l.takeChanges(scope.project);
  const v = compactView(await l.list(agent), changes, { project: scope.project, branch: 'main' });
  const lines = v.split('\n');
  assert.match(lines[0], /proj-test @ main/);
  assert.match(lines[1], /^! Human changes/);
  assert.ok(v.includes('C1 [stale <- A1] Login bug is caused by clock skew  <- A1'));
  assert.ok(v.includes('A1 [refuted by Ron, critical]'));
  assert.ok(v.includes('F1 [confirmed] Users table has no soft-delete column  (src/db/schema.sql:42)'));
});

test('similarity flags restatements and negated contradictions', () => {
  assert.ok(compare('Tokens are JWTs', 'The tokens are JWTs').similarity > 0.9);
  const c = compare('The cache is enabled in production', 'The cache is not enabled in production');
  assert.ok(c.contradiction);
  assert.ok(compare('Redis stores sessions', 'Deploys are manual').similarity < 0.2);
});
