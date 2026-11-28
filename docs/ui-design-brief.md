# Quest Tracker — UI Design Brief (for Claude Design)

Paste this into Claude Design. It contains everything needed to design the screens.

## What the app is
A family chore app. Parents create **quests** (chores like "Do the dishes", "Help with laundry" or "Tidy your desk"), and each one is worth a small reward such as **$1.00** or **$0.50**. A younger child completes quests and a parent approves them, which builds up the child's balance. The child can **redeem** money from the balance, and then asks the parents in person to buy something.

## Who uses it
- **Kid** (younger child). Wants it fun, obvious and rewarding: big tap targets, few words, a coin/quest/adventure feel, and a little celebration on "Done!".
- **Parent** (two people). Uses it on a phone, so approving and creating quests should take seconds. Clear, friendly and calm.
- **Admin** (the older sibling who built it). A data-fix tool, so it should be dense and utilitarian: tables, inline edit and delete.

## Constraints
- Mobile-first (design at ~375px wide). Must also look fine on desktop.
- Light and dark mode.
- Money is always shown as `$X.XX`.
- Bottom tab navigation on mobile. The tabs change by role:
  - Kid: **Board**, **History**.
  - Parent: **Approvals** (with a pending-count badge), **Quests**, **Ledger**, **Family**.
  - Admin: the parent tabs plus **Admin**.
- Sign-in is Google only.

## Shared components
- **Balance badge.** A big, proud dollar amount with a coin motif.
- **Quest card.** Title, short description, reward and an action button. It has these states:
  - available
  - waiting for approval
  - locked for today (once-per-day quests)
  - just rejected (try again)
- **Confirm dialog** for destructive actions.
- **Toast** for success and error messages.
- **Empty state** pattern: an illustration or icon with one line of text.
- **Loading** skeletons.
- **Offline/error** banner.

## Screens

### 1. Sign in
App name/logo, a one-line tagline, and a "Sign in with Google" button.

### 2. Not on the list
"You're signed in as *email*, but you're not on the family list yet. Ask a parent to add you." Includes a Sign out button.

### 3. Kid · Quest Board (home)
- Header: greeting ("Hi, Sam!"), the balance badge and a **Redeem** button.
- A list or grid of quest cards. Tapping **Done!** plays a celebration, then the card shows "Waiting for approval".
- States to show:
  - normal board with a mix of card states;
  - an empty board ("No quests right now — check back later!").

### 4. Kid · Redeem dialog / sheet
- Shows the current balance.
- Amount input, with quick buttons ($1, $5, All) and an optional note ("What's it for?").
- **Redeem** button.
- States:
  - success ("Redeemed $5.00! Go tell Mom or Dad.");
  - error when the amount is more than the balance.

### 5. Kid · My History
A timeline, newest first:
- completed quests, each marked pending, approved (+$) or rejected;
- redemptions (−$) with their notes.

There's also an empty state.

### 6. Parent · Approvals
- A list of pending completions. Each shows the kid's name, the quest, the reward, when it was submitted, and **Approve** / **Reject** buttons. Swipe actions are a nice-to-have.
- Empty state: "All caught up 🎉".

### 7. Parent · Quests
- A list of quests showing title, reward, a once-per-day tag and an archived toggle, plus a **+ New quest** button.
- Create/edit form fields:
  - title;
  - description (optional);
  - reward ($);
  - "Once per day" switch.
- Archive/unarchive.

### 8. Parent · Ledger
- All activity across kids: approvals, rejections, redemptions and adjustments.
- Running balance per kid at the top.
- An **Undo** button on redemptions.

### 9. Parent · Family
- A list of people showing name, email and a role chip (parent/kid).
- Add a person (email, name, role) and remove a person.

### 10. Admin
- Tabs: **Quests**, **Completions**, **Redemptions**, **Adjustments**, **Roles**.
- Each tab is a table, newest first, with filters (kid, status). Rows have inline editing and delete with a confirm.
- A **balance breakdown** card per kid: approved + adjustments − redemptions = balance.
- An **Add adjustment** form: kid, ±amount and reason.
- A **Raw JSON** view/editor for a single document, opened from a row.

## What I need back
1. Mockups for all 10 screens, including the states listed, at mobile size. Desktop is needed for Admin and nice-to-have for the rest.
2. A small **design token set** the React build can reuse:
   - colors for light and dark mode, including success, pending and danger;
   - type scale;
   - spacing;
   - radii;
   - shadows.
3. Specs for the components above.
