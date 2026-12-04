import type { CollectionName, Data, Me } from '../types';
import { emptyData, visibleTo, type AppState, type AuthState, type Backend, type DemoPersona } from './types';

const KEY = 'qt-demo-v1';
const AUTH_KEY = 'qt-demo-auth';
const STRANGER = 'friend@gmail.com';

/** Sample family matching the design mockups, with times relative to now. */
export function seedData(now = Date.now()): Data {
  const min = 60000;
  const day = 86400000;
  const at = (daysAgo: number, h: number, m: number) => {
    const d = new Date(now - daysAgo * day);
    d.setHours(h, m, 0, 0);
    return Math.min(d.getTime(), now - 5 * min);
  };
  const q = (id: string, title: string, icon: string, description: string, rewardCents: number, repeat: 'none' | 'daily' | 'weekly', active = true) => ({
    id, title, ...(icon ? { icon } : {}), description, rewardCents, repeat, oncePerDay: repeat === 'daily', active, createdBy: 'u_mom', createdAt: now - 20 * day,
  });
  const c = (id: string, questId: string, questTitle: string, rewardCents: number, status: 'pending' | 'approved' | 'rejected', submittedAt: number, reviewer?: string) => ({
    id, questId, questTitle, rewardCents, kidUid: 'u_sam', kidName: 'Sam', status, submittedAt,
    reviewedBy: reviewer ?? null, reviewedAt: reviewer ? submittedAt + 3 * min : null,
  });
  return {
    roles: [
      { id: 'ron@example.com', role: 'admin', name: 'Ron', uid: 'u_ron' },
      { id: 'mom@example.com', role: 'parent', name: 'Mom', uid: 'u_mom' },
      { id: 'dad@example.com', role: 'parent', name: 'Dad', uid: 'u_dad' },
      { id: 'sam@example.com', role: 'kid', name: 'Sam', uid: 'u_sam' },
    ],
    quests: [
      q('q_dishes', 'Do the dishes', 'dish', 'Plates and cups into the dishwasher', 100, 'none'),
      q('q_laundry', 'Help with laundry', 'shirt', 'Fold and put away your clothes', 75, 'weekly'),
      q('q_bed', 'Make your bed', 'bed', 'Sheets straight, pillow on top', 25, 'daily'),
      q('q_desk', 'Tidy your desk', 'desk', 'Books stacked, nothing on the floor', 50, 'daily'),
      q('q_plants', 'Water the plants', 'plant', 'Living room and kitchen', 50, 'none'),
      q('q_trash', 'Take out the trash', 'trash', 'Tuesday and Friday nights', 50, 'weekly', false),
      q('q_car', 'Wash the car', '', 'With Dad, on the weekend', 200, 'none', false),
    ],
    completions: [
      c('c_8f2a', 'q_dishes', 'Do the dishes', 100, 'pending', now - 2 * min),
      c('c_7d11', 'q_laundry', 'Help with laundry', 75, 'pending', now - 25 * min),
      c('c_7a03', 'q_plants', 'Water the plants', 50, 'pending', at(0, 9, 40)),
      c('c_6b90', 'q_bed', 'Make your bed', 25, 'rejected', at(0, 8, 5), 'u_dad'),
      c('c_6a47', 'q_desk', 'Tidy your desk', 50, 'approved', at(0, 7, 50), 'u_mom'),
      c('c_5e02', 'q_dishes', 'Do the dishes', 100, 'approved', at(1, 19, 30), 'u_dad'),
      c('c_5d19', 'q_bed', 'Make your bed', 25, 'approved', at(1, 8, 0), 'u_mom'),
      c('c_4c3d', 'q_plants', 'Water the plants', 50, 'approved', at(3, 17, 10), 'u_mom'),
      c('c_3b88', 'q_dishes', 'Do the dishes', 100, 'approved', at(4, 19, 0), 'u_dad'),
      c('c_2a51', 'q_laundry', 'Help with laundry', 75, 'approved', at(5, 16, 30), 'u_mom'),
      c('c_1f07', 'q_trash', 'Take out the trash', 50, 'approved', at(6, 20, 0), 'u_dad'),
    ],
    redemptions: [
      { id: 'r_91ce', kidUid: 'u_sam', amountCents: 500, note: 'A new Lego set', createdAt: at(1, 18, 15) },
      { id: 'r_80ab', kidUid: 'u_sam', amountCents: 200, note: 'Ice cream', createdAt: at(6, 15, 0) },
    ],
    adjustments: [
      { id: 'a_17f3', kidUid: 'u_sam', amountCents: 500, reason: 'Birthday bonus', by: 'u_ron', createdAt: at(1, 9, 0) },
      { id: 'a_0c2e', kidUid: 'u_sam', amountCents: 500, reason: 'Starting balance', by: 'u_ron', createdAt: at(7, 9, 0) },
    ],
  } as Data;
}

function load<T>(key: string): T | null {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}
function save(key: string, v: unknown) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode etc. — demo still works in memory */
  }
}

const prefix: Record<CollectionName, string> = { roles: '', quests: 'q_', completions: 'c_', redemptions: 'r_', adjustments: 'a_' };
const newId = (coll: CollectionName) => prefix[coll] + Math.random().toString(16).slice(2, 6);

/** In-browser backend: everything lives in localStorage. Used when Firebase isn't configured. */
export function createDemoBackend(): Backend {
  let data: Data = load<Data>(KEY) ?? seedData();
  let authEmail: string | null = load<string>(AUTH_KEY);
  let online = typeof navigator === 'undefined' ? true : navigator.onLine;
  let remoteChange = false;
  const subs = new Set<(s: AppState) => void>();

  const auth = (): AuthState => {
    if (!authEmail) return { status: 'signedOut' };
    const r = data.roles.find((x) => x.id === authEmail);
    if (!r) return { status: 'notAllowed', email: authEmail };
    const me: Me = { uid: r.uid ?? 'u_' + r.id.split('@')[0], email: r.id, name: r.name, role: r.role };
    return { status: 'ready', me };
  };
  const state = (): AppState => {
    const a = auth();
    return { auth: a, data: a.status === 'ready' ? visibleTo(a.me, data) : emptyData(), loaded: true, online, remoteChange };
  };
  const emit = (remote = false) => {
    remoteChange = remote;
    if (!remote) save(KEY, data);
    const s = state();
    subs.forEach((cb) => cb(s));
  };
  const coll = (c: CollectionName) => data[c] as unknown as Array<Record<string, unknown> & { id: string }>;
  const replace = (c: CollectionName, rows: Array<Record<string, unknown>>) => {
    data = { ...data, [c]: rows };
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => { online = true; emit(); });
    window.addEventListener('offline', () => { online = false; emit(); });
    // keep several tabs of the demo in sync
    window.addEventListener('storage', (e) => {
      if (e.key === KEY) { data = load<Data>(KEY) ?? seedData(); emit(true); }
    });
  }

  return {
    mode: 'demo',
    subscribe(cb) {
      subs.add(cb);
      cb(state());
      return () => { subs.delete(cb); };
    },
    async signIn(email) {
      authEmail = (email ?? STRANGER).toLowerCase();
      save(AUTH_KEY, authEmail);
      // like the real app: record the uid on first sign-in
      emit();
    },
    async signOut() {
      authEmail = null;
      save(AUTH_KEY, null);
      emit();
    },
    async create(c, d) {
      const id = newId(c);
      replace(c, [...coll(c), { ...d, id }]);
      emit();
      return id;
    },
    async update(c, id, patch) {
      replace(c, coll(c).map((x) => (x.id === id ? { ...x, ...patch } : x)));
      emit();
    },
    async set(c, id, d) {
      const rows = coll(c).filter((x) => x.id !== id);
      replace(c, [...rows, { ...d, id }]);
      emit();
    },
    async remove(c, id) {
      replace(c, coll(c).filter((x) => x.id !== id));
      emit();
    },
    async updateMany(c, updates) {
      const byId = new Map(updates.map((u) => [u.id, u.patch]));
      replace(c, coll(c).map((x) => (byId.has(x.id) ? { ...x, ...byId.get(x.id) } : x)));
      emit();
    },
    async writeMany(writes) {
      for (const w of writes) replace(w.coll, coll(w.coll).map((x) => (x.id === w.id ? { ...x, ...w.patch } : x)));
      emit();
    },
    personas(): DemoPersona[] {
      const label: Record<string, string> = { admin: 'Admin', parent: 'Parent', kid: 'Kid' };
      return [
        ...data.roles.map((r) => ({ email: r.id, name: r.name, label: label[r.role] })),
        { email: STRANGER, name: 'A stranger', label: 'Not on the list' },
      ];
    },
    reset() {
      data = seedData();
      emit();
    },
  };
}
