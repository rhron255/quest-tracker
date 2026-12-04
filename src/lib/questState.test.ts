import { describe, expect, it } from 'vitest';
import { activeQuestForTemplate, isDoneQuest, questIcon, questRepeat, questsClosedBy, questsReopenedBy, questStateFor, QUEST_TEMPLATES } from './questState';
import type { Completion, Quest } from '../types';

const now = new Date(2026, 10, 28, 15, 0).getTime();
const yesterday = now - 86400000;
const quest = (oncePerDay: boolean): Quest => ({
  id: 'q1', title: 'Make your bed', rewardCents: 25, oncePerDay, active: true, createdBy: 'mom', createdAt: 0,
});
const comp = (status: Completion['status'], submittedAt: number, kidUid = 'sam'): Completion => ({
  id: Math.random().toString(), questId: 'q1', questTitle: '', rewardCents: 25, kidUid, kidName: '', status, submittedAt,
});

describe('questStateFor', () => {
  it('is available with no completions', () => {
    expect(questStateFor(quest(true), 'sam', [], now)).toBe('avail');
  });
  it('is pending while a completion waits, even from yesterday', () => {
    expect(questStateFor(quest(false), 'sam', [comp('pending', yesterday)], now)).toBe('pending');
  });
  it('locks once-per-day quests approved today', () => {
    expect(questStateFor(quest(true), 'sam', [comp('approved', now - 1000)], now)).toBe('locked');
  });
  it('does not lock one-time quests (approving closes them instead)', () => {
    expect(questStateFor(quest(false), 'sam', [comp('approved', now - 1000)], now)).toBe('avail');
  });
  it('unlocks the next day', () => {
    expect(questStateFor(quest(true), 'sam', [comp('approved', yesterday)], now)).toBe('avail');
  });
  it('shows rejected when the latest completion today was rejected', () => {
    expect(questStateFor(quest(true), 'sam', [comp('rejected', now - 1000)], now)).toBe('rejected');
  });
  it('rejected then approved today → locked', () => {
    expect(questStateFor(quest(true), 'sam', [comp('rejected', now - 5000), comp('approved', now - 1000)], now)).toBe('locked');
  });
  it('ignores other kids', () => {
    expect(questStateFor(quest(true), 'sam', [comp('pending', now, 'other')], now)).toBe('avail');
  });
});

describe('weekly quests', () => {
  // now is Saturday Nov 28 2026; the week started Sunday Nov 22
  const weekly: Quest = { ...quest(false), repeat: 'weekly' };
  const sunday = new Date(2026, 10, 22, 9, 0).getTime();
  const lastSaturday = new Date(2026, 10, 21, 20, 0).getTime();
  it('locks when approved earlier this week', () => {
    expect(questStateFor(weekly, 'sam', [comp('approved', sunday)], now)).toBe('locked');
  });
  it('unlocks when the new week starts on Sunday', () => {
    expect(questStateFor(weekly, 'sam', [comp('approved', lastSaturday)], now)).toBe('avail');
    expect(questStateFor(weekly, 'sam', [comp('approved', now)], new Date(2026, 10, 29, 0, 1).getTime())).toBe('avail');
  });
  it('can be retried after a rejection', () => {
    expect(questStateFor(weekly, 'sam', [comp('rejected', now - 1000)], now)).toBe('rejected');
  });
  it('goes by when the kid submitted, not when it was approved', () => {
    // submitted Saturday of last week, approved on Sunday: counts for last week
    const lateApproval = { ...comp('approved', lastSaturday), reviewedAt: sunday };
    expect(questStateFor(weekly, 'sam', [lateApproval], now)).toBe('avail');
  });
});

describe('questRepeat', () => {
  it('reads the stored repeat', () => {
    expect(questRepeat({ oncePerDay: false, repeat: 'weekly' })).toBe('weekly');
    expect(questRepeat({ oncePerDay: true, repeat: 'daily' })).toBe('daily');
    expect(questRepeat({ oncePerDay: false, repeat: 'none' })).toBe('none');
  });
  it('falls back to oncePerDay on older quests', () => {
    expect(questRepeat({ oncePerDay: true })).toBe('daily');
    expect(questRepeat({ oncePerDay: false })).toBe('none');
    expect(questRepeat({ oncePerDay: false, repeat: 'monthly' })).toBe('none');
  });
  it('lets oncePerDay win when an older client changed it alone', () => {
    // "Once per day" turned off on a daily quest
    expect(questRepeat({ oncePerDay: false, repeat: 'daily' })).toBe('none');
    // "Once per day" turned on on a one-time or weekly quest
    expect(questRepeat({ oncePerDay: true, repeat: 'none' })).toBe('daily');
    expect(questRepeat({ oncePerDay: true, repeat: 'weekly' })).toBe('daily');
  });
});

describe('closing one-time quests', () => {
  const q = (id: string, over: Partial<Quest> = {}): Quest => ({ ...quest(false), id, ...over });
  const c = (id: string, questId: string, status: Completion['status'] = 'pending', kidUid = 'sam'): Completion => ({ ...comp(status, now, kidUid), id, questId });

  it('closes active one-time quests, once each, and never repeating or closed ones', () => {
    const quests = [q('one'), q('daily', { oncePerDay: true }), q('weekly', { repeat: 'weekly' }), q('closed', { active: false })];
    const cs = [c('1', 'one'), c('2', 'one'), c('3', 'daily'), c('4', 'weekly'), c('5', 'closed'), c('6', 'gone')];
    expect(questsClosedBy(cs, 'approved', quests, cs)).toEqual(['one']);
  });
  it('stays open while another kid\'s completion is waiting, and the last approval closes it', () => {
    const a = c('a', 'one'), b = c('b', 'one', 'pending', 'sib');
    expect(questsClosedBy([a], 'approved', [q('one')], [a, b])).toEqual([]);
    expect(questsClosedBy([b], 'approved', [q('one')], [{ ...a, status: 'approved' }, b])).toEqual(['one']);
  });
  it('a rejection closes it only when an earlier completion was approved', () => {
    const a = c('a', 'one', 'approved'), b = c('b', 'one', 'pending', 'sib');
    expect(questsClosedBy([b], 'rejected', [q('one')], [a, b])).toEqual(['one']);
    expect(questsClosedBy([b], 'rejected', [q('one')], [b])).toEqual([]);
  });

  const T = now - 1000; // when the review being undone happened
  const approvedAt = (x: Completion, at: number): Completion => ({ ...x, status: 'approved', reviewedAt: at });
  it('Undo reopens a quest its review closed, whatever its older history', () => {
    const a = approvedAt(c('a', 'one'), T), old = approvedAt(c('old', 'one'), T - 86400000);
    expect(questsReopenedBy([a], ['one'], T, [q('one', { active: false })], [a, old])).toEqual(['one']);
  });
  it('Undo leaves it closed when another approval of it came since', () => {
    const a = approvedAt(c('a', 'one'), T), b = approvedAt(c('b', 'one', 'pending', 'sib'), T + 5000);
    expect(questsReopenedBy([a], ['one'], T, [q('one', { active: false })], [a, b])).toEqual([]);
  });
  it('Undo only touches quests its review closed, and skips ones already back', () => {
    const a = approvedAt(c('a', 'one'), T);
    expect(questsReopenedBy([a], [], T, [q('one', { active: false })], [a])).toEqual([]);
    expect(questsReopenedBy([a], ['one'], T, [q('one')], [a])).toEqual([]);
  });

  it('tells done quests from archived ones', () => {
    const done = q('one', { active: false });
    expect(isDoneQuest(done, [c('a', 'one', 'approved')])).toBe(true);
    expect(isDoneQuest(done, [c('a', 'one', 'rejected')])).toBe(false);
    expect(isDoneQuest(q('d', { active: false, oncePerDay: true }), [c('a', 'd', 'approved')])).toBe(false);
  });
});

describe('questIcon', () => {
  it('uses a valid stored icon', () => {
    expect(questIcon({ icon: 'paw' })).toBe('paw');
  });
  it('falls back to the flag for missing or unknown icons', () => {
    expect(questIcon({})).toBe('flag');
    expect(questIcon({ icon: 'rocket' })).toBe('flag');
    expect(questIcon(undefined)).toBe('flag');
  });
});

describe('activeQuestForTemplate', () => {
  it('matches active quests by title, ignoring case', () => {
    const dishes = { ...quest(false), id: 'q9', title: 'do the Dishes ' };
    expect(activeQuestForTemplate(QUEST_TEMPLATES[0], [dishes])?.id).toBe('q9');
    expect(activeQuestForTemplate(QUEST_TEMPLATES[0], [{ ...dishes, active: false }])).toBeUndefined();
  });
});
