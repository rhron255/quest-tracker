import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';

let env: RulesTestEnvironment;

const users = {
  admin: { uid: 'u_ron', email: 'ron@example.com' },
  mom: { uid: 'u_mom', email: 'mom@example.com' },
  sam: { uid: 'u_sam', email: 'sam@example.com' },
  sib: { uid: 'u_sib', email: 'sib@example.com' },
  stranger: { uid: 'u_x', email: 'friend@gmail.com' },
};
type Who = keyof typeof users;
const as = (who: Who) => env.authenticatedContext(users[who].uid, { email: users[who].email, email_verified: true }).firestore();

const completion = (over: Record<string, unknown> = {}) => ({
  questId: 'q_dishes', questTitle: 'Do the dishes', rewardCents: 100, kidUid: 'u_sam', kidName: 'Sam', status: 'pending', submittedAt: 1, ...over,
});

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-quest-tracker',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'roles/ron@example.com'), { name: 'Ron', role: 'admin', uid: 'u_ron' });
    await setDoc(doc(db, 'roles/mom@example.com'), { name: 'Mom', role: 'parent', uid: 'u_mom' });
    await setDoc(doc(db, 'roles/sam@example.com'), { name: 'Sam', role: 'kid', uid: 'u_sam' });
    await setDoc(doc(db, 'roles/sib@example.com'), { name: 'Sib', role: 'kid', uid: 'u_sib' });
    await setDoc(doc(db, 'quests/q_dishes'), { title: 'Do the dishes', rewardCents: 100, oncePerDay: false, active: true, createdBy: 'u_mom', createdAt: 1 });
    await setDoc(doc(db, 'quests/q_old'), { title: 'Old', rewardCents: 50, oncePerDay: false, active: false, createdBy: 'u_mom', createdAt: 1 });
    await setDoc(doc(db, 'completions/c1'), completion());
    await setDoc(doc(db, 'completions/c_sib'), completion({ kidUid: 'u_sib', kidName: 'Sib' }));
    await setDoc(doc(db, 'redemptions/r1'), { kidUid: 'u_sam', amountCents: 500, createdAt: 1 });
    await setDoc(doc(db, 'adjustments/a1'), { kidUid: 'u_sam', amountCents: 500, reason: 'Bonus', by: 'u_ron', createdAt: 1 });
  });
});

describe('strangers', () => {
  it('cannot read anything', async () => {
    await assertFails(getDoc(doc(as('stranger'), 'quests/q_dishes')));
    await assertFails(getDocs(collection(as('stranger'), 'completions')));
    await assertFails(getDoc(doc(as('stranger'), 'roles/ron@example.com')));
  });
  it('can read that they have no role doc', async () => {
    await assertSucceeds(getDoc(doc(as('stranger'), 'roles/friend@gmail.com')));
  });
  it('unauthenticated users get nothing', async () => {
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'quests/q_dishes')));
  });
});

describe('kid', () => {
  it('reads quests and only their own records', async () => {
    await assertSucceeds(getDocs(collection(as('sam'), 'quests')));
    await assertSucceeds(getDocs(query(collection(as('sam'), 'completions'), where('kidUid', '==', 'u_sam'))));
    await assertFails(getDocs(collection(as('sam'), 'completions')));
    await assertFails(getDoc(doc(as('sam'), 'completions/c_sib')));
    await assertSucceeds(getDocs(query(collection(as('sam'), 'adjustments'), where('kidUid', '==', 'u_sam'))));
  });
  it('can submit a pending completion with the real reward', async () => {
    await assertSucceeds(addDoc(collection(as('sam'), 'completions'), completion()));
  });
  it('cannot fake the reward, self-approve, submit for others, or use archived quests', async () => {
    await assertFails(addDoc(collection(as('sam'), 'completions'), completion({ rewardCents: 10000 })));
    await assertFails(addDoc(collection(as('sam'), 'completions'), completion({ status: 'approved' })));
    await assertFails(addDoc(collection(as('sam'), 'completions'), completion({ kidUid: 'u_sib' })));
    await assertFails(addDoc(collection(as('sam'), 'completions'), completion({ questId: 'q_old', rewardCents: 50 })));
  });
  it('cannot approve a completion and close its quest in a batch', async () => {
    const db = as('sam');
    const batch = writeBatch(db);
    batch.update(doc(db, 'completions/c1'), { status: 'approved', reviewedBy: 'u_sam', reviewedAt: 3 });
    batch.update(doc(db, 'quests/q_dishes'), { active: false });
    await assertFails(batch.commit());
  });
  it('cannot submit a completion for a quest closed by approval', async () => {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'quests/q_dishes'), { active: false, repeat: 'none' }));
    await assertFails(addDoc(collection(as('sam'), 'completions'), completion()));
  });
  it('cannot approve or edit completions', async () => {
    await assertFails(updateDoc(doc(as('sam'), 'completions/c1'), { status: 'approved' }));
    await assertFails(deleteDoc(doc(as('sam'), 'completions/c1')));
  });
  it('can redeem for themselves only, with a positive amount', async () => {
    await assertSucceeds(addDoc(collection(as('sam'), 'redemptions'), { kidUid: 'u_sam', amountCents: 100, note: 'Lego', createdAt: 2 }));
    await assertFails(addDoc(collection(as('sam'), 'redemptions'), { kidUid: 'u_sam', amountCents: -100, createdAt: 2 }));
    await assertFails(addDoc(collection(as('sam'), 'redemptions'), { kidUid: 'u_sib', amountCents: 100, createdAt: 2 }));
    await assertFails(deleteDoc(doc(as('sam'), 'redemptions/r1')));
  });
  it('cannot touch quests, adjustments or roles', async () => {
    await assertFails(updateDoc(doc(as('sam'), 'quests/q_dishes'), { rewardCents: 1000 }));
    await assertFails(addDoc(collection(as('sam'), 'adjustments'), { kidUid: 'u_sam', amountCents: 1000, reason: 'x', by: 'u_sam', createdAt: 1 }));
    await assertFails(updateDoc(doc(as('sam'), 'roles/sam@example.com'), { role: 'parent' }));
  });
  it('can record their own uid, and nothing else, on their role doc', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'roles/sam@example.com'), { name: 'Sam', role: 'kid' }));
    await assertSucceeds(updateDoc(doc(as('sam'), 'roles/sam@example.com'), { uid: 'u_sam' }));
    await assertFails(updateDoc(doc(as('sam'), 'roles/sam@example.com'), { uid: 'u_sam', name: 'Boss' }));
  });
});

describe('parent', () => {
  it('reads everything', async () => {
    await assertSucceeds(getDocs(collection(as('mom'), 'completions')));
    await assertSucceeds(getDocs(collection(as('mom'), 'roles')));
    await assertSucceeds(getDocs(collection(as('mom'), 'adjustments')));
  });
  it('approves and rejects, but only the review fields', async () => {
    await assertSucceeds(updateDoc(doc(as('mom'), 'completions/c1'), { status: 'approved', reviewedBy: 'u_mom', reviewedAt: 2 }));
    await assertFails(updateDoc(doc(as('mom'), 'completions/c1'), { rewardCents: 5000 }));
    await assertFails(updateDoc(doc(as('mom'), 'completions/c1'), { status: 'paid' }));
  });
  it('manages quests', async () => {
    await assertSucceeds(addDoc(collection(as('mom'), 'quests'), { title: 'Feed cat', rewardCents: 50, oncePerDay: true, active: true, createdBy: 'u_mom', createdAt: 1 }));
    await assertSucceeds(updateDoc(doc(as('mom'), 'quests/q_dishes'), { active: false }));
    await assertFails(addDoc(collection(as('mom'), 'quests'), { title: '', rewardCents: 50, oncePerDay: true, active: true }));
    await assertFails(addDoc(collection(as('mom'), 'quests'), { title: 'X', rewardCents: 0.5, oncePerDay: true, active: true }));
  });
  it('validates the optional quest icon', async () => {
    await assertSucceeds(addDoc(collection(as('mom'), 'quests'), { title: 'Feed pet', icon: 'paw', rewardCents: 25, oncePerDay: true, active: true, createdBy: 'u_mom', createdAt: 1 }));
    await assertFails(addDoc(collection(as('mom'), 'quests'), { title: 'Feed pet', icon: 'rocket', rewardCents: 25, oncePerDay: true, active: true, createdBy: 'u_mom', createdAt: 1 }));
    // existing quests without an icon can still be edited
    await assertSucceeds(updateDoc(doc(as('mom'), 'quests/q_dishes'), { rewardCents: 125 }));
    await assertSucceeds(updateDoc(doc(as('mom'), 'quests/q_dishes'), { icon: 'dish' }));
  });
  it('validates the optional quest repeat', async () => {
    const base = { title: 'Mow', rewardCents: 300, oncePerDay: false, active: true, createdBy: 'u_mom', createdAt: 1 };
    await assertSucceeds(addDoc(collection(as('mom'), 'quests'), { ...base, repeat: 'weekly' }));
    await assertSucceeds(addDoc(collection(as('mom'), 'quests'), { ...base, repeat: 'none' }));
    await assertSucceeds(addDoc(collection(as('mom'), 'quests'), { ...base, repeat: 'daily', oncePerDay: true }));
    await assertFails(addDoc(collection(as('mom'), 'quests'), { ...base, repeat: 'monthly' }));
    await assertFails(addDoc(collection(as('mom'), 'quests'), { ...base, repeat: true }));
    // existing quests without repeat can be given one
    await assertSucceeds(updateDoc(doc(as('mom'), 'quests/q_dishes'), { repeat: 'weekly' }));
  });
  it('approves a one-time quest and closes it in one batch, and can undo both', async () => {
    const db = as('mom');
    const approve = writeBatch(db);
    approve.update(doc(db, 'completions/c1'), { status: 'approved', reviewedBy: 'u_mom', reviewedAt: 3 });
    approve.update(doc(db, 'quests/q_dishes'), { active: false });
    await assertSucceeds(approve.commit());
    const undo = writeBatch(db);
    undo.update(doc(db, 'completions/c1'), { status: 'pending', reviewedBy: null, reviewedAt: null });
    undo.update(doc(db, 'quests/q_dishes'), { active: true });
    await assertSucceeds(undo.commit());
  });
  it('approves several completions in one batch', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'completions/c2'), completion({ questTitle: 'Again' })));
    const db = as('mom');
    const batch = writeBatch(db);
    batch.update(doc(db, 'completions/c1'), { status: 'approved', reviewedBy: 'u_mom', reviewedAt: 3 });
    batch.update(doc(db, 'completions/c2'), { status: 'approved', reviewedBy: 'u_mom', reviewedAt: 3 });
    await assertSucceeds(batch.commit());
  });
  it('undoes redemptions', async () => {
    await assertSucceeds(deleteDoc(doc(as('mom'), 'redemptions/r1')));
  });
  it('adds and removes parents and kids, but never admins', async () => {
    await assertSucceeds(setDoc(doc(as('mom'), 'roles/grandma@example.com'), { name: 'Grandma', role: 'parent' }));
    await assertFails(setDoc(doc(as('mom'), 'roles/evil@example.com'), { name: 'Evil', role: 'admin' }));
    await assertFails(updateDoc(doc(as('mom'), 'roles/ron@example.com'), { name: 'Not Ron' }));
    await assertFails(deleteDoc(doc(as('mom'), 'roles/ron@example.com')));
    await assertSucceeds(deleteDoc(doc(as('mom'), 'roles/sib@example.com')));
  });
  it('cannot add adjustments', async () => {
    await assertFails(addDoc(collection(as('mom'), 'adjustments'), { kidUid: 'u_sam', amountCents: 100, reason: 'x', by: 'u_mom', createdAt: 1 }));
  });
});

describe('admin', () => {
  it('can do anything', async () => {
    await assertSucceeds(addDoc(collection(as('admin'), 'adjustments'), { kidUid: 'u_sam', amountCents: -50, reason: 'Fix', by: 'u_ron', createdAt: 1 }));
    await assertSucceeds(updateDoc(doc(as('admin'), 'completions/c1'), { rewardCents: 25, status: 'rejected' }));
    await assertSucceeds(setDoc(doc(as('admin'), 'roles/dad@example.com'), { name: 'Dad', role: 'admin' }));
    await assertSucceeds(updateDoc(doc(as('admin'), 'redemptions/r1'), { amountCents: 400 }));
    await assertSucceeds(deleteDoc(doc(as('admin'), 'quests/q_old')));
  });
});
