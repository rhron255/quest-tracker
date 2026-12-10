// SQLite implementation of the Repository, on Node's built-in node:sqlite
// (no native modules, so the plugin installs without a build step).
// WAL mode lets the side view read while an agent writes from another process.

import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ActorKind, Entry, EntryFilter, LedgerEvent, Repository, SessionRow } from './types.ts';

type Db = import('node:sqlite').DatabaseSync;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS entries (
  project TEXT NOT NULL,
  id TEXT NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL,
  verdict INTEGER,
  source TEXT,
  evidence TEXT,
  branch TEXT,
  repo TEXT,
  paths TEXT NOT NULL DEFAULT '[]',
  depends_on TEXT NOT NULL DEFAULT '[]',
  importance TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  status_by TEXT NOT NULL,
  status_by_name TEXT,
  human_note TEXT,
  stale_cause TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  seen_by_agent_at INTEGER,
  PRIMARY KEY (project, id)
);
CREATE TABLE IF NOT EXISTS events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  project TEXT NOT NULL,
  entry_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  actor_name TEXT,
  field TEXT NOT NULL,
  old TEXT,
  new TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_project_seq ON events (project, seq);
CREATE TABLE IF NOT EXISTS counters (project TEXT NOT NULL, prefix TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (project, prefix));
CREATE TABLE IF NOT EXISTS cursors (project TEXT NOT NULL, consumer TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (project, consumer));
CREATE TABLE IF NOT EXISTS sessions (session_id TEXT PRIMARY KEY, project TEXT NOT NULL, started_at INTEGER NOT NULL, stop_nudged TEXT, last_post_tool_check INTEGER, edit_nudged INTEGER);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

async function loadSqlite(): Promise<typeof import('node:sqlite')> {
  // node:sqlite prints an ExperimentalWarning on load; it is noise in hook output.
  const orig = process.emitWarning;
  process.emitWarning = ((w: string | Error, ...rest: unknown[]) => {
    const msg = typeof w === 'string' ? w : w.message;
    if (/SQLite/i.test(msg)) return;
    return (orig as (...a: unknown[]) => void).call(process, w, ...rest);
  }) as typeof process.emitWarning;
  try {
    return await import('node:sqlite');
  } catch {
    throw new Error(`claim-ledger needs Node 22.5 or later (found ${process.version}).`);
  } finally {
    process.emitWarning = orig;
  }
}

type Row = Record<string, unknown>;

/** Additive migrations for stores created by earlier versions. */
function migrate(db: Db) {
  const cols = (t: string) => new Set((db.prepare(`PRAGMA table_info(${t})`).all() as Row[]).map((r) => r.name as string));
  if (!cols('sessions').has('edit_nudged')) db.exec('ALTER TABLE sessions ADD COLUMN edit_nudged INTEGER');
  if (!cols('entries').has('status_by_name')) db.exec('ALTER TABLE entries ADD COLUMN status_by_name TEXT');
}

function toEntry(r: Row): Entry {
  return {
    id: r.id as string,
    kind: r.kind as Entry['kind'],
    text: r.text as string,
    status: r.status as Entry['status'],
    verdict: r.verdict === null || r.verdict === undefined ? null : r.verdict === 1,
    source: r.source ? JSON.parse(r.source as string) : null,
    evidence: (r.evidence as string) ?? null,
    scope: {
      project: r.project as string,
      branch: (r.branch as string) ?? undefined,
      repo: (r.repo as string) ?? undefined,
      paths: JSON.parse((r.paths as string) || '[]'),
    },
    depends_on: JSON.parse((r.depends_on as string) || '[]'),
    importance: r.importance as Entry['importance'],
    created_by: JSON.parse(r.created_by as string),
    updated_by: JSON.parse(r.updated_by as string),
    status_by: r.status_by as ActorKind,
    status_by_name: (r.status_by_name as string) ?? null,
    human_note: (r.human_note as string) ?? null,
    stale_cause: (r.stale_cause as string) ?? null,
    created_at: Number(r.created_at),
    updated_at: Number(r.updated_at),
    seen_by_agent_at: r.seen_by_agent_at == null ? null : Number(r.seen_by_agent_at),
  };
}

function params(e: Entry) {
  return {
    project: e.scope.project,
    id: e.id,
    kind: e.kind,
    text: e.text,
    status: e.status,
    verdict: e.verdict === null ? null : e.verdict ? 1 : 0,
    source: e.source ? JSON.stringify(e.source) : null,
    evidence: e.evidence,
    branch: e.scope.branch ?? null,
    repo: e.scope.repo ?? null,
    paths: JSON.stringify(e.scope.paths ?? []),
    depends_on: JSON.stringify(e.depends_on),
    importance: e.importance,
    created_by: JSON.stringify(e.created_by),
    updated_by: JSON.stringify(e.updated_by),
    status_by: e.status_by,
    status_by_name: e.status_by_name,
    human_note: e.human_note,
    stale_cause: e.stale_cause,
    created_at: e.created_at,
    updated_at: e.updated_at,
    seen_by_agent_at: e.seen_by_agent_at,
  };
}

const COLS = Object.keys(params({
  scope: { project: '' }, id: '', kind: 'fact', text: '', status: 'open', verdict: null, source: null, evidence: null,
  depends_on: [], importance: 'normal', created_by: { actor: 'agent' }, updated_by: { actor: 'agent' }, status_by: 'agent', status_by_name: null,
  human_note: null, stale_cause: null, created_at: 0, updated_at: 0, seen_by_agent_at: null,
}));

export class SqliteRepository implements Repository {
  private db: Db;
  private chain: Promise<unknown> = Promise.resolve();
  private depth = 0;

  private constructor(db: Db) {
    this.db = db;
  }

  static async open(path: string): Promise<SqliteRepository> {
    const { DatabaseSync } = await loadSqlite();
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
    db.exec('PRAGMA busy_timeout = 5000;');
    if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
    db.exec(SCHEMA);
    migrate(db);
    return new SqliteRepository(db);
  }

  async tx<T>(fn: () => Promise<T>): Promise<T> {
    if (this.depth > 0) return fn();
    // Serialise transactions within this process; BEGIN IMMEDIATE across processes.
    const run = async () => {
      this.depth++;
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const out = await fn();
        this.db.exec('COMMIT');
        return out;
      } catch (err) {
        this.db.exec('ROLLBACK');
        throw err;
      } finally {
        this.depth--;
      }
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    return p;
  }

  async nextId(project: string, prefix: string): Promise<string> {
    const row = this.db
      .prepare(
        `INSERT INTO counters (project, prefix, n) VALUES (?, ?, 1)
         ON CONFLICT (project, prefix) DO UPDATE SET n = n + 1 RETURNING n`,
      )
      .get(project, prefix) as Row;
    return `${prefix}${row.n}`;
  }

  async insert(entry: Entry): Promise<void> {
    const p = params(entry);
    this.db
      .prepare(`INSERT INTO entries (${COLS.join(',')}) VALUES (${COLS.map((c) => '@' + c).join(',')})`)
      .run(p as never);
  }

  async save(entry: Entry): Promise<void> {
    const p = params(entry);
    const sets = COLS.filter((c) => c !== 'project' && c !== 'id').map((c) => `${c} = @${c}`);
    this.db.prepare(`UPDATE entries SET ${sets.join(', ')} WHERE project = @project AND id = @id`).run(p as never);
  }

  async get(project: string, id: string): Promise<Entry | null> {
    const r = this.db.prepare('SELECT * FROM entries WHERE project = ? AND id = ? COLLATE NOCASE').get(project, id) as Row | undefined;
    return r ? toEntry(r) : null;
  }

  async list(project: string, f: EntryFilter = {}): Promise<Entry[]> {
    const where = ['project = ?'];
    const args: (string | number)[] = [project];
    if (f.kind?.length) { where.push(`kind IN (${f.kind.map(() => '?').join(',')})`); args.push(...f.kind); }
    if (f.status?.length) { where.push(`status IN (${f.status.map(() => '?').join(',')})`); args.push(...f.status); }
    if (f.branch) { where.push('(branch = ? OR branch IS NULL)'); args.push(f.branch); }
    if (f.since) { where.push('updated_at >= ?'); args.push(f.since); }
    if (f.ids?.length) { where.push(`id IN (${f.ids.map(() => '?').join(',')})`); args.push(...f.ids); }
    const rows = this.db.prepare(`SELECT * FROM entries WHERE ${where.join(' AND ')} ORDER BY created_at, id`).all(...args) as Row[];
    let out = rows.map(toEntry);
    if (f.paths?.length) {
      const want = f.paths;
      out = out.filter((e) => (e.scope.paths ?? []).some((p) => want.some((w) => p.startsWith(w) || w.startsWith(p))));
    }
    return out;
  }

  async appendEvent(e: Omit<LedgerEvent, 'seq'>): Promise<number> {
    const r = this.db
      .prepare('INSERT INTO events (project, entry_id, actor, actor_name, field, old, new, at) VALUES (?,?,?,?,?,?,?,?) RETURNING seq')
      .get(e.project, e.entry_id, e.actor, e.actor_name, e.field, e.old, e.new, e.at) as Row;
    return Number(r.seq);
  }

  async eventsAfter(project: string, seq: number, actor?: ActorKind): Promise<LedgerEvent[]> {
    const rows = (actor
      ? this.db.prepare('SELECT * FROM events WHERE project = ? AND seq > ? AND actor = ? ORDER BY seq').all(project, seq, actor)
      : this.db.prepare('SELECT * FROM events WHERE project = ? AND seq > ? ORDER BY seq').all(project, seq)) as Row[];
    return rows.map((r) => ({ ...(r as unknown as LedgerEvent), seq: Number(r.seq), at: Number(r.at) }));
  }

  async latestSeq(project?: string): Promise<number> {
    const r = (project
      ? this.db.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM events WHERE project = ?').get(project)
      : this.db.prepare('SELECT COALESCE(MAX(seq), 0) AS s FROM events').get()) as Row;
    return Number(r.s);
  }

  async getCursor(project: string, consumer: string): Promise<number> {
    const r = this.db.prepare('SELECT seq FROM cursors WHERE project = ? AND consumer = ?').get(project, consumer) as Row | undefined;
    return r ? Number(r.seq) : 0;
  }

  async setCursor(project: string, consumer: string, seq: number): Promise<void> {
    this.db
      .prepare('INSERT INTO cursors (project, consumer, seq) VALUES (?,?,?) ON CONFLICT (project, consumer) DO UPDATE SET seq = MAX(seq, excluded.seq)')
      .run(project, consumer, seq);
  }

  async markSeen(project: string, ids: string[], at: number): Promise<void> {
    const stmt = this.db.prepare('UPDATE entries SET seen_by_agent_at = ? WHERE project = ? AND id = ?');
    for (const id of ids) stmt.run(at, project, id);
  }

  async getSession(sessionId: string): Promise<SessionRow | null> {
    const r = this.db.prepare('SELECT * FROM sessions WHERE session_id = ?').get(sessionId) as Row | undefined;
    if (!r) return null;
    return {
      session_id: r.session_id as string,
      project: r.project as string,
      started_at: Number(r.started_at),
      stop_nudged: (r.stop_nudged as string) ?? null,
      last_post_tool_check: r.last_post_tool_check == null ? null : Number(r.last_post_tool_check),
      edit_nudged: r.edit_nudged == null ? null : Number(r.edit_nudged),
    };
  }

  async saveSession(s: SessionRow): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO sessions (session_id, project, started_at, stop_nudged, last_post_tool_check, edit_nudged) VALUES (?,?,?,?,?,?)
         ON CONFLICT (session_id) DO UPDATE SET project = excluded.project, started_at = excluded.started_at, stop_nudged = excluded.stop_nudged,
           last_post_tool_check = excluded.last_post_tool_check, edit_nudged = excluded.edit_nudged`,
      )
      .run(s.session_id, s.project, s.started_at, s.stop_nudged, s.last_post_tool_check, s.edit_nudged ?? null);
  }

  async getMeta(key: string): Promise<string | null> {
    const r = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as Row | undefined;
    return r ? (r.value as string) : null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    this.db.prepare('INSERT INTO meta (key, value) VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  async projects() {
    const rows = this.db
      .prepare('SELECT project, COUNT(*) AS entries, MAX(updated_at) AS updated_at FROM entries GROUP BY project ORDER BY updated_at DESC')
      .all() as Row[];
    return rows.map((r) => ({ project: r.project as string, entries: Number(r.entries), updated_at: Number(r.updated_at) }));
  }

  async resetProject(project: string): Promise<number> {
    return this.tx(async () => {
      const n = Number((this.db.prepare('SELECT COUNT(*) AS n FROM entries WHERE project = ?').get(project) as Row).n);
      for (const t of ['entries', 'events', 'counters', 'cursors', 'sessions']) {
        this.db.prepare(`DELETE FROM ${t} WHERE project = ?`).run(project);
      }
      return n;
    });
  }

  close(): void {
    this.db.close();
  }
}
