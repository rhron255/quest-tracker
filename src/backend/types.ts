import type { CollectionName, Data, Me } from '../types';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'notAllowed'; email: string }
  | { status: 'ready'; me: Me };

export interface AppState {
  auth: AuthState;
  data: Data;
  /** false until the first snapshot of every collection arrived */
  loaded: boolean;
  online: boolean;
  /** true when the latest data change came from another device / tab (drives live notices) */
  remoteChange: boolean;
}

/** A sign-in choice on the demo sign-in screen. */
export interface DemoPersona {
  email: string;
  name: string;
  label: string;
}

export interface Backend {
  mode: 'demo' | 'firebase';
  subscribe(cb: (s: AppState) => void): () => void;
  /** Firebase: Google popup. Demo: sign in as the given persona email. */
  signIn(email?: string): Promise<void>;
  signOut(): Promise<void>;
  create(coll: CollectionName, data: Record<string, unknown>): Promise<string>;
  update(coll: CollectionName, id: string, patch: Record<string, unknown>): Promise<void>;
  set(coll: CollectionName, id: string, data: Record<string, unknown>): Promise<void>;
  remove(coll: CollectionName, id: string): Promise<void>;
  /** Several updates in one atomic write. */
  updateMany(coll: CollectionName, updates: { id: string; patch: Record<string, unknown> }[]): Promise<void>;
  /** Several updates, across collections, in one atomic write. */
  writeMany(writes: { coll: CollectionName; id: string; patch: Record<string, unknown> }[]): Promise<void>;
  /** Demo only */
  personas?(): DemoPersona[];
  reset?(): void;
}

export const emptyData = (): Data => ({ roles: [], quests: [], completions: [], redemptions: [], adjustments: [] });

/** Applies the same visibility the security rules enforce, so demo mode behaves like the real thing. */
export function visibleTo(me: Me, d: Data): Data {
  if (me.role !== 'kid') return d;
  const mine = <T extends { kidUid: string }>(xs: T[]) => xs.filter((x) => x.kidUid === me.uid);
  return {
    roles: d.roles.filter((r) => r.id === me.email),
    quests: d.quests,
    completions: mine(d.completions),
    redemptions: mine(d.redemptions),
    adjustments: mine(d.adjustments),
  };
}
