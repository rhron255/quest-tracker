# Quest Tracker — Design

**Date:** 2026-11-28
**Status:** Design approved. UI is being designed in Claude Design before any code is written.

## 1. Intent

A small chore app for one family. Parents create **quests** (chores such as doing the dishes, helping with laundry or tidying the desk). Each quest is worth a small reward in dollars. The younger brother completes quests, and a parent approves each completion before the money counts. He can **redeem** part of his balance. The actual "please buy me X" conversation happens in person; the app only records the deduction.

The app is hosted on **GitHub Pages**, which is static, and uses **Firebase** for shared state and sign-in, so everyone sees the same live data from their own device.

### Goals
- Parents can create, edit and archive quests with a dollar reward.
- The kid can see the quest board, mark quests done and see his balance and history.
- Parents approve or reject completed quests. Only approved quests add money.
- The kid can redeem an amount up to his balance.
- An admin (the older sibling who builds the app) can inspect and manually fix any data.
- Live updates across phones, with no refresh needed.

### Non-goals
- No reward catalog or in-app purchase requests. Redemption is just a deduction.
- No real payments or bank integration.
- No schedules, due dates or streaks (possible later).
- No multi-family / multi-household support.
- No native app. It's a mobile-friendly website.

### Anti-goals (failure even if it "works")
- Strangers who find the public URL can read or change data.
- The kid can approve his own quests or give himself money.
- The kid view is boring or confusing for a younger child.
- Parents find approving things slow or fiddly on a phone.

## 2. Decisions

| Topic | Decision | Made by |
|---|---|---|
| Approval | Kid marks done → `pending` → parent approves/rejects | User |
| Sign-in | Google sign-in for everyone; role from an email allowlist | User |
| Redeem | Kid enters amount (≤ balance) + optional note; deducted immediately, logged | User |
| Quest repetition | Reusable quests stay on the board; optional "once per day" flag | User |
| Stack | Vite + React, deployed by GitHub Actions to Pages | User |
| Admin page | Admin role with a page to inspect/fix everything | User |
| UI | Designed in Claude Design first, see `docs/ui-design-brief.md` | User |

### Approaches considered (backend)
- **Firebase (Firestore + Auth) from the browser.** **Chosen.** It works on static hosting, the free tier is plenty, real-time listeners keep phones in sync, and Google sign-in is built in.
- **Supabase.** Roughly equivalent. Firebase was the user's suggestion and its Google auth setup is simpler.
- **State in the GitHub repo or a gist via the API.** Rejected: it needs a write token in a public client, has no real-time updates, and is insecure.

### Builder's calls (made by Claude, open to correction)
- TypeScript.
- React Router with **HashRouter**, because GitHub Pages has no SPA fallback for deep links.
- Vite `base: '/quest-tracker/'` (match the repo name).
- Money stored as **integer cents**, displayed as `$1.50`.
- Balance is **computed client-side**, not stored: `approved completions + adjustments − redemptions`. Rules restrict who can write what; overspending is prevented in the UI. That is an acceptable trust level for a family app.
- The Firebase web config is committed in source. It is public by design; security comes from the rules.
- The data model carries `kidUid` on records so more kids could be supported later. The UI targets one kid.
- Kids cannot edit or delete anything after submitting it.
- Parents can reject completions and undo (delete) redemptions.
- Mobile-first, playful "quest board" look for the kid view.

## 3. Roles

| Role | Can |
|---|---|
| `kid` | See active quests, submit completions, redeem, and see their own history |
| `parent` | Everything a kid sees, plus create/edit/archive quests, approve/reject completions, undo redemptions, and manage family emails/roles (parent/kid) |
| `admin` | Everything a parent can, plus the Admin page: edit/delete any document, add balance adjustments, and grant the admin role |

Roles come from `roles/{email}`. A signed-in Google account whose email has no role document sees a "Not on the list" screen.

## 4. Data model (Firestore)

```
roles/{email}
  role: 'admin' | 'parent' | 'kid'
  name: string
  uid?: string            // filled in by the app on that person's first sign-in

quests/{id}
  title: string
  description?: string
  icon?: 'dish' | 'shirt' | 'desk' | 'bed' | 'plant' | 'trash' | 'book' | 'paw'   // missing → flag icon
  rewardCents: number     // integer > 0
  oncePerDay: boolean
  active: boolean         // false = archived
  createdBy: uid
  createdAt: timestamp

completions/{id}
  questId: string
  questTitle: string      // snapshot at submit time
  rewardCents: number     // snapshot at submit time
  kidUid: string
  kidName: string
  status: 'pending' | 'approved' | 'rejected'
  submittedAt: timestamp
  reviewedBy?: uid
  reviewedAt?: timestamp

redemptions/{id}
  kidUid: string
  amountCents: number     // integer > 0
  note?: string
  createdAt: timestamp

adjustments/{id}          // admin-only manual corrections
  kidUid: string
  amountCents: number     // may be negative
  reason: string
  by: uid
  createdAt: timestamp
```

**Balance** for a kid = Σ `completions.rewardCents` where `status == 'approved'` + Σ `adjustments.amountCents` − Σ `redemptions.amountCents`.

**Once per day:** a quest with `oncePerDay` is locked for the kid if he has a completion for it today (local date) that is `pending` or `approved`. A rejected completion unlocks it again. This is enforced in the UI only.

## 5. Security rules (`firestore.rules`)

- `role()` = `get(/databases/$(database)/documents/roles/$(request.auth.token.email)).data.role`. Require `request.auth != null` and `email_verified`.
- `isParent()` = role is `parent` or `admin`. `isAdmin()` = role is `admin`.
- **Admin:** full read/write on every collection.
- `roles`: read your own doc, or any doc if parent. Create/update/delete by parent, but only an admin can create or modify a doc whose role is `admin`. Any user may update **only the `uid` field** of their own doc, so the app can record the uid on first sign-in.
- `quests`: read by any family member; write by parent.
- `completions`:
  - read: parent, or a kid reading his own (`kidUid == auth.uid`).
  - create: a kid with `kidUid == auth.uid`, `status == 'pending'`, and `rewardCents` equal to the quest's current `rewardCents`, where the quest is active.
  - update: parent; only `status`, `reviewedBy` and `reviewedAt` may change.
  - delete: parent.
- `redemptions`: read by parent or the kid who owns it; create by a kid for himself with `amountCents > 0`; delete by parent; no updates.
- `adjustments`: read by parent or the kid it applies to; create/delete by admin only.
- Everything else is denied.

## 6. Screens

**Shared**
- **Sign in:** app name and a "Sign in with Google" button.
- **Not on the list:** shows the signed-in email, says "ask a parent to add you", and has a sign-out button.

**Kid**
- **Quest Board (home):** balance in the header. Quest cards show title, reward and a "Done!" button. A card can show these states: available, waiting for approval, locked for today, or just rejected. There's an empty state for when there are no quests.
- **Redeem dialog:** amount input (max = balance), optional note, and confirm. Shows an error for insufficient balance.
- **My History:** completions (with status) and redemptions, newest first.

**Parent**
- **Approvals:** queue of pending completions with Approve and Reject buttons, plus a count badge in the nav. Empty state: "All caught up".
- **Quests:** list of quests with create, edit and archive/unarchive. Fields: title, description, reward, once per day.
- **Ledger:** all activity across kids, with an undo button on redemptions.
- **Family:** list of emails with name and role, plus add and remove.

**Admin** (`/admin`, admin only; admins also see all parent screens)
- One table tab per collection (Quests, Completions, Redemptions, Adjustments, Roles), newest first, filterable by kid and status.
- Each row supports inline editing of fields and deletion, with a confirm dialog.
- An "Add adjustment" form: kid, ±amount and reason.
- A per-kid balance breakdown (approved + adjustments − redemptions = balance) to spot mismatches.
- A raw JSON view/edit for any single document, as a last-resort escape hatch.

**Navigation:** bottom tabs on mobile. The tabs change by role:
- Kid: Board, History.
- Parent: Approvals, Quests, Ledger, Family.
- Admin: the parent tabs plus Admin.

## 7. Hosting & deployment

- GitHub repo `quest-tracker`. A GitHub Action on push to `main` runs `npm ci && npm run build` and publishes `dist/` with `actions/deploy-pages`.
- The Firebase project uses the free Spark plan. Google is enabled as the sign-in provider. Firestore runs in production mode.
- `<username>.github.io` is added to Firebase Auth → Authorized domains (`localhost` is already allowed for dev).
- Rules are deployed with `npx firebase-tools deploy --only firestore:rules`.

## 8. Testing & verification

- **Unit tests (Vitest):** money formatting/parsing, balance calculation and once-per-day locking.
- **Rules tests** (`@firebase/rules-unit-testing` against the Firestore emulator, which needs Java). Every allow/deny in section 5 gets a test, especially:
  - a kid can't approve;
  - a kid can't write for another kid;
  - a kid can't fake a reward;
  - a parent can't create admin roles or adjustments;
  - strangers get nothing.
- **End-to-end (manual or Playwright):**
  1. Admin seeds a parent and a kid.
  2. The parent creates a quest.
  3. The kid completes it, and it shows as pending.
  4. The parent approves it, and the balance goes up.
  5. The kid redeems, and the balance goes down.
  6. Check the once-per-day lock.
  7. The admin adds an adjustment and edits a completion, and the breakdown updates.
  8. The kid and the parent are both blocked from `/admin`.
- `npm run build` passes, and the live Pages URL loads and signs in.

## 9. Future build plan (after UI designs are ready)

1. `git init`. Scaffold Vite React-TS. Add `firebase`, `react-router-dom`, `vitest` and `@firebase/rules-unit-testing`.
2. Apply the design tokens from Claude Design (colors, type, spacing).
3. Write `money.ts`, `balance.ts` and `oncePerDay.ts`, test-first.
4. Write `firestore.rules` and the rules tests.
5. Firebase init, `AuthProvider` (user + role + uid backfill), and the Sign in / Not on the list screens.
6. Data hooks (`onSnapshot`) and mutations for each collection.
7. Kid screens, then parent screens, then the Admin page.
8. GitHub Actions Pages workflow; finish the README.

Proposed source layout:
```
.github/workflows/deploy.yml
firebase.json  .firebaserc  firestore.rules
src/firebase.ts
src/auth/AuthProvider.tsx
src/lib/{money,balance,oncePerDay}.ts (+ .test.ts)
src/data/{quests,completions,redemptions,adjustments,roles}.ts
src/components/{QuestCard,RedeemDialog,BalanceBadge,Nav,ConfirmDialog,Toast}.tsx
src/pages/{SignIn,NotAllowed,KidBoard,KidHistory,ParentApprovals,ParentQuests,ParentLedger,ParentFamily}.tsx
src/pages/admin/{AdminPage,CollectionTable,DocJsonEditor,AdjustmentForm}.tsx
tests/rules.test.ts
```

## 10. Left to the builder
- Exact component library (if any) vs. hand-written CSS. Follow the Claude Design output.
- Toast/animation details for the "Done!" celebration.
- How the Admin raw-JSON editor validates input.
- Date handling for "today" (use device-local date).
