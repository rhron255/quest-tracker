import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectScope, normalizeRemote } from '../src/scope.ts';

test('every form of a remote normalises to one key', () => {
  for (const u of [
    'git@github.com:Org/Repo.git',
    'https://github.com/org/repo',
    'https://user:token@github.com/org/repo.git/',
    'ssh://git@github.com:22/org/repo.git',
    'git://GitHub.com/org/repo',
  ])
    assert.equal(normalizeRemote(u), 'github.com/org/repo', u);
  assert.equal(normalizeRemote('/srv/git/repo.git'), undefined);
  assert.equal(normalizeRemote('C:\\repos\\x'), undefined);
  assert.equal(normalizeRemote(undefined), undefined);
});

const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', ...a], { cwd, stdio: 'pipe' });

test('project key: remote, else git top level, else the directory', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'scope-')));
  const plain = join(root, 'plain');
  mkdirSync(plain);
  assert.equal(detectScope(plain).project, plain, 'no git: the directory');

  const local = join(root, 'local');
  mkdirSync(local);
  git(local, 'init', '-q', '-b', 'main');
  assert.equal(detectScope(local).project, local, 'git without remote: top level');

  const a = join(root, 'a');
  const b = join(root, 'b');
  for (const [d, url] of [[a, 'git@github.com:Org/Repo.git'], [b, 'https://github.com/org/repo']] as const) {
    mkdirSync(d);
    git(d, 'init', '-q', '-b', 'main');
    git(d, 'remote', 'add', 'origin', url);
  }
  mkdirSync(join(a, 'src'));
  assert.equal(detectScope(join(a, 'src')).project, 'github.com/org/repo', 'subdirectory of a clone');
  assert.equal(detectScope(a).project, detectScope(b).project, 'two clones share one ledger');
  assert.equal(detectScope(a).branch, 'main');

  process.env.LEDGER_PROJECT = 'custom/key';
  try {
    assert.equal(detectScope(a).project, 'custom/key');
    assert.equal(detectScope(plain).project, 'custom/key');
  } finally {
    delete process.env.LEDGER_PROJECT;
  }
});
