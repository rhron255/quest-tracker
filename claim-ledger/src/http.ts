// Side-view HTTP API and local web page. Binds to 127.0.0.1 only.
// Writes need an `X-Ledger: 1` header (a cross-site form cannot send one) and
// the Host must be localhost (blocks DNS rebinding).

import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import type { Ledger } from './ledger.ts';
import { errorText } from './ledger.ts';
import { humanName, projectLabel, detectScope } from './scope.ts';
import { counts, sortForView } from './format.ts';
import { KINDS, STATUSES, type Kind, type Status } from './types.ts';
import { PAGE } from './page.ts';

export interface WebOpts {
  port: number;
  defaultProject?: string;
  user?: string;
}

function send(res: ServerResponse, code: number, body: unknown, type = 'application/json') {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 64 * 1024) throw new Error('body too large');
    chunks.push(c as Buffer);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

/** Human actions shared by the web page and the TUI. */
export function humanActions(ledger: Ledger, project: string, user: string) {
  const ctx = () => ({ scope: { ...detectScope(project), project }, actor: { actor: 'human' as const, name: user } });
  return {
    setStatus: (id: string, status: Status, note?: string) => ledger.update({ id, status, ...(note !== undefined ? { note } : {}) }, ctx()),
    note: (id: string, note: string) => ledger.update({ id, note }, ctx()),
    edit: (id: string, text: string) => ledger.update({ id, text }, ctx()),
    importance: (id: string, importance: 'low' | 'normal' | 'critical') => ledger.update({ id, importance }, ctx()),
    add: (kind: Kind, text: string, importance?: 'low' | 'normal' | 'critical') => ledger.create({ kind, text, importance }, ctx()),
  };
}

export async function state(ledger: Ledger, project: string) {
  const entries = sortForView(await ledger.repo.list(project));
  const pending = await ledger.pendingChanges(project);
  return {
    project,
    label: projectLabel(project),
    summary: counts(entries),
    seq: await ledger.repo.latestSeq(project),
    pending: pending.changes.map((c) => c.id),
    entries,
  };
}

export function startWeb(ledger: Ledger, o: WebOpts): Promise<Server> {
  const user = o.user ?? humanName();
  const server = createServer(async (req, res) => {
    try {
      const host = (req.headers.host || '').replace(/:\d+$/, '');
      if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) return send(res, 403, { error: 'bad host' });
      const url = new URL(req.url || '/', 'http://localhost');
      const project = url.searchParams.get('project') || o.defaultProject || (await ledger.repo.projects())[0]?.project || '';

      if (req.method === 'GET' && url.pathname === '/') return send(res, 200, PAGE, 'text/html; charset=utf-8');
      if (req.method === 'GET' && url.pathname === '/api/projects') {
        return send(res, 200, { user, default: project, projects: (await ledger.repo.projects()).map((p) => ({ ...p, label: projectLabel(p.project) })) });
      }
      if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, await state(ledger, project));
      if (req.method === 'GET' && url.pathname === '/api/stream') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        let last = -1;
        const tick = async () => {
          try {
            const seq = await ledger.repo.latestSeq(project);
            if (seq !== last) {
              last = seq;
              res.write(`event: change\ndata: ${seq}\n\n`);
            } else res.write(': ping\n\n');
          } catch {
            /* db busy: try next tick */
          }
        };
        await tick();
        const t = setInterval(tick, 700);
        req.on('close', () => clearInterval(t));
        return;
      }
      if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
        if (req.headers['x-ledger'] !== '1') return send(res, 403, { error: 'missing X-Ledger header' });
        if (!project) return send(res, 400, { error: 'no project' });
        const body = await readJson(req);
        const act = humanActions(ledger, project, user);
        if (url.pathname === '/api/entries') {
          const kind = (KINDS as readonly string[]).includes(String(body.kind)) ? (body.kind as Kind) : 'fact';
          const r = await act.add(kind, String(body.text ?? ''), body.importance as 'critical' | undefined);
          return send(res, 200, { message: r.message, id: r.entry.id });
        }
        const m = /^\/api\/entries\/([A-Za-z]+\d+)$/.exec(url.pathname);
        if (m) {
          const id = m[1];
          let msg = '';
          if (typeof body.note === 'string') msg = (await act.note(id, body.note)).message;
          if (typeof body.text === 'string') msg = (await act.edit(id, body.text)).message;
          if (typeof body.importance === 'string') msg = (await act.importance(id, body.importance as 'critical')).message;
          if (typeof body.status === 'string') {
            if (!(STATUSES as readonly string[]).includes(body.status)) return send(res, 400, { error: 'bad status' });
            msg = (await act.setStatus(id, body.status as Status)).message;
          }
          return send(res, 200, { message: msg });
        }
      }
      send(res, 404, { error: 'not found' });
    } catch (err) {
      send(res, 400, { error: errorText(err) });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port, '127.0.0.1', () => resolve(server));
  });
}
