import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AppState, Backend } from '../backend/types';
import type { Completion, Me, Quest, QuestIcon, QuestRepeat, Redemption, Role, RoleDoc } from '../types';

interface Ctx {
  backend: Backend;
  state: AppState;
}
const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ backend, children }: { backend: Backend; children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  useEffect(() => backend.subscribe(setState), [backend]);
  if (!state) return null;
  return <StoreCtx.Provider value={{ backend, state }}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('useStore outside StoreProvider');
  return c;
}

/** For screens behind sign-in. */
export function useApp() {
  const { backend, state } = useStore();
  if (state.auth.status !== 'ready') throw new Error('useApp needs a signed-in user');
  const me = state.auth.me;
  const { data } = state;
  const helpers = useMemo(() => {
    const kids = data.roles.filter((r) => r.role === 'kid' && r.uid) as Required<RoleDoc>[];
    const nameOf = (uid?: string | null) => (uid ? data.roles.find((r) => r.uid === uid)?.name ?? (uid === me.uid ? me.name : 'someone') : '—');
    return { kids, nameOf };
  }, [data.roles, me]);
  const actions = useMemo(() => makeActions(backend, me), [backend, me]);
  return { backend, me, data, loaded: state.loaded, online: state.online, remoteChange: state.remoteChange, ...helpers, actions };
}

export function makeActions(b: Backend, me: Me) {
  const now = () => Date.now();
  return {
    submitCompletion: (q: Quest) =>
      b.create('completions', {
        questId: q.id,
        questTitle: q.title,
        rewardCents: q.rewardCents,
        kidUid: me.uid,
        kidName: me.name,
        status: 'pending',
        submittedAt: now(),
      }),
    /**
     * Approve or reject. `closeQuestIds` are one-time quests to close in the same write
     * (see questsClosedBy); unreview reopens them.
     */
    review: (c: Completion, status: 'approved' | 'rejected', closeQuestIds: string[] = []) =>
      b.writeMany([
        { coll: 'completions', id: c.id, patch: { status, reviewedBy: me.uid, reviewedAt: now() } },
        ...closeQuestIds.map((id) => ({ coll: 'quests' as const, id, patch: { active: false } })),
      ]),
    unreview: (c: Completion, reopenQuestIds: string[] = []) =>
      b.writeMany([
        { coll: 'completions', id: c.id, patch: { status: 'pending', reviewedBy: null, reviewedAt: null } },
        ...reopenQuestIds.map((id) => ({ coll: 'quests' as const, id, patch: { active: true } })),
      ]),
    approveAll: (cs: Completion[], closeQuestIds: string[] = []) =>
      b.writeMany([
        ...cs.map((c) => ({ coll: 'completions' as const, id: c.id, patch: { status: 'approved', reviewedBy: me.uid, reviewedAt: now() } })),
        ...closeQuestIds.map((id) => ({ coll: 'quests' as const, id, patch: { active: false } })),
      ]),
    unreviewAll: (cs: Completion[], reopenQuestIds: string[] = []) =>
      b.writeMany([
        ...cs.map((c) => ({ coll: 'completions' as const, id: c.id, patch: { status: 'pending', reviewedBy: null, reviewedAt: null } })),
        ...reopenQuestIds.map((id) => ({ coll: 'quests' as const, id, patch: { active: true } })),
      ]),
    redeem: (amountCents: number, note: string) =>
      b.create('redemptions', { kidUid: me.uid, amountCents, ...(note.trim() ? { note: note.trim() } : {}), createdAt: now() }),
    undoRedemption: (r: Redemption) => b.remove('redemptions', r.id),
    saveQuest: (id: string | undefined, f: { title: string; description: string; icon: QuestIcon | 'flag'; rewardCents: number; repeat: QuestRepeat; active: boolean }) => {
      // oncePerDay mirrors repeat === 'daily' for the rules and for clients from before `repeat`
      const fields: Record<string, unknown> = {
        title: f.title.trim(), description: f.description.trim(), rewardCents: f.rewardCents,
        repeat: f.repeat, oncePerDay: f.repeat === 'daily', active: f.active,
      };
      if (f.icon !== 'flag') fields.icon = f.icon;
      return id ? b.update('quests', id, fields) : b.create('quests', { ...fields, createdBy: me.uid, createdAt: now() });
    },
    setQuestActive: (q: Quest, active: boolean) => b.update('quests', q.id, { active }),
    addPerson: (email: string, name: string, role: Role) => b.set('roles', email.trim().toLowerCase(), { name: name.trim(), role }),
    removePerson: (r: RoleDoc) => b.remove('roles', r.id),
    addAdjustment: (kidUid: string, amountCents: number, reason: string) =>
      b.create('adjustments', { kidUid, amountCents, reason: reason.trim(), by: me.uid, createdAt: now() }),
  };
}
export type Actions = ReturnType<typeof makeActions>;
