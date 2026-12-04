import type { Completion, Quest, QuestIcon, QuestRepeat } from '../types';
import { isSameDay, startOfWeek } from './dates';

export type QuestCardState = 'avail' | 'pending' | 'locked' | 'rejected';

/**
 * How often a quest comes back. Quests saved before `repeat` existed fall back to
 * `oncePerDay`: true → daily, false → one-time.
 */
export function questRepeat(q: { oncePerDay?: unknown; repeat?: unknown } | Record<string, unknown>): QuestRepeat {
  if (q.repeat === 'none' || q.repeat === 'daily' || q.repeat === 'weekly') return q.repeat;
  return q.oncePerDay ? 'daily' : 'none';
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

/** The ids of the one-time quests that approving these completions closes (still active ones only). */
export function questsClosedBy(cs: Completion[], quests: Quest[]): string[] {
  const ids = new Set(cs.map((c) => c.questId));
  return quests.filter((q) => ids.has(q.id) && q.active && questRepeat(q) === 'none').map((q) => q.id);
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
