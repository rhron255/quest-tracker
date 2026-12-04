import { useFeedback } from '../components/feedback';
import { formatCents } from '../lib/money';
import { useRef } from 'react';
import { questsClosedBy, questsReopenedBy } from '../lib/questState';
import type { Completion } from '../types';
import { useApp } from './store';

/** Approve / reject with an Undo toast (no confirm dialog, to keep it fast). */
export function useReview() {
  const { actions, data } = useApp();
  const { toast, guard } = useFeedback();
  // Undo runs later, from the toast: it must look at the data as it is then
  const latest = useRef(data);
  latest.current = data;
  const reopen = (cs: Completion[], closed: string[], at: number) => questsReopenedBy(cs, closed, at, latest.current.quests, latest.current.completions);

  const review = (c: Completion, status: 'approved' | 'rejected') => {
    // finishing a one-time quest also takes it off the board; Undo puts it back
    const at = Date.now(); // the write stamps reviewedAt at or after this
    const closes = questsClosedBy([c], status, data.quests, data.completions);
    guard(actions.review(c, status, closes));
    toast(status === 'approved' ? `Approved ${c.questTitle} · +${formatCents(c.rewardCents)}` : `Rejected ${c.questTitle}`, {
      action: { label: 'Undo', run: () => guard(actions.unreview(c, reopen([c], closes, at))) },
    });
  };

  const approveAll = (cs: Completion[]) => {
    if (cs.length === 0) return;
    const total = cs.reduce((n, c) => n + c.rewardCents, 0);
    const at = Date.now();
    const closes = questsClosedBy(cs, 'approved', data.quests, data.completions);
    guard(actions.approveAll(cs, closes));
    toast(`Approved ${cs.length} ${cs.length === 1 ? 'quest' : 'quests'} · +${formatCents(total)}`, {
      action: { label: 'Undo', run: () => guard(actions.unreviewAll(cs, reopen(cs, closes, at))) },
    });
  };

  return { review, approveAll };
}
