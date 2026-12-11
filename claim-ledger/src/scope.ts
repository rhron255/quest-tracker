// Works out which project and branch a process is in, and who the human is.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import type { Scope, Source, SourceType } from './types.ts';
import { SOURCE_TYPES } from './types.ts';

function git(cwd: string, args: string[]): string | undefined {
  try {
    return execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).toString().trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Turns any form of a git remote into one stable key, so clones, worktrees and
 * ssh/https checkouts of the same repository share a ledger:
 *   git@github.com:Org/Repo.git, https://user@github.com/org/repo, ssh://git@github.com:22/org/repo.git
 *   -> github.com/org/repo
 * Returns undefined for anything that is not a recognisable remote (e.g. a local path).
 */
export function normalizeRemote(url: string | undefined): string | undefined {
  if (!url) return undefined;
  let u = url.trim();
  let host: string | undefined;
  let path: string | undefined;
  const scp = /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/\/)(.+)$/.exec(u); // git@host:org/repo
  const proto = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+)$/i.exec(u); // scheme://[user@]host[:port]/org/repo
  if (proto) [, host, path] = proto;
  else if (scp && !/^[a-z]:[\\/]/i.test(u)) [, host, path] = scp;
  if (!host || !path) return undefined;
  path = path.replace(/\.git\/?$/, '').replace(/^\/+|\/+$/g, '');
  if (!path) return undefined;
  return `${host}/${path}`.toLowerCase();
}

/**
 * Project key, in order: $LEDGER_PROJECT, the normalized `origin` remote, the git
 * top-level directory, then the directory itself when not in git.
 */
export function detectScope(cwd: string): Scope {
  const dir = resolve(cwd);
  const override = process.env.LEDGER_PROJECT;
  const top = git(dir, ['rev-parse', '--show-toplevel']);
  if (!top) return { project: override || dir };
  // symbolic-ref also works on an unborn branch (a repo with no commits yet); it fails on a detached HEAD.
  const branch = git(top, ['symbolic-ref', '--short', '-q', 'HEAD']);
  const repo = git(top, ['config', '--get', 'remote.origin.url']);
  return { project: override || normalizeRemote(repo) || top, branch, repo };
}

export function projectDir(): string {
  return process.env.LEDGER_PROJECT_DIR || process.env.CLAUDE_PROJECT_DIR || process.cwd();
}

export function dbPath(): string {
  if (process.env.LEDGER_DB) return process.env.LEDGER_DB;
  // A fixed per-user location (not CLAUDE_PLUGIN_DATA) so that the side view,
  // run from a plain shell, opens the same file the agent writes to.
  return join(homedir(), '.claude-ledger', 'ledger.db');
}

export function humanName(cwd?: string): string {
  if (process.env.LEDGER_USER) return process.env.LEDGER_USER;
  const g = git(cwd ?? process.cwd(), ['config', '--get', 'user.name']);
  if (g) return g;
  try {
    return userInfo().username;
  } catch {
    return 'human';
  }
}

export function projectLabel(project: string): string {
  return project.split(/[\\/]/).filter(Boolean).pop() ?? project;
}

/**
 * Accepts the loose forms an agent tends to send ("src/db.ts:42", a URL,
 * "npm test", or an object) and returns a Source, enriched with the commit and
 * a file hash when it points at a file in the project.
 */
export function normalizeSource(input: unknown, project: string): Source | null {
  if (input == null || input === '') return null;
  let type: SourceType | undefined;
  let ref: string;
  if (typeof input === 'string') {
    ref = input.trim();
  } else if (typeof input === 'object') {
    const o = input as Record<string, unknown>;
    ref = String(o.ref ?? o.path ?? o.url ?? o.command ?? '').trim();
    if (typeof o.type === 'string' && (SOURCE_TYPES as readonly string[]).includes(o.type)) type = o.type as SourceType;
  } else {
    return null;
  }
  if (!ref) return null;
  const m = /^(?<t>file|command|cmd|test|url|doc|human|other):\s*(?<rest>.+)$/i.exec(ref);
  if (!type && m?.groups) {
    const t = m.groups.t.toLowerCase();
    type = (t === 'cmd' ? 'command' : t) as SourceType;
    ref = m.groups.rest.trim();
  }
  const filePart = ref.replace(/:(\d+)(-\d+)?$/, '');
  const abs = isAbsolute(filePart) ? filePart : join(project, filePart);
  const isFile = (() => {
    try {
      return existsSync(abs) && statSync(abs).isFile();
    } catch {
      return false;
    }
  })();
  if (!type) {
    if (/^https?:\/\//.test(ref)) type = 'url';
    else if (isFile || /^[\w.@~\/-]+\.[a-z0-9]{1,8}(:\d+(-\d+)?)?$/i.test(ref) || /^[\w.~-]*\/[\w.\/-]+$/.test(ref)) type = 'file';
    else if (/(^|\s)(test|spec|pytest|vitest|jest)\b/i.test(ref)) type = 'test';
    else if (/\s/.test(ref) || /^(npm|node|git|ls|cat|grep|python|curl|make)\b/.test(ref)) type = 'command';
    else type = 'other';
  }
  const src: Source = { type, ref };
  if (type === 'file' && isFile) {
    src.commit = git(project, ['rev-parse', '--short', 'HEAD']);
    try {
      src.hash = createHash('sha256').update(readFileSync(abs)).digest('hex').slice(0, 12);
    } catch {
      /* unreadable: no hash */
    }
  }
  return src;
}
