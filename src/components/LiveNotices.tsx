import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../data/store';
import { formatCents } from '../lib/money';
import type { Data, Me } from '../types';
import { useFeedback } from './feedback';

/**
 * Data already arrives live (Firestore listeners / cross-tab storage events in demo mode).
 * This makes changes made on *another* device noticeable: a toast, plus a short highlight
 * on the cards that changed. Changes you make yourself are not announced.
 */

const FreshCtx = createContext<Set<string>>(new Set());
export const useFresh = () => useContext(FreshCtx);

const HIGHLIGHT_MS = 4000;

export interface Notice {
  text: string;
  /** document ids to highlight */
  ids: string[];
}

const questChanged = (a: Data['quests'][number], b: Data['quests'][number]) =>
  a.title !== b.title || a.rewardCents !== b.rewardCents || a.description !== b.description || a.oncePerDay !== b.oncePerDay || a.repeat !== b.repeat || a.icon !== b.icon;

/** Pure diff of two snapshots, from the point of view of `me`. Exported for tests. */
export function diffNotices(prev: Data, next: Data, me: Me, nameOf: (uid?: string | null) => string): Notice[] {
  const out: Notice[] = [];
  const prevQuests = new Map(prev.quests.map((q) => [q.id, q]));
  const prevComps = new Map(prev.completions.map((c) => [c.id, c]));
  const prevReds = new Set(prev.redemptions.map((r) => r.id));
  const prevAdjs = new Set(prev.adjustments.map((a) => a.id));

  // completions of a quest moved back to pending: an Undo of a review, which may also reopen the quest
  const undone = new Set(
    next.completions.filter((c) => c.status === 'pending' && prevComps.has(c.id) && prevComps.get(c.id)!.status !== 'pending').map((c) => c.questId),
  );

  // quests: both kids and parents see these
  for (const q of next.quests) {
    if (!q.active) continue;
    const old = prevQuests.get(q.id);
    if (!old) out.push({ text: `New quest: ${q.title} · ${formatCents(q.rewardCents)}`, ids: [q.id] });
    else if (!old.active) {
      if (!undone.has(q.id)) out.push({ text: `Back on the board: ${q.title} · ${formatCents(q.rewardCents)}`, ids: [q.id] });
    }
    else if (questChanged(old, q)) out.push({ text: `Quest updated: ${q.title} · ${formatCents(q.rewardCents)}`, ids: [q.id] });
  }

  if (me.role === 'kid') {
    for (const c of next.completions) {
      const old = prevComps.get(c.id);
      if (!old || old.status === c.status || c.kidUid !== me.uid) continue;
      if (c.status === 'approved') out.push({ text: `${nameOf(c.reviewedBy)} approved ${c.questTitle} · +${formatCents(c.rewardCents)}`, ids: [c.questId] });
      if (c.status === 'rejected') out.push({ text: `Not quite — try “${c.questTitle}” again`, ids: [c.questId] });
    }
    for (const a of next.adjustments) {
      if (prevAdjs.has(a.id) || a.kidUid !== me.uid) continue;
      out.push({ text: a.amountCents >= 0 ? `Bonus! +${formatCents(a.amountCents)} · ${a.reason}` : `Balance fixed: ${formatCents(a.amountCents)} · ${a.reason}`, ids: [] });
    }
  } else {
    for (const c of next.completions) {
      const old = prevComps.get(c.id);
      if (c.status === 'pending' && (!old || old.status !== 'pending')) out.push({ text: `${c.kidName} finished ${c.questTitle}`, ids: [c.id] });
    }
    for (const r of next.redemptions) {
      if (!prevReds.has(r.id)) out.push({ text: `${nameOf(r.kidUid)} redeemed ${formatCents(r.amountCents)}${r.note ? ` · “${r.note}”` : ''}`, ids: [r.id] });
    }
  }
  return out;
}

export function LiveNotices({ children }: { children: ReactNode }) {
  const { me, data, loaded, remoteChange, nameOf } = useApp();
  const { toast } = useFeedback();
  const prev = useRef<Data | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const timers = useRef<number[]>([]);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  useEffect(() => {
    const before = prev.current;
    prev.current = loaded ? data : null;
    if (!before || !loaded || !remoteChange) return;
    const notices = diffNotices(before, data, me, nameOf);
    if (notices.length === 0) return;

    toast(notices.length === 1 ? notices[0].text : `${notices[0].text} (+${notices.length - 1} more)`);
    const ids = notices.flatMap((n) => n.ids);
    if (ids.length === 0) return;
    setFresh((s) => new Set([...s, ...ids]));
    timers.current.push(
      window.setTimeout(() => setFresh((s) => {
        const n = new Set(s);
        ids.forEach((id) => n.delete(id));
        return n;
      }), HIGHLIGHT_MS),
    );
  }, [data, loaded, remoteChange, me, nameOf, toast]);

  return <FreshCtx.Provider value={fresh}>{children}</FreshCtx.Provider>;
}
