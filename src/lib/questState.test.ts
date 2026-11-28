import { describe, expect, it } from 'vitest';
import { activeQuestForTemplate, questIcon, questStateFor, QUEST_TEMPLATES } from './questState';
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
  it('does not lock repeatable quests', () => {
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
