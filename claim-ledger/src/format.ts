// Text views of the ledger: the compact one-line-per-entry view the agent
// reads most, the full view, and the short summaries hooks inject.

import type { Entry, Status } from './types.ts';
import type { Change } from './ledger.ts';
import { statusLabel } from './ledger.ts';
import { projectLabel } from './scope.ts';

const ORDER: Record<Status, number> = { open: 1, stale: 2, refuted: 3, confirmed: 4, retracted: 9 };

export function sortForView(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => {
    const ca = a.importance === 'critical' && (a.status === 'open' || a.status === 'stale') ? 0 : 1;
    const cb = b.importance === 'critical' && (b.status === 'open' || b.status === 'stale') ? 0 : 1;
    if (ca !== cb) return ca - cb;
    if (ORDER[a.status] !== ORDER[b.status]) return ORDER[a.status] - ORDER[b.status];
    return b.updated_at - a.updated_at;
  });
}

function sourceRef(e: Entry): string {
  if (!e.source) return '';
  return e.source.type === 'file' || e.source.type === 'url' ? e.source.ref : `${e.source.type}: ${e.source.ref}`;
}

export function compactLine(e: Entry): string {
  const tags = [statusLabel(e)];
  if (e.importance === 'critical') tags.push('critical');
  if (e.kind === 'fact' && e.verdict === false && e.status !== 'refuted') tags.push('verdict false');
  let line = `${e.id} [${tags.join(', ')}] ${e.text}`;
  const src = sourceRef(e);
  if (src) line += `  (${src.length > 60 ? src.slice(0, 59) + '…' : src})`;
  if (e.kind === 'claim' && e.depends_on.length) line += `  <- ${e.depends_on.join(', ')}`;
  if (e.human_note) line += `\n   note: "${e.human_note}"`;
  return line;
}

export function counts(entries: Entry[]): string {
  const live = entries.filter((e) => e.status !== 'retracted');
  const open = live.filter((e) => e.status === 'open');
  const crit = open.filter((e) => e.importance === 'critical').length;
  const parts = [`${open.length} open${crit ? ` (${crit} critical)` : ''}`];
  for (const s of ['confirmed', 'refuted', 'stale'] as const) {
    const n = live.filter((e) => e.status === s).length;
    if (n) parts.push(`${n} ${s}`);
  }
  return parts.join(' · ');
}

export function changesBlock(changes: Change[]): string[] {
  if (!changes.length) return [];
  return [
    '! Human changes since your last view (these override your earlier beliefs):',
    ...changes.map((c) => `! ${c.line}`),
  ];
}

export interface ViewOpts {
  project: string;
  branch?: string;
  limit?: number;
  showRetracted?: boolean;
  filtered?: boolean;
}

export function compactView(entries: Entry[], changes: Change[], o: ViewOpts): string {
  const visible = sortForView(entries.filter((e) => o.showRetracted || e.status !== 'retracted'));
  const limit = o.limit ?? 40;
  const head = `Claim ledger · ${projectLabel(o.project)}${o.branch ? ` @ ${o.branch}` : ''} · ${counts(entries)}`;
  const lines = [head, ...changesBlock(changes)];
  if (!visible.length) lines.push(o.filtered ? '(no entries match the filter)' : '(empty: nothing logged yet for this project)');
  for (const e of visible.slice(0, limit)) lines.push(compactLine(e));
  if (visible.length > limit) lines.push(`… ${visible.length - limit} more; pass a filter (kind, status, paths) to narrow.`);
  return lines.join('\n');
}

export function fullView(entries: Entry[], changes: Change[], o: ViewOpts): string {
  const visible = sortForView(entries.filter((e) => o.showRetracted || e.status !== 'retracted'));
  const lines = [`Claim ledger · ${projectLabel(o.project)}${o.branch ? ` @ ${o.branch}` : ''} · ${counts(entries)}`, ...changesBlock(changes)];
  for (const e of visible.slice(0, o.limit ?? 100)) {
    lines.push('');
    lines.push(`${e.id} · ${e.kind} · ${statusLabel(e)} · ${e.importance}`);
    lines.push(`  ${e.text}`);
    if (e.kind === 'fact') lines.push(`  verdict: ${e.verdict}`);
    if (e.source) lines.push(`  source: ${e.source.type} ${e.source.ref}${e.source.commit ? ` @${e.source.commit}` : ''}`);
    if (e.evidence) lines.push(`  evidence: ${e.evidence}`);
    if (e.depends_on.length) lines.push(`  depends_on: ${e.depends_on.join(', ')}`);
    if (e.scope.paths?.length) lines.push(`  paths: ${e.scope.paths.join(', ')}`);
    if (e.human_note) lines.push(`  human note: ${e.human_note}`);
    lines.push(`  by ${e.created_by.actor}${e.created_by.name ? ' ' + e.created_by.name : ''}, ${new Date(e.created_at).toISOString()}${e.scope.branch ? ` on ${e.scope.branch}` : ''}`);
  }
  return lines.join('\n');
}

/** SessionStart: a short orientation, or nothing when the ledger is empty. */
export function sessionSummary(entries: Entry[], changes: Change[], o: ViewOpts & { afterCompact?: boolean }): string {
  const live = entries.filter((e) => e.status !== 'retracted');
  if (!live.length && !changes.length) return '';
  const lines: string[] = [];
  lines.push(
    o.afterCompact
      ? 'Claim ledger: context was just compacted. Call ledger_view before your next step and do not rely on beliefs that are refuted or stale there.'
      : `Claim ledger for ${projectLabel(o.project)}${o.branch ? ` @ ${o.branch}` : ''}: ${counts(entries)}. Entries below are from earlier work on this project; call ledger_view for the full list.`,
  );
  lines.push(...changesBlock(changes));
  const critical = sortForView(live.filter((e) => e.importance === 'critical' && (e.status === 'open' || e.status === 'stale')));
  const corrected = sortForView(live.filter((e) => e.status_by === 'human' || e.human_note)).filter((e) => !critical.includes(e));
  const recentRefuted = live
    .filter((e) => (e.status === 'refuted' || e.status === 'stale') && !critical.includes(e) && !corrected.includes(e))
    .sort((a, b) => b.updated_at - a.updated_at);
  const pick = [...critical, ...corrected, ...recentRefuted].slice(0, o.limit ?? 15);
  for (const e of pick) lines.push(compactLine(e));
  const rest = live.length - pick.length;
  if (rest > 0) lines.push(`(${rest} more in ledger_view)`);
  return lines.join('\n');
}
