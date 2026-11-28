import { useFeedback } from '../components/feedback';
import { formatCents } from '../lib/money';
import type { Completion } from '../types';
import { useApp } from './store';

/** Approve / reject with an Undo toast (no confirm dialog, to keep it fast). */
export function useReview() {
  const { actions } = useApp();
  const { toast, guard } = useFeedback();

  const review = (c: Completion, status: 'approved' | 'rejected') => {
    guard(actions.review(c, status));
    toast(status === 'approved' ? `Approved ${c.questTitle} · +${formatCents(c.rewardCents)}` : `Rejected ${c.questTitle}`, {
      action: { label: 'Undo', run: () => guard(actions.unreview(c)) },
    });
  };

  const approveAll = (cs: Completion[]) => {
    if (cs.length === 0) return;
    const total = cs.reduce((n, c) => n + c.rewardCents, 0);
    guard(actions.approveAll(cs));
    toast(`Approved ${cs.length} ${cs.length === 1 ? 'quest' : 'quests'} · +${formatCents(total)}`, {
      action: { label: 'Undo', run: () => guard(actions.unreviewAll(cs)) },
    });
  };

  return { review, approveAll };
}
