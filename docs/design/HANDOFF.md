# Quest Tracker — Design Handoff

The UI was designed in Claude Design. This folder is the source of truth for how the app looks. The [design spec](../superpowers/specs/2026-11-28-quest-tracker-design.md) is the source of truth for behaviour, data and security.

## What's here

| Path | What it is |
|---|---|
| `src/styles/quest.css` | Design tokens (CSS variables) and component classes. Import it once in `main.tsx`. |
| `docs/design/screenshots/*.png` | Every screen at 2x. `*-dark.png` is the dark-mode version. |
| `docs/design/screens/*.html` | Markup for every screen. Open one in a browser to see it live. |
| `docs/design/preview.js` | A small renderer that makes the screen files open in a browser. It's a design reference only; don't ship it. |

### Reading the screen files
Each screen is plain HTML using the class names from `quest.css`. A few template constructs map directly to JSX:

- `{{ x }}` → `{x}`
- `<sc-for list="{{ items }}" as="it">` → `items.map(it => …)`
- `<sc-if value="{{ cond }}">` → `{cond && …}`
- The `<script type="text/x-dc">` block at the bottom holds the sample data, plus the `Main` board's tap → celebrate → pending logic.

Recreate the markup as React components. Don't port the template syntax.

## Tokens

All tokens are CSS variables on `.qt`. Add the class `dark` next to it (`<div class="qt dark">`) for dark mode. Follow the system setting by default (`prefers-color-scheme`).

- **Colour:** `--bg`, `--surface`, `--surface-2`, `--border`, `--text`, `--text-2`, `--text-3`, `--primary(-soft)`, `--gold(-soft, -text, -edge)`, `--success(-soft)`, `--pending(-soft)`, `--danger(-soft)`, `--locked(-soft)`, and `--on-*` for text on solid fills.
- **Type:** Fredoka 600 for display and headings, Nunito for body, JetBrains Mono for ids in Admin. The utility classes are `.t-display` 40, `.t-h1` 28, `.t-h2` 22, `.t-h3` 17, `.t-body` 16, `.t-small` 14, `.t-cap` 12 and `.t-mono` 13. Install the fonts with `@fontsource/fredoka`, `@fontsource/nunito` and `@fontsource/jetbrains-mono`.
- **Spacing:** `--s-1`…`--s-12` (4, 8, 12, 16, 20, 24, 32, 40, 48).
- **Radii:** `--r-xs` 6, `--r-sm` 8, `--r-md` 12, `--r-lg` 16, `--r-xl` 24, `--r-pill`.
- **Shadows:** `--shadow-sm`, `--shadow-md`, `--shadow-lg`.
- **Money:** always shown as `$X.XX` with tabular numbers (`.num`).

## Screen → component map

| Screen file(s) | Planned page/component |
|---|---|
| `SignIn` | `pages/SignIn.tsx` |
| `NotOnList` | `pages/NotAllowed.tsx` |
| `Main` (kid board), `KidBoardEmpty` | `pages/KidBoard.tsx` |
| `KidRedeem`, `KidRedeemSuccess`, `KidRedeemError` | `components/RedeemDialog.tsx` (bottom sheet) |
| `KidHistory`, `KidHistoryEmpty` | `pages/KidHistory.tsx` |
| `ParentHome` | `pages/ParentHome.tsx` (parent landing tab) |
| `ParentApprovals`, `ParentApprovalsEmpty` | `pages/ParentApprovals.tsx` |
| `ParentQuests`, `ParentQuestNew`, `ParentQuestForm` | `pages/ParentQuests.tsx`, plus the chore picker and the create/edit form |
| `ParentLedger` | `pages/ParentLedger.tsx` |
| `ParentFamily` | `pages/ParentFamily.tsx` |
| `AdminDesktop`, `AdminMobile` | `pages/admin/*` |
| `Components` | `QuestCard`, `BalanceBadge`, `Nav`, `ConfirmDialog`, `Toast`, empty state, skeleton, offline banner |
| `Tokens` | reference for `quest.css` |

## Component states

- **QuestCard** (`.quest` + modifier):
  - available: no modifier; shows the description and a **Done!** button.
  - `pending`: amber; shows a "Waiting for approval" chip and no button.
  - `locked`: dashed and neutral; shows a "Done for today · back tomorrow" chip and no button. This applies to once-per-day quests with a pending or approved completion today.
  - `rejected`: danger border; shows a "Not quite — try again!" chip and **Done!** again. Show this state while the latest completion today is rejected.
- **Bottom tabs:**
  - Kid: Board, History.
  - Parent: **Home**, Approvals (with a count badge, hidden at 0), Quests, Ledger, Family.
  - Admin: the parent tabs plus Admin.
  - On desktop, Admin uses a top bar instead of the tabs (see `AdminDesktop`).
- **Buttons:** 44px minimum height everywhere. The kid's main actions are at least 52px (**Done!** and Redeem).

## Behaviour the mockups only hint at

- **Done! celebration:** a scrim with a big coin pops in, and 5 coins fly outward (`.celebrate`, keyframes in `quest.css`). It reads "Quest complete! +$X.XX when a parent approves". After about 1.7s it closes, the card becomes `pending`, and a toast says "Sent to Mom & Dad for approval". Respect `prefers-reduced-motion`: skip the flying coins and keep the message.
- **Toasts:** they sit above the tab bar and dismiss themselves after 2.4s. Success uses `.ok`; errors use `.bad` and `role="alert"`.
- **Redeem:**
  - The $1 / $5 / All buttons fill the amount.
  - The button label repeats the amount ("Redeem $5.00").
  - If the amount is 0 or more than the balance, show the inline error state and don't submit.
  - On success, the sheet turns into the success view.
- **Approvals:**
  - **Approve all** in the header approves every pending item in one batch write.
  - Swiping right approves and swiping left rejects. The `ParentApprovals` mockup shows the first card mid-swipe, with the green Approve area revealed underneath. The buttons are still the main way to do it.
  - After any approve or reject, show a toast with **Undo** for about 5s instead of a confirm dialog. Undo sets the completion back to `pending`.
- **Ledger undo:** **Undo** on a redemption opens the confirm dialog shown in `Components`.
- **Admin:**
  - Clicking the edit icon turns that row into inputs with Save and Cancel (row class `editing`).
  - The `{ }` icon opens the Raw JSON panel.
  - Delete always asks first with the confirm dialog.
  - The balance breakdown shows **Matches** in green, or a danger chip if it differs from the computed balance.
- **Offline:** show the amber banner under the header while Firestore is offline.
- **Loading:** show skeleton cards with the same footprint as real cards.

## Parent Home

- The **To check** card lists up to 3 pending completions. Each has inline ✓ / ✕ buttons, and the card has an **Approve all · $X.XX** button. **See all** opens Approvals.
- The kid card shows the current balance, **Earned this week** and **Spent this week**, and a 7-bar chart of approved earnings per day. Weeks run Sunday → Saturday in the device's local time, and empty days show a short grey bar.
- **New quest** opens the chore picker.

## Quest editor additions (data model change)

- **New field: `quests.icon: string`**, one of `dish`, `shirt`, `desk`, `bed`, `plant`, `trash`, `book`, `paw`. Default it to `quests` (the flag icon) when missing. Add it to `firestore.rules` validation and to section 4 of the spec. The icon SVG paths are in `screens/ParentQuestForm.html`.
- **Chore picker** (`ParentQuestNew`): "Start from scratch", or one of 8 built-in templates (a constant in code, not Firestore). Each template carries a title, icon and suggested reward. Templates already active show as dimmed with an "Added" tag.
- **Quest stats** (on the edit form and in the list): times approved, total paid, and last done. They're computed from `completions` for that `questId`, with nothing extra stored. The list also shows the rejection count when there is one.

## All-time totals (kid History)

The two tiles at the top of My History:

- **Earned all time** = Σ approved `completions.rewardCents` + Σ `adjustments.amountCents`, plus a count of approved quests.
- **Spent all time** = Σ `redemptions.amountCents`, plus a count of redemptions.
- Earned − Spent always equals the current balance. Put this in `lib/balance.ts` next to the balance function and unit-test it.

## Accessibility

- Use real `<button>`, `<a>`, `<input>` and `<label>` elements.
- Give icon-only buttons an `aria-label`. Mark decorative SVGs `aria-hidden`.
- Text colours pass 4.5:1 in both themes.
- Status is never shown by colour alone: every state also has a text chip.

## Differences from the brief

- "All caught up 🎉" uses a check icon instead of the emoji.
- The Google button is a placeholder. Use Google's official sign-in button assets in the build.
