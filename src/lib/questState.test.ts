import { describe, expect, it } from 'vitest';
import { activeQuestForTemplate, questIcon, questRepeat, questsClosedBy, questStateFor, QUEST_TEMPLATES } from './questState';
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
  it('repeat overrides oncePerDay', () => {
    expect(questStateFor({ ...quest(true), repeat: 'weekly' }, 'sam', [comp('approved', yesterday)], now)).toBe('locked');
    expect(questStateFor({ ...quest(true), repeat: 'none' }, 'sam', [comp('approved', now - 1000)], now)).toBe('avail');
  });
});

describe('questRepeat', () => {
  it('reads the stored repeat', () => {
    expect(questRepeat({ oncePerDay: false, repeat: 'weekly' })).toBe('weekly');
    expect(questRepeat({ oncePerDay: true, repeat: 'none' })).toBe('none');
  });
  it('falls back to oncePerDay on older quests', () => {
    expect(questRepeat({ oncePerDay: true })).toBe('daily');
    expect(questRepeat({ oncePerDay: false })).toBe('none');
    expect(questRepeat({ oncePerDay: false, repeat: 'monthly' })).toBe('none');
  });
});

describe('questsClosedBy', () => {
  const q = (id: string, over: Partial<Quest> = {}): Quest => ({ ...quest(false), id, ...over });
  const c = (questId: string): Completion => ({ ...comp('pending', now), questId });
  it('closes active one-time quests, once each', () => {
    const quests = [q('one'), q('daily', { oncePerDay: true }), q('weekly', { repeat: 'weekly' }), q('closed', { active: false })];
    expect(questsClosedBy([c('one'), c('one'), c('daily'), c('weekly'), c('closed'), c('gone')], quests)).toEqual(['one']);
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
