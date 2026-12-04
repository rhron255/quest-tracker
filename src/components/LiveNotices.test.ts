import { describe, expect, it } from 'vitest';
import { diffNotices } from './LiveNotices';
import type { Completion, Data, Me, Quest } from '../types';

const kid: Me = { uid: 'u_sam', email: 'sam@x', name: 'Sam', role: 'kid' };
const mom: Me = { uid: 'u_mom', email: 'mom@x', name: 'Mom', role: 'parent' };
const nameOf = (uid?: string | null) => ({ u_mom: 'Mom', u_sam: 'Sam' } as Record<string, string>)[uid ?? ''] ?? '?';
const quest = (over: Partial<Quest> = {}): Quest => ({ id: 'q1', title: 'Dishes', rewardCents: 100, oncePerDay: false, active: true, createdBy: 'u_mom', createdAt: 0, ...over });
const comp = (over: Partial<Completion> = {}): Completion => ({
  id: 'c1', questId: 'q1', questTitle: 'Dishes', rewardCents: 100, kidUid: 'u_sam', kidName: 'Sam', status: 'pending', submittedAt: 0, ...over,
});
const data = (over: Partial<Data> = {}): Data => ({ roles: [], quests: [], completions: [], redemptions: [], adjustments: [], ...over });

describe('diffNotices', () => {
  it('announces new and re-activated quests', () => {
    expect(diffNotices(data(), data({ quests: [quest()] }), kid, nameOf)).toEqual([{ text: 'New quest: Dishes · $1.00', ids: ['q1'] }]);
    expect(diffNotices(data({ quests: [quest({ active: false })] }), data({ quests: [quest()] }), kid, nameOf)[0].text).toBe('Back on the board: Dishes · $1.00');
  });
  it('stays quiet about a quest reopened by undoing its approval', () => {
    const before = data({ quests: [quest({ active: false })], completions: [comp({ status: 'approved' })] });
    const after = data({ quests: [quest()], completions: [comp()] });
    expect(diffNotices(before, after, kid, nameOf)).toEqual([]);
  });
  it('announces edited quests but not archived ones', () => {
    expect(diffNotices(data({ quests: [quest()] }), data({ quests: [quest({ rewardCents: 150 })] }), kid, nameOf)[0].text).toBe('Quest updated: Dishes · $1.50');
    expect(diffNotices(data({ quests: [quest()] }), data({ quests: [quest({ active: false })] }), kid, nameOf)).toEqual([]);
  });
  it('tells the kid about approvals and rejections', () => {
    const before = data({ completions: [comp()] });
    expect(diffNotices(before, data({ completions: [comp({ status: 'approved', reviewedBy: 'u_mom' })] }), kid, nameOf)[0].text).toBe('Mom approved Dishes · +$1.00');
    expect(diffNotices(before, data({ completions: [comp({ status: 'rejected' })] }), kid, nameOf)[0].text).toBe('Not quite — try “Dishes” again');
  });
  it('tells parents about finished quests and redemptions', () => {
    const n = diffNotices(data(), data({ completions: [comp()], redemptions: [{ id: 'r1', kidUid: 'u_sam', amountCents: 500, note: 'Lego', createdAt: 0 }] }), mom, nameOf);
    expect(n.map((x) => x.text)).toEqual(['Sam finished Dishes', 'Sam redeemed $5.00 · “Lego”']);
  });
  it('is quiet when nothing relevant changed', () => {
    const d = data({ quests: [quest()], completions: [comp()] });
    expect(diffNotices(d, d, kid, nameOf)).toEqual([]);
    expect(diffNotices(d, d, mom, nameOf)).toEqual([]);
  });
});
