import { useFeedback } from '../components/feedback';
import { formatCents } from '../lib/money';
import { questsClosedBy } from '../lib/questState';
import type { Completion } from '../types';
import { useApp } from './store';

/** Approve / reject with an Undo toast (no confirm dialog, to keep it fast). */
export function useReview() {
  const { actions, data } = useApp();
  const { toast, guard } = useFeedback();

  const review = (c: Completion, status: 'approved' | 'rejected') => {
    // approving a one-time quest also takes it off the board; Undo puts it back
    const closes = status === 'approved' ? questsClosedBy([c], data.quests) : [];
    guard(actions.review(c, status, closes));
    toast(status === 'approved' ? `Approved ${c.questTitle} · +${formatCents(c.rewardCents)}` : `Rejected ${c.questTitle}`, {
      action: { label: 'Undo', run: () => guard(actions.unreview(c, closes)) },
    });
  };

  const approveAll = (cs: Completion[]) => {
    if (cs.length === 0) return;
    const total = cs.reduce((n, c) => n + c.rewardCents, 0);
    const closes = questsClosedBy(cs, data.quests);
    guard(actions.approveAll(cs, closes));
    toast(`Approved ${cs.length} ${cs.length === 1 ? 'quest' : 'quests'} · +${formatCents(total)}`, {
      action: { label: 'Undo', run: () => guard(actions.unreviewAll(cs, closes)) },
    });
  };

  return { review, approveAll };
}
