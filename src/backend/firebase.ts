import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Query,
  type Unsubscribe,
} from 'firebase/firestore';
import { firebaseConfig } from '../firebase';
import type { CollectionName, Data, Me, RoleDoc } from '../types';
import { emptyData, type AppState, type AuthState, type Backend } from './types';

export function createFirebaseBackend(): Backend {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = initializeFirestore(app, { localCache: persistentLocalCache(), ignoreUndefinedProperties: true });

  let authState: AuthState = { status: 'loading' };
  let data: Data = emptyData();
  let loaded = false;
  let online = navigator.onLine;
  let remoteChange = false;
  const subs = new Set<(s: AppState) => void>();
  let roleUnsub: Unsubscribe | null = null;
  let dataUnsubs: Unsubscribe[] = [];
  let listeningAs = ''; // `${uid}:${role}` the data listeners were started for

  const emit = () => {
    const s: AppState = { auth: authState, data, loaded, online, remoteChange };
    subs.forEach((cb) => cb(s));
  };
  const stopData = () => {
    dataUnsubs.forEach((u) => u());
    dataUnsubs = [];
    listeningAs = '';
    data = emptyData();
    loaded = false;
  };

  const startData = (me: Me) => {
    const key = `${me.uid}:${me.role}`;
    if (listeningAs === key) return;
    stopData();
    listeningAs = key;
    const isKid = me.role === 'kid';
    const scoped = (name: CollectionName): Query =>
      isKid ? query(collection(db, name), where('kidUid', '==', me.uid)) : collection(db, name);
    const queries: [CollectionName, Query][] = [
      ['quests', collection(db, 'quests')],
      ['completions', scoped('completions')],
      ['redemptions', scoped('redemptions')],
      ['adjustments', scoped('adjustments')],
    ];
    if (!isKid) queries.push(['roles', collection(db, 'roles')]);
    const seen = new Set<CollectionName>();
    for (const [name, q] of queries) {
      dataUnsubs.push(
        onSnapshot(
          q,
          (snap) => {
            data = { ...data, [name]: snap.docs.map((d) => ({ ...d.data(), id: d.id })) };
            // local writes arrive with pending writes; everything else came from another device
            remoteChange = !snap.metadata.hasPendingWrites;
            seen.add(name);
            if (seen.size === queries.length) loaded = true;
            emit();
          },
          (err) => console.error(`listen ${name}`, err),
        ),
      );
    }
  };

  const onUser = (user: User | null) => {
    roleUnsub?.();
    roleUnsub = null;
    stopData();
    if (!user || !user.email) {
      authState = { status: 'signedOut' };
      emit();
      return;
    }
    const email = user.email.toLowerCase();
    authState = { status: 'loading' };
    emit();
    roleUnsub = onSnapshot(
      doc(db, 'roles', email),
      (snap) => {
        if (!snap.exists()) {
          stopData();
          authState = { status: 'notAllowed', email };
          emit();
          return;
        }
        const r = { ...(snap.data() as Omit<RoleDoc, 'id'>), id: email };
        if (r.uid !== user.uid) updateDoc(snap.ref, { uid: user.uid }).catch((e) => console.error('uid backfill', e));
        const me: Me = { uid: user.uid, email, name: r.name, role: r.role };
        authState = { status: 'ready', me };
        startData(me);
        if (me.role === 'kid') data = { ...data, roles: [{ ...r, uid: user.uid }] };
        emit();
      },
      () => {
        // permission errors mean no role doc we can read
        authState = { status: 'notAllowed', email };
        emit();
      },
    );
  };

  onAuthStateChanged(auth, onUser);
  window.addEventListener('online', () => { online = true; emit(); });
  window.addEventListener('offline', () => { online = false; emit(); });

  return {
    mode: 'firebase',
    subscribe(cb) {
      subs.add(cb);
      cb({ auth: authState, data, loaded, online, remoteChange: false });
      return () => { subs.delete(cb); };
    },
    async signIn() {
      await signInWithPopup(auth, new GoogleAuthProvider());
    },
    async signOut() {
      await signOut(auth);
    },
    async create(c, d) {
      const ref = await addDoc(collection(db, c), d);
      return ref.id;
    },
    async update(c, id, patch) {
      await updateDoc(doc(db, c, id), patch as Record<string, never>);
    },
    async set(c, id, d) {
      await setDoc(doc(db, c, id), d);
    },
    async remove(c, id) {
      await deleteDoc(doc(db, c, id));
    },
    async updateMany(c, updates) {
      const batch = writeBatch(db);
      for (const u of updates) batch.update(doc(db, c, u.id), u.patch as Record<string, never>);
      await batch.commit();
    },
    async writeMany(writes) {
      const batch = writeBatch(db);
      for (const w of writes) batch.update(doc(db, w.coll, w.id), w.patch as Record<string, never>);
      await batch.commit();
    },
  };
}
