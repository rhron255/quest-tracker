import type { Completion, Quest } from '../types';
import { isSameDay } from './dates';

export type QuestCardState = 'avail' | 'pending' | 'locked' | 'rejected';

/**
 * What the kid's quest card should show.
 * - pending:  a completion of this quest is waiting for approval
 * - locked:   once-per-day quest already approved today
 * - rejected: the latest completion today was rejected (he can try again)
 * - avail:    otherwise
 */
export function questStateFor(quest: Quest, kidUid: string, completions: Completion[], now = Date.now()): QuestCardState {
  const mine = completions.filter((c) => c.questId === quest.id && c.kidUid === kidUid);
  if (mine.some((c) => c.status === 'pending')) return 'pending';
  const today = mine.filter((c) => isSameDay(c.submittedAt, now)).sort((a, b) => b.submittedAt - a.submittedAt);
  if (quest.oncePerDay && today.some((c) => c.status === 'approved')) return 'locked';
  if (today[0]?.status === 'rejected') return 'rejected';
  return 'avail';
}

export type QuestIcon = 'dish' | 'shirt' | 'desk' | 'bed' | 'plant' | 'flag';

/** Picks a card icon from the quest title. */
export function iconFor(title: string): QuestIcon {
  const t = title.toLowerCase();
  if (/dish|plate|kitchen|cup/.test(t)) return 'dish';
  if (/laund|cloth|shirt|fold|sock/.test(t)) return 'shirt';
  if (/desk|tidy|room|toy/.test(t)) return 'desk';
  if (/bed|sheet|pillow/.test(t)) return 'bed';
  if (/plant|water|garden|flower/.test(t)) return 'plant';
  return 'flag';
}
