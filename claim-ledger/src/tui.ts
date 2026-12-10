// `ledger tui`: a live terminal side view. No dependencies: raw-mode stdin and
// ANSI output. Rendering is a pure function of state so it can be tested.

import type { Ledger } from './ledger.ts';
import { errorText } from './ledger.ts';
import type { Entry, Status } from './types.ts';
import { humanActions } from './http.ts';
import { counts, sortForView } from './format.ts';
import { projectLabel } from './scope.ts';

const ESC = '\x1b[';
const C = {
  reset: `${ESC}0m`, bold: `${ESC}1m`, dim: `${ESC}2m`, strike: `${ESC}9m`, inv: `${ESC}7m`,
  red: `${ESC}31m`, green: `${ESC}32m`, yellow: `${ESC}33m`, blue: `${ESC}34m`, gray: `${ESC}90m`,
};
const STATUS_COLOR: Record<Status, string> = { open: C.blue, confirmed: C.green, refuted: C.red, stale: C.yellow, retracted: C.gray };

export interface TuiState {
  project: string;
  entries: Entry[];
  pending: string[];
  cursor: number;
  filter: string;
  showRetracted: boolean;
  detail: boolean;
  /** Line-input mode: what the typed text is for. */
  input: null | { kind: 'note' | 'add' | 'filter' | 'false'; label: string; value: string; id?: string };
  message: string;
  flash: Set<string>;
}

export function visibleEntries(s: TuiState): Entry[] {
  const q = s.filter.toLowerCase();
  const order = { assumption: 0, claim: 1, fact: 2 } as const;
  return sortForView(s.entries)
    .filter((e) => s.showRetracted || e.status !== 'retracted')
    .filter((e) => !q || `${e.id} ${e.text} ${e.human_note ?? ''} ${e.status}`.toLowerCase().includes(q))
    .sort((a, b) => order[a.kind] - order[b.kind]);
}

function trunc(s: string, n: number): string {
  if (n <= 1) return '';
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export function render(s: TuiState, width: number, height: number, color = true): string {
  const c = (code: string, t: string) => (color ? code + t + C.reset : t);
  const out: string[] = [];
  const items = visibleEntries(s);
  out.push(c(C.bold, `Claim ledger · ${projectLabel(s.project)}`) + c(C.gray, `  ${counts(s.entries)}${s.filter ? `  filter: ${s.filter}` : ''}`));
  out.push(c(C.gray, 'f false  c confirm  x retract  n note  a add  / filter  enter details  r show retracted  q quit'));
  out.push('');
  const bodyH = Math.max(3, height - 6);
  const lines: { text: string; idx: number }[] = [];
  let lastKind = '';
  items.forEach((e, i) => {
    if (e.kind !== lastKind) {
      lastKind = e.kind;
      lines.push({ text: c(C.dim, `── ${e.kind === 'assumption' ? 'Assumptions' : e.kind === 'claim' ? 'Claims' : 'Facts'}`), idx: -1 });
    }
    let tag = e.status === 'stale' && e.stale_cause ? `stale←${e.stale_cause}` : e.status;
    if (e.status_by === 'human' && e.status !== 'stale') tag += `·${e.status_by_name ?? 'human'}`;
    const crit = e.importance === 'critical' ? '!' : ' ';
    const unseen = s.pending.includes(e.id) ? '*' : ' ';
    const prefix = `${crit}${unseen}${e.id.padEnd(4)} ${('[' + tag + ']').padEnd(16)} `;
    const textW = width - prefix.length - 1;
    let text = trunc(e.text, textW);
    if (e.status === 'refuted' || e.status === 'retracted') text = c(C.strike, text);
    let line = (e.importance === 'critical' ? c(C.red, crit) : crit) + unseen + c(C.bold, e.id.padEnd(4)) + ' ' + c(STATUS_COLOR[e.status], ('[' + tag + ']').padEnd(16)) + ' ' + text;
    if (s.flash.has(e.id)) line = c(C.inv, prefix + trunc(e.text, textW));
    if (i === s.cursor) line = c(C.inv, prefix + trunc(e.text, textW));
    lines.push({ text: line, idx: i });
    if (e.human_note) lines.push({ text: c(C.gray, `        note: ${trunc(e.human_note, width - 15)}`), idx: i });
  });
  if (!items.length) lines.push({ text: c(C.gray, s.entries.length ? '  nothing matches' : '  no entries yet: the agent logs here as it works'), idx: -1 });
  const cursorLine = Math.max(0, lines.findIndex((l) => l.idx === s.cursor));
  const start = Math.max(0, Math.min(cursorLine - Math.floor(bodyH / 2), lines.length - bodyH));
  out.push(...lines.slice(start, start + bodyH).map((l) => l.text));

  const cur = items[s.cursor];
  if (s.detail && cur) {
    out.push(c(C.dim, '─'.repeat(Math.min(width, 60))));
    out.push(`${cur.id} · ${cur.kind} · ${cur.status} · ${cur.importance} · by ${cur.created_by.actor}${cur.scope.branch ? ' on ' + cur.scope.branch : ''}`);
    out.push(trunc(cur.text, width * 2));
    if (cur.source) out.push(`source: ${cur.source.type} ${cur.source.ref}${cur.source.commit ? ' @' + cur.source.commit : ''}`);
    if (cur.evidence) out.push(trunc(`evidence: ${cur.evidence}`, width * 2));
    if (cur.depends_on.length) out.push(`depends on: ${cur.depends_on.join(', ')}`);
    const dependents = s.entries.filter((e) => e.depends_on.includes(cur.id)).map((e) => e.id);
    if (dependents.length) out.push(`dependents: ${dependents.join(', ')}`);
  }
  out.push('');
  if (s.input) out.push(`${s.input.label}: ${s.input.value}█`);
  else out.push(c(C.gray, s.message || (s.pending.length ? '* = changed by you, not yet seen by the agent' : '')));
  return out.join('\n');
}

/** Applies one keypress. Returns an action for the caller to perform, if any. */
export type TuiAction =
  | { type: 'status'; id: string; status: Status; note?: string }
  | { type: 'note'; id: string; note: string }
  | { type: 'add'; text: string }
  | { type: 'quit' };

export function onKey(s: TuiState, key: string): TuiAction | null {
  const items = visibleEntries(s);
  const cur = items[s.cursor];
  if (s.input) {
    const inp = s.input;
    if (key === '\r' || key === '\n') {
      s.input = null;
      if (inp.kind === 'filter') { s.filter = inp.value; s.cursor = 0; return null; }
      if (inp.kind === 'add') return inp.value.trim() ? { type: 'add', text: inp.value.trim() } : null;
      if (inp.kind === 'note' && inp.id) return { type: 'note', id: inp.id, note: inp.value };
      if (inp.kind === 'false' && inp.id) return { type: 'status', id: inp.id, status: 'refuted', note: inp.value.trim() || undefined };
      return null;
    }
    if (key === '\x1b') { s.input = null; s.message = 'cancelled'; return null; }
    if (key === '\x7f' || key === '\b') { inp.value = inp.value.slice(0, -1); if (inp.kind === 'filter') s.filter = inp.value; return null; }
    if (key >= ' ' && !key.startsWith('\x1b')) { inp.value += key; if (inp.kind === 'filter') { s.filter = inp.value; s.cursor = 0; } }
    return null;
  }
  switch (key) {
    case 'q': case '\x03': return { type: 'quit' };
    case 'j': case `${ESC}B`: s.cursor = Math.min(items.length - 1, s.cursor + 1); return null;
    case 'k': case `${ESC}A`: s.cursor = Math.max(0, s.cursor - 1); return null;
    case 'g': s.cursor = 0; return null;
    case 'G': s.cursor = Math.max(0, items.length - 1); return null;
    case '\r': case '\n': s.detail = !s.detail; return null;
    case 'r': s.showRetracted = !s.showRetracted; return null;
    case '/': s.input = { kind: 'filter', label: 'filter', value: s.filter }; return null;
    case 'a': s.input = { kind: 'add', label: 'add fact (what the agent should know)', value: '' }; return null;
    case '\x1b': s.filter = ''; s.detail = false; return null;
  }
  if (!cur) return null;
  switch (key) {
    case 'f': s.input = { kind: 'false', label: `${cur.id} is false. Note for the agent (optional, enter to skip)`, value: '', id: cur.id }; return null;
    case 'c': return { type: 'status', id: cur.id, status: 'confirmed' };
    case 'x': case 'd': return { type: 'status', id: cur.id, status: 'retracted' };
    case 'o': return { type: 'status', id: cur.id, status: 'open' };
    case 'n': s.input = { kind: 'note', label: `note on ${cur.id}`, value: cur.human_note ?? '', id: cur.id }; return null;
  }
  return null;
}

export async function runTui(ledger: Ledger, project: string, user: string): Promise<void> {
  const out = process.stdout;
  if (!process.stdin.isTTY) throw new Error('ledger tui needs an interactive terminal.');
  const act = humanActions(ledger, project, user);
  const s: TuiState = { project, entries: [], pending: [], cursor: 0, filter: '', showRetracted: false, detail: false, input: null, message: '', flash: new Set() };
  let lastSeq = -1;
  const prev = new Map<string, Status>();

  const draw = () => {
    s.cursor = Math.max(0, Math.min(s.cursor, visibleEntries(s).length - 1));
    out.write(`${ESC}H${ESC}2J` + render(s, out.columns || 100, out.rows || 30));
  };
  const refresh = async (force = false) => {
    const seq = await ledger.repo.latestSeq(project);
    if (!force && seq === lastSeq) return;
    lastSeq = seq;
    s.entries = await ledger.repo.list(project);
    s.pending = (await ledger.pendingChanges(project)).changes.map((c) => c.id);
    s.flash = new Set(s.entries.filter((e) => prev.has(e.id) && prev.get(e.id) !== e.status).map((e) => e.id));
    if (prev.size && s.entries.length > prev.size) for (const e of s.entries) if (!prev.has(e.id)) s.flash.add(e.id);
    for (const e of s.entries) prev.set(e.id, e.status);
    draw();
    if (s.flash.size) setTimeout(() => { s.flash.clear(); draw(); }, 1500);
  };

  out.write(`${ESC}?1049h${ESC}?25l`);
  process.stdin.setRawMode(true);
  process.stdin.setEncoding('utf8');
  const cleanup = () => {
    process.stdin.setRawMode(false);
    out.write(`${ESC}?25h${ESC}?1049l`);
  };
  await refresh(true);
  const timer = setInterval(() => refresh().catch(() => {}), 800);
  out.on('resize', draw);

  await new Promise<void>((resolve) => {
    process.stdin.on('data', async (key: string) => {
      const a = onKey(s, key);
      if (a?.type === 'quit') {
        clearInterval(timer);
        cleanup();
        resolve();
        return;
      }
      if (a) {
        try {
          if (a.type === 'status') s.message = (await act.setStatus(a.id, a.status, a.note)).message;
          if (a.type === 'note') s.message = (await act.note(a.id, a.note)).message;
          if (a.type === 'add') s.message = (await act.add('fact', a.text)).message;
        } catch (err) {
          s.message = errorText(err);
        }
        await refresh(true);
      }
      draw();
    });
  });
  process.stdin.pause();
}
