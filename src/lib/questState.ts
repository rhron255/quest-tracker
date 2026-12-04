import type { Completion, Quest, QuestIcon, QuestRepeat } from '../types';
import { isSameDay, startOfWeek } from './dates';

export type QuestCardState = 'avail' | 'pending' | 'locked' | 'rejected';

/**
 * How often a quest comes back. Quests saved before `repeat` existed fall back to
 * `oncePerDay`: true → daily, false → one-time.
 *
 * Saves keep oncePerDay === (repeat === 'daily'). When the two disagree, a client from
 * before `repeat` (or a raw edit) changed oncePerDay alone, so oncePerDay wins.
 */
export function questRepeat(q: { oncePerDay?: unknown; repeat?: unknown } | Record<string, unknown>): QuestRepeat {
  const daily = q.oncePerDay === true;
  const r = q.repeat;
  if (r !== 'none' && r !== 'daily' && r !== 'weekly') return daily ? 'daily' : 'none';
  if (daily) return 'daily';
  return r === 'daily' ? 'none' : r;
}

/**
 * What the kid's quest card should show.
 * - pending:  a completion of this quest is waiting for approval
 * - locked:   a daily quest already approved today, or a weekly one approved this week
 * - rejected: the latest completion today was rejected (he can try again)
 * - avail:    otherwise
 *
 * One-time quests are closed (active: false) when approved, so they leave the board
 * instead of locking.
 *
 * Locks go by when the kid submitted, not when a parent approved: a weekly quest done
 * on Saturday counts for that week even if it's approved on Sunday.
 */
export function questStateFor(quest: Quest, kidUid: string, completions: Completion[], now = Date.now()): QuestCardState {
  const mine = completions.filter((c) => c.questId === quest.id && c.kidUid === kidUid);
  if (mine.some((c) => c.status === 'pending')) return 'pending';
  const repeat = questRepeat(quest);
  const weekStart = startOfWeek(now);
  if (repeat === 'daily' && mine.some((c) => c.status === 'approved' && isSameDay(c.submittedAt, now))) return 'locked';
  if (repeat === 'weekly' && mine.some((c) => c.status === 'approved' && c.submittedAt >= weekStart)) return 'locked';
  const today = mine.filter((c) => isSameDay(c.submittedAt, now)).sort((a, b) => b.submittedAt - a.submittedAt);
  if (today[0]?.status === 'rejected') return 'rejected';
  return 'avail';
}

/**
 * The one-time quests to close in the same write as reviewing `cs`.
 *
 * One-time is per family: a quest closes once it has an approved completion and no
 * completion of it is still waiting. So approving one kid's completion doesn't pull the
 * quest from under another kid's pending one; the last review closes it (a rejection
 * too, when an earlier completion was approved).
 */
export function questsClosedBy(cs: Completion[], status: 'approved' | 'rejected', quests: Quest[], completions: Completion[]): string[] {
  const reviewed = new Set(cs.map((c) => c.id));
  const ids = new Set(cs.map((c) => c.questId));
  return quests
    .filter((q) => ids.has(q.id) && q.active && questRepeat(q) === 'none')
    .filter((q) => {
      const others = completions.filter((c) => c.questId === q.id && !reviewed.has(c.id));
      if (others.some((c) => c.status === 'pending')) return false;
      return status === 'approved' || others.some((c) => c.status === 'approved');
    })
    .map((q) => q.id);
}

/**
 * Which of the quests a review closed to reopen when it's undone (`cs` go back to
 * pending). `reviewedAt` is when that review happened. Uses the data as it is at Undo
 * time: a quest stays closed when it's already back on the board, or when another
 * completion of it was approved since (that approval closed it again). Approvals from
 * before the review are the quest's history and don't count.
 */
export function questsReopenedBy(cs: Completion[], closed: string[], reviewedAt: number, quests: Quest[], completions: Completion[]): string[] {
  const undone = new Set(cs.map((c) => c.id));
  return closed.filter((id) => {
    const q = quests.find((x) => x.id === id);
    if (!q || q.active) return false;
    return !completions.some((c) => c.questId === id && c.status === 'approved' && !undone.has(c.id) && (c.reviewedAt ?? 0) >= reviewedAt);
  });
}

/** A one-time quest that was closed by approval rather than archived by hand. */
export function isDoneQuest(q: Quest, completions: Completion[]): boolean {
  return !q.active && questRepeat(q) === 'none' && completions.some((c) => c.questId === q.id && c.status === 'approved');
}

/** Short label for a quest's repeat setting. */
export function repeatLabel(r: QuestRepeat): string {
  return r === 'daily' ? 'Repeats daily' : r === 'weekly' ? 'Repeats weekly' : 'One time';
}

export const QUEST_ICONS: readonly QuestIcon[] = ['dish', 'shirt', 'desk', 'bed', 'plant', 'trash', 'book', 'paw'];

/** The quest's icon, or the flag icon when it has none (quests created before icons existed). */
export function questIcon(q: { icon?: unknown } | Record<string, unknown> | undefined): QuestIcon | 'flag' {
  const icon = q?.icon;
  return typeof icon === 'string' && (QUEST_ICONS as readonly string[]).includes(icon) ? (icon as QuestIcon) : 'flag';
}

export interface QuestTemplate {
  title: string;
  icon: QuestIcon;
  rewardCents: number;
}

/** Built-in chores for the "New quest" picker. */
export const QUEST_TEMPLATES: readonly QuestTemplate[] = [
  { title: 'Do the dishes', icon: 'dish', rewardCents: 100 },
  { title: 'Help with laundry', icon: 'shirt', rewardCents: 75 },
  { title: 'Tidy your desk', icon: 'desk', rewardCents: 50 },
  { title: 'Make your bed', icon: 'bed', rewardCents: 25 },
  { title: 'Water the plants', icon: 'plant', rewardCents: 50 },
  { title: 'Take out the trash', icon: 'trash', rewardCents: 50 },
  { title: 'Finish homework', icon: 'book', rewardCents: 100 },
  { title: 'Feed the pet', icon: 'paw', rewardCents: 25 },
];

/** The active quest a template was already used for, matched by title. */
export function activeQuestForTemplate(t: QuestTemplate, quests: Quest[]): Quest | undefined {
  const norm = (s: string) => s.trim().toLowerCase();
  return quests.find((q) => q.active && norm(q.title) === norm(t.title));
}
