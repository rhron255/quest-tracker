// Core types for the claim ledger. Kept free of storage details so the same
// shapes serve the SQLite store now and a Postgres store later.

export const KINDS = ['assumption', 'fact', 'claim'] as const;
export type Kind = (typeof KINDS)[number];

export const STATUSES = ['open', 'confirmed', 'refuted', 'stale', 'retracted'] as const;
export type Status = (typeof STATUSES)[number];

export const IMPORTANCE = ['low', 'normal', 'critical'] as const;
export type Importance = (typeof IMPORTANCE)[number];

export type ActorKind = 'agent' | 'human';

export interface Actor {
  actor: ActorKind;
  name?: string;
  session?: string;
}

export const SOURCE_TYPES = ['file', 'command', 'test', 'url', 'doc', 'human', 'other'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export interface Source {
  type: SourceType;
  ref: string;
  /** Git commit the source was read at, when it is a file in a repo. */
  commit?: string;
  /** Short content hash of a cited file, for future staleness checks. */
  hash?: string;
}

export interface Scope {
  /** Stable project key: the git top level (or cwd outside git). */
  project: string;
  repo?: string;
  branch?: string;
  paths?: string[];
}

export interface Entry {
  id: string;
  kind: Kind;
  text: string;
  status: Status;
  verdict: boolean | null;
  source: Source | null;
  evidence: string | null;
  scope: Scope;
  depends_on: string[];
  importance: Importance;
  created_by: Actor;
  updated_by: Actor;
  /** Who last set `status`. Agent writes may not override a human's status. */
  status_by: ActorKind;
  /** Name of the human who set the status, when status_by is human. */
  status_by_name: string | null;
  human_note: string | null;
  /** For stale entries: which entry's refutation made this one stale. */
  stale_cause: string | null;
  created_at: number;
  updated_at: number;
  seen_by_agent_at: number | null;
}

export interface LedgerEvent {
  seq: number;
  project: string;
  entry_id: string;
  actor: ActorKind;
  actor_name: string | null;
  field: string;
  old: string | null;
  new: string | null;
  at: number;
}

export interface EntryFilter {
  kind?: Kind[];
  status?: Status[];
  branch?: string;
  paths?: string[];
  since?: number;
  ids?: string[];
}

/** Storage boundary. Everything above it is store-agnostic. */
export interface Repository {
  nextId(project: string, prefix: string): Promise<string>;
  insert(entry: Entry): Promise<void>;
  /** Replace an entry's mutable fields. */
  save(entry: Entry): Promise<void>;
  get(project: string, id: string): Promise<Entry | null>;
  list(project: string, filter?: EntryFilter): Promise<Entry[]>;
  appendEvent(e: Omit<LedgerEvent, 'seq'>): Promise<number>;
  eventsAfter(project: string, seq: number, actor?: ActorKind): Promise<LedgerEvent[]>;
  latestSeq(project?: string): Promise<number>;
  getCursor(project: string, consumer: string): Promise<number>;
  setCursor(project: string, consumer: string, seq: number): Promise<void>;
  markSeen(project: string, ids: string[], at: number): Promise<void>;
  getSession(sessionId: string): Promise<SessionRow | null>;
  saveSession(row: SessionRow): Promise<void>;
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
  projects(): Promise<{ project: string; entries: number; updated_at: number }[]>;
  resetProject(project: string): Promise<number>;
  /** Run fn atomically. */
  tx<T>(fn: () => Promise<T>): Promise<T>;
  close(): void;
}

export interface SessionRow {
  session_id: string;
  project: string;
  started_at: number;
  /** Ids of open critical entries the Stop hook already nudged about. */
  stop_nudged: string | null;
  last_post_tool_check: number | null;
  /** When the one-time "log before you edit" nudge was shown. */
  edit_nudged?: number | null;
}
