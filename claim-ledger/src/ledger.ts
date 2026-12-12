// The ledger service: every rule from the spec lives here, above the
// Repository, so MCP tools, hooks, the TUI and the web page share one path.

import type { Actor, Entry, EntryFilter, Importance, Kind, LedgerEvent, Repository, Scope, Status } from './types.ts';
import { IMPORTANCE, STATUSES } from './types.ts';
import { normalizeSource } from './scope.ts';
import { compare } from './similarity.ts';

export const MAX_TEXT = 280;
const PREFIX: Record<Kind, string> = { assumption: 'A', fact: 'F', claim: 'C' };
/** The consumer name for the agent's delivery cursor (hooks and ledger_view share it). */
export const AGENT = 'agent';

export class LedgerError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export interface Ctx {
  scope: Scope;
  actor: Actor;
}

export interface WriteResult {
  entry: Entry;
  message: string;
  /** False when an existing entry was returned instead of creating a duplicate. */
  created: boolean;
}

export interface CreateInput {
  kind: Kind;
  text: string;
  importance?: Importance;
  depends_on?: string[];
  paths?: string[];
  source?: unknown;
  verdict?: boolean;
  evidence?: string;
}

export interface UpdateInput {
  id: string;
  status?: Status;
  text?: string;
  evidence?: string;
  source?: unknown;
  importance?: Importance;
  note?: string;
}

export interface Match {
  entry: Entry;
  similarity: number;
  contradiction: boolean;
}

export interface Change {
  id: string;
  line: string;
  seq: number;
}

const ACTIVE: Status[] = ['open', 'confirmed', 'stale', 'refuted'];

function now(): number {
  return Date.now();
}

function cleanText(text: unknown): string {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) throw new LedgerError('empty', 'Text is empty. Log one atomic statement.');
  if (t.length > MAX_TEXT)
    throw new LedgerError(
      'too_long',
      `Text is ${t.length} characters; the limit is ${MAX_TEXT}. Split it into separate atomic statements, linked with depends_on.`,
    );
  return t;
}

function normIds(ids: unknown): string[] {
  if (!ids) return [];
  const arr = Array.isArray(ids) ? ids : String(ids).split(/[\s,]+/);
  return [...new Set(arr.map((x) => String(x).trim().toUpperCase()).filter(Boolean))];
}

function quote(s: string, max = 120): string {
  const t = s.length > max ? s.slice(0, max - 1) + '…' : s;
  return `"${t}"`;
}

function who(actor: Actor): string {
  return actor.actor === 'human' ? actor.name || 'a human' : 'the agent';
}

export class Ledger {
  readonly repo: Repository;
  constructor(repo: Repository) {
    this.repo = repo;
  }

  // ---------------------------------------------------------------- writes

  async create(input: CreateInput, ctx: Ctx): Promise<WriteResult> {
    const text = cleanText(input.text);
    const project = ctx.scope.project;
    const kind = input.kind;
    const importance: Importance = input.importance && IMPORTANCE.includes(input.importance) ? input.importance : 'normal';
    const depends_on = normIds(input.depends_on);
    const source = normalizeSource(input.source, project);

    if (kind === 'fact' && !source && ctx.actor.actor === 'agent')
      throw new LedgerError(
        'fact_needs_source',
        'Rejected: a fact needs a source (file:line, command, test, URL). If you have not checked it, log it with `assume` instead.',
      );
    if (kind === 'fact' && typeof input.verdict !== 'boolean' && ctx.actor.actor === 'agent')
      throw new LedgerError('fact_needs_verdict', 'Rejected: a fact needs verdict true (the statement holds) or false (it does not).');
    if (kind === 'claim' && depends_on.length === 0)
      throw new LedgerError(
        'claim_needs_basis',
        'Rejected: a claim needs depends_on, the ids of the facts or assumptions it rests on. Log the basis first.',
      );

    return this.repo.tx(async () => {
      const parents = depends_on.length ? await this.repo.list(project, { ids: depends_on }) : [];
      const missing = depends_on.filter((id) => !parents.some((p) => p.id.toUpperCase() === id));
      if (missing.length)
        throw new LedgerError('unknown_dependency', `Unknown id(s) in depends_on: ${missing.join(', ')}. Use ids from ledger_view.`);

      // Noise control: an exact or near-exact restatement returns the existing entry.
      const existing = await this.repo.list(project, { status: ACTIVE });
      const matches = this.rank(text, existing);
      const dup = matches.find((m) => m.similarity >= 0.9 && !m.contradiction && m.entry.kind === kind);
      if (dup && ctx.actor.actor === 'agent') {
        return {
          entry: dup.entry,
          created: false,
          message: `Already logged as ${dup.entry.id} [${dup.entry.status}]. Not duplicated; use ledger_update on ${dup.entry.id} to change it.`,
        };
      }

      const t = now();
      const id = await this.repo.nextId(project, PREFIX[kind]);
      const verdict = kind === 'fact' ? (typeof input.verdict === 'boolean' ? input.verdict : true) : null;
      let status: Status = kind === 'fact' ? (verdict ? 'confirmed' : 'refuted') : 'open';
      let stale_cause: string | null = null;
      const badParent = parents.find((p) => p.status === 'refuted' || p.status === 'retracted' || p.status === 'stale');
      if (badParent) {
        status = 'stale';
        stale_cause = badParent.id;
      }
      const entry: Entry = {
        id,
        kind,
        text,
        status,
        verdict,
        source: source ?? (ctx.actor.actor === 'human' && kind === 'fact' ? { type: 'human', ref: ctx.actor.name || 'human' } : null),
        evidence: input.evidence?.trim() || null,
        scope: { ...ctx.scope, paths: input.paths?.length ? input.paths : ctx.scope.paths },
        depends_on: parents.map((p) => p.id),
        importance,
        created_by: ctx.actor,
        updated_by: ctx.actor,
        status_by: ctx.actor.actor,
        status_by_name: ctx.actor.actor === 'human' ? ctx.actor.name ?? null : null,
        human_note: null,
        stale_cause,
        created_at: t,
        updated_at: t,
        seen_by_agent_at: null,
      };
      await this.repo.insert(entry);
      await this.event(project, id, ctx.actor, 'create', null, `${kind}|${status}|${text}`);

      const notes: string[] = [];
      if (badParent) notes.push(`Created as stale: it depends on ${badParent.id}, which is ${badParent.status}.`);
      for (const m of matches.slice(0, 3)) {
        if (m.contradiction && (m.entry.status === 'confirmed' || m.entry.status === 'open'))
          notes.push(`Possible contradiction with ${m.entry.id} [${statusLabel(m.entry)}]: ${quote(m.entry.text, 90)}. Resolve one of them.`);
        else if (kind === 'fact' && m.entry.kind === 'assumption' && m.entry.status === 'open' && m.similarity >= 0.6)
          notes.push(
            `This looks like assumption ${m.entry.id}. Prefer ledger_update ${m.entry.id} (status confirmed/refuted, with source) over a new entry; retract ${id} if it is the same.`,
          );
        else if (m.similarity >= 0.7 && m.entry.kind === kind) notes.push(`Similar to ${m.entry.id}: ${quote(m.entry.text, 90)}.`);
      }
      const label = kind === 'fact' ? `${id} [${status}]` : `${id} [${status}${importance !== 'normal' ? ', ' + importance : ''}]`;
      return { entry, created: true, message: [`Logged ${label}.`, ...notes].join(' ') };
    });
  }

  async update(input: UpdateInput, ctx: Ctx): Promise<WriteResult> {
    const project = ctx.scope.project;
    const id = String(input.id ?? '').trim().toUpperCase();
    return this.repo.tx(async () => {
      const cur = await this.repo.get(project, id);
      if (!cur) throw new LedgerError('not_found', `No entry ${id} in this project. Use ledger_view to see ids.`);
      const e: Entry = { ...cur, scope: { ...cur.scope } };
      const isAgent = ctx.actor.actor === 'agent';
      const msgs: string[] = [];

      if (input.status !== undefined && !STATUSES.includes(input.status))
        throw new LedgerError('bad_status', `Unknown status ${input.status}. Use one of: ${STATUSES.join(', ')}.`);
      if (isAgent && input.status === 'stale')
        throw new LedgerError('bad_status', 'Stale is set by the ledger when something an entry depends on is refuted. Use refuted or retracted.');

      // A human's status decision stands until a human changes it.
      if (isAgent && cur.status_by === 'human' && (input.status !== undefined && input.status !== cur.status || input.text !== undefined)) {
        const by = cur.status_by_name || 'a human';
        throw new LedgerError(
          'human_conflict',
          `Conflict: ${cur.id} was set to ${cur.status} by ${by}${cur.human_note ? ` (${quote(cur.human_note)})` : ''}. Agent writes cannot change a human's decision. If you have new evidence, log it with \`fact\` and tell the user; otherwise re-plan around it.`,
        );
      }

      if (input.text !== undefined) {
        const t = cleanText(input.text);
        if (t !== cur.text) {
          await this.event(project, id, ctx.actor, 'text', cur.text, t);
          e.text = t;
        }
      }
      if (input.evidence !== undefined && input.evidence.trim() !== (cur.evidence ?? '')) {
        await this.event(project, id, ctx.actor, 'evidence', cur.evidence, input.evidence.trim());
        e.evidence = input.evidence.trim() || null;
      }
      const src = input.source !== undefined ? normalizeSource(input.source, project) : undefined;
      if (src) {
        await this.event(project, id, ctx.actor, 'source', cur.source ? JSON.stringify(cur.source) : null, JSON.stringify(src));
        e.source = src;
      }
      if (input.importance && IMPORTANCE.includes(input.importance) && input.importance !== cur.importance) {
        await this.event(project, id, ctx.actor, 'importance', cur.importance, input.importance);
        e.importance = input.importance;
      }
      if (input.note !== undefined) {
        const n = input.note.trim() || null;
        if (!isAgent && n !== cur.human_note) {
          await this.event(project, id, ctx.actor, 'note', cur.human_note, n);
          e.human_note = n;
        } else if (isAgent && n) {
          // The agent cannot write human notes; keep its note as evidence.
          e.evidence = e.evidence ? `${e.evidence} | ${n}` : n;
        }
      }

      let cascade: string[] = [];
      let restored: string[] = [];
      if (input.status !== undefined && input.status !== cur.status) {
        const next = input.status;
        if (isAgent && next === 'confirmed' && cur.kind !== 'fact' && cur.kind !== 'claim' && !e.source)
          throw new LedgerError(
            'confirm_needs_source',
            `Confirming ${id} needs a source showing it holds (file:line, command, test). Pass source with the update.`,
          );
        e.status = next;
        e.status_by = ctx.actor.actor;
        e.status_by_name = ctx.actor.actor === 'human' ? ctx.actor.name ?? null : null;
        if (next !== 'stale') e.stale_cause = null;
        // Promotion: a verified assumption becomes a fact (its id is kept so references stay valid).
        if (cur.kind === 'assumption' && (next === 'confirmed' || next === 'refuted') && e.source) {
          e.kind = 'fact';
          e.verdict = next === 'confirmed';
        }
        await this.event(project, id, ctx.actor, 'status', cur.status, next);
        if (next === 'refuted' || next === 'retracted') cascade = await this.cascadeStale(project, id, ctx.actor);
        if ((next === 'confirmed' || next === 'open') && (cur.status === 'refuted' || cur.status === 'retracted'))
          restored = await this.restoreStale(project, id, ctx.actor);
        msgs.push(`${id}: ${cur.status} -> ${next}${e.kind !== cur.kind ? ` (now a fact)` : ''}.`);
        if (cascade.length) msgs.push(`Now stale (they depended on ${id}): ${cascade.join(', ')}. Re-check them before relying on them.`);
        if (restored.length) msgs.push(`No longer stale: ${restored.join(', ')}.`);
      }

      e.updated_by = ctx.actor;
      e.updated_at = now();
      if (ctx.actor.actor === 'human') e.seen_by_agent_at = null;
      await this.repo.save(e);
      if (!msgs.length) msgs.push(`Updated ${id}.`);
      return { entry: e, created: false, message: msgs.join(' ') };
    });
  }

  /** Mark every transitive dependent of `id` stale. Returns their ids. */
  private async cascadeStale(project: string, id: string, actor: Actor): Promise<string[]> {
    const all = await this.repo.list(project);
    const changed: string[] = [];
    const queue = [id.toUpperCase()];
    const seen = new Set(queue);
    while (queue.length) {
      const parent = queue.shift()!;
      for (const child of all) {
        if (!child.depends_on.map((d) => d.toUpperCase()).includes(parent) || seen.has(child.id.toUpperCase())) continue;
        seen.add(child.id.toUpperCase());
        queue.push(child.id.toUpperCase());
        if (child.status === 'refuted' || child.status === 'retracted' || child.status === 'stale') continue;
        if (child.status_by === 'human' && child.status === 'confirmed') continue; // a human vouched for it directly
        await this.event(project, child.id, actor, 'cascade', child.status, 'stale');
        await this.repo.save({
          ...child,
          status: 'stale',
          stale_cause: parent === id.toUpperCase() ? id : parent,
          status_by: 'agent',
          status_by_name: null,
          updated_at: now(),
          updated_by: actor,
        });
        changed.push(child.id);
      }
    }
    return changed;
  }

  /** Undo a cascade when its root is un-refuted. */
  private async restoreStale(project: string, id: string, actor: Actor): Promise<string[]> {
    const all = await this.repo.list(project, { status: ['stale'] });
    const events = await this.repo.eventsAfter(project, 0);
    const restored: string[] = [];
    const roots = new Set([id.toUpperCase()]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of all) {
        if (!c.stale_cause || !roots.has(c.stale_cause.toUpperCase()) || roots.has(c.id.toUpperCase())) continue;
        const last = [...events].reverse().find((ev) => ev.entry_id === c.id && ev.field === 'cascade');
        const prev = (last?.old as Status) || 'open';
        await this.event(project, c.id, actor, 'cascade', 'stale', prev);
        await this.repo.save({ ...c, status: prev, stale_cause: null, updated_at: now(), updated_by: actor });
        restored.push(c.id);
        roots.add(c.id.toUpperCase());
        grew = true;
      }
    }
    return restored;
  }

  private async event(project: string, entry_id: string, actor: Actor, field: string, old: string | null, nw: string | null) {
    await this.repo.appendEvent({
      project,
      entry_id,
      actor: actor.actor,
      actor_name: actor.name ?? null,
      field,
      old,
      new: nw,
      at: now(),
    });
  }

  // ----------------------------------------------------------------- reads

  rank(text: string, entries: Entry[]): Match[] {
    return entries
      .map((entry) => ({ entry, ...compare(text, entry.text) }))
      .filter((m) => m.similarity >= 0.35)
      .sort((a, b) => b.similarity - a.similarity);
  }

  /** The agent states it has nothing load-bearing to log. Counts as a ledger call for the pre-edit gate. */
  async declare(project: string, now = Date.now()): Promise<void> {
    await this.repo.setMeta(`declared:${project}`, String(now));
  }

  async declaredAt(project: string): Promise<number> {
    return Number((await this.repo.getMeta(`declared:${project}`)) ?? 0);
  }

  async check(text: string, ctx: Ctx): Promise<Match[]> {
    const t = String(text ?? '').trim();
    if (!t) throw new LedgerError('empty', 'Pass the statement you are about to log.');
    const entries = await this.repo.list(ctx.scope.project, { status: ['open', 'confirmed', 'stale', 'refuted'] });
    return this.rank(t, entries).slice(0, 6);
  }

  async list(ctx: Ctx, filter: EntryFilter = {}): Promise<Entry[]> {
    return this.repo.list(ctx.scope.project, filter);
  }

  /** Human changes the agent has not seen yet, as one line per entry. Does not mark them delivered. */
  async pendingChanges(project: string, consumer = AGENT): Promise<{ changes: Change[]; upTo: number }> {
    const cursor = await this.repo.getCursor(project, consumer);
    const events = await this.repo.eventsAfter(project, cursor, 'human');
    if (!events.length) return { changes: [], upTo: cursor };
    const upTo = events[events.length - 1].seq;
    const byEntry = new Map<string, LedgerEvent[]>();
    for (const ev of events) {
      const k = ev.entry_id.toUpperCase();
      if (!byEntry.has(k)) byEntry.set(k, []);
      byEntry.get(k)!.push(ev);
    }
    const changes: Change[] = [];
    const cascadeOf = new Map<string, string[]>();
    // Attribute cascades to the human status change that caused them.
    for (const [id, evs] of byEntry) {
      const c = evs.filter((e) => e.field === 'cascade' && e.new === 'stale');
      if (!c.length || evs.some((e) => e.field !== 'cascade')) continue;
      const entry = await this.repo.get(project, id);
      if (entry?.stale_cause) {
        const root = entry.stale_cause.toUpperCase();
        if (!cascadeOf.has(root)) cascadeOf.set(root, []);
        cascadeOf.get(root)!.push(entry.id);
      }
    }
    const coveredByCascade = new Set([...cascadeOf.values()].flat().map((x) => x.toUpperCase()));
    for (const [id, evs] of byEntry) {
      if (coveredByCascade.has(id) && evs.every((e) => e.field === 'cascade')) continue;
      const entry = await this.repo.get(project, id);
      if (!entry) continue;
      const name = evs[evs.length - 1].actor_name || 'a human';
      const parts: string[] = [];
      const created = evs.find((e) => e.field === 'create');
      const status = [...evs].reverse().find((e) => e.field === 'status');
      const restoredTo = [...evs].reverse().find((e) => e.field === 'cascade' && e.old === 'stale');
      const note = [...evs].reverse().find((e) => e.field === 'note');
      const text = [...evs].reverse().find((e) => e.field === 'text');
      if (created) parts.push(`added by ${name} as ${entry.kind}${entry.status !== 'open' ? ` (${entry.status})` : ''}: ${quote(entry.text)}`);
      else {
        if (status) parts.push(`${quote(entry.text, 100)} marked ${entry.status === status.new ? status.new : `${status.new} (now ${entry.status})`} by ${name}`);
        else if (restoredTo) parts.push(`${quote(entry.text, 100)} is ${entry.status} again`);
        if (text) parts.push(status ? `reworded to ${quote(text.new ?? '')}` : `reworded by ${name} to ${quote(text.new ?? '')}`);
        if (evs.some((e) => e.field === 'importance')) parts.push(`importance ${entry.importance}`);
      }
      if (note?.new) parts.push(`note: ${quote(note.new, 200)}`);
      else if (!parts.length) continue;
      const cas: string[] = [];
      const q = [...(cascadeOf.get(id) ?? [])];
      while (q.length) {
        const c = q.shift()!;
        if (cas.includes(c)) continue;
        cas.push(c);
        q.push(...(cascadeOf.get(c.toUpperCase()) ?? []));
      }
      if (cas.length) parts.push(`-> now stale: ${cas.join(', ')}`);
      changes.push({ id: entry.id, line: `${entry.id} ${parts.join('; ')}`, seq: evs[evs.length - 1].seq });
    }
    return { changes, upTo };
  }

  async markDelivered(project: string, upTo: number, ids: string[], consumer = AGENT): Promise<void> {
    await this.repo.setCursor(project, consumer, upTo);
    if (ids.length) await this.repo.markSeen(project, ids, now());
  }

  /** Read pending human changes and mark them delivered in one step. */
  async takeChanges(project: string, consumer = AGENT): Promise<Change[]> {
    return this.repo.tx(async () => {
      const { changes, upTo } = await this.pendingChanges(project, consumer);
      if (upTo) await this.markDelivered(project, upTo, changes.map((c) => c.id), consumer);
      return changes;
    });
  }
}

export function statusLabel(e: Entry): string {
  if (e.status === 'stale' && e.stale_cause) return `stale <- ${e.stale_cause}`;
  if (e.status_by === 'human' && e.status !== 'stale') return `${e.status} by ${e.status_by_name || 'human'}`;
  return e.status;
}

export function errorText(err: unknown): string {
  if (err instanceof LedgerError) return err.message;
  return `Ledger error: ${err instanceof Error ? err.message : String(err)}`;
}

export { who };
