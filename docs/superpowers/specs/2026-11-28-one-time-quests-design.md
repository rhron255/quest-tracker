# One-time quests + quest history — design

**Date:** 2026-11-28 · **Size:** small change · **Status:** awaiting approval (revision 2)

## Why
Today a quest goes straight back on the board after it's approved, so a chore can be done (and paid) over and over. Ron wants quests to be **one-time**: done once, then off the board. Chores that really are daily get a **Repeat daily** switch. Re-posting a familiar chore should be quick, from the family's own history, sorted by how often each chore is used.

## Decisions (Ron)
- Every quest is **one-time**. The only exception is the **Repeat daily (once a day)** switch: those quests come back every day, as once-per-day quests do today.
- "Repeat any time" goes away.
- The Quests list has two tabs: **Active** and **Done**. There is no Archived tab and no archive button for now.
- A finished quest goes back on the board with a clear **Reopen** button: a text label plus a circular-arrow icon. The current icons don't read as "reopen".
- **No per-quest stats** on quest rows or the edit form ("Done 8× · $4.00 paid" and the 3-tile strip go away). They're redundant.
- **The built-in chore templates go away.** The New quest page uses the family's own history, sorted by how often each chore was done, and falls back to the most recent chores while there's no usage yet.

## Approaches considered
1. **How a quest closes.**
   - **A, chosen:** approving a one-time quest also sets the quest to `active: false`, in the same atomic write.
   - B, rejected: work out "done" from completions. Every live quest already approved once would vanish from Sam's board on deploy.
2. **What "reopen" does.**
   - **A, chosen:** reopen the same quest document (`active: true`). Its history and count keep adding up.
   - B, rejected: a new copy each time. The Done tab would fill with duplicates and the counts would split across copies.
3. **Tabs.**
   - **Active / Done, chosen.** Archived merges into Done.

## Behaviour
- **Kid board:** no visible change.
  - One-time quests disappear once approved.
  - Pending ones show "Waiting for approval".
  - Rejected ones show "try again", as today.
  - Repeat-daily quests lock until tomorrow, as today.
- **Approve** (Approvals card, Home row, swipe, Approve all):
  - For a quest without Repeat daily, the completion becomes `approved` **and** the quest becomes `active: false`, in one batch write.
  - Approve all does this for every pending completion, in one batch.
  - The approve toast keeps its **Undo**, which takes back a mis-tap: the completion goes back to `pending` and the quest back to `active: true`. That Undo is about the approval, not about reopening.
- **Quests list:**
  - **Active** is what's on the board.
    - Each row shows the quest's icon, title, reward chip, and a "Repeats daily" chip when that's set.
    - Tapping a row opens the editor.
    - There's no archive button and no stats.
  - **Done** holds everything with `active: false`, sorted most recent first.
    - Each row shows the quest's icon, title, reward chip, and a text button **↻ Reopen**.
    - Tapping the button puts the quest back on the board, with the toast "“X” is back on the board".
- **New quest page:**
  1. **Start from scratch** card. Unchanged.
  2. **From your history:** Done quests, each with **↻ Reopen**.
     - They're sorted by the number of approved completions, most first. Ties go to the more recently done quest, and quests never approved come last, by when they were created.
     - The list shows up to 6, with a "Show all" link that goes to the Done tab.
     - No counts are shown; they're only used for sorting.
     - The section is hidden when there are no Done quests.
  3. The template grid and its help text are **removed**.
- **Edit form:**
  - The stats strip and the Archive button are removed, so the footer is just **Save quest**.
  - The header chip shows **Active** or **Done**.
  - The switch is labelled **Repeat daily** (once a day), with the help text "Comes back every day. When off, it's done once a parent approves it."
- **Removed:**
  - Templates: `QUEST_TEMPLATES`, the `?template=` handling, the "Added" tag and the "Add this chore again" buttons.
  - The copy buttons on the Quests list and the Admin Quests tab.
  - The "Or add one of your quests again" section.
  - Per-quest stats in the UI. `questStats` remains for sorting.
  - The `?copy=` route.
- **Kept:** the icon picker. New quests get the flag icon until one is picked.

## Production safety
- **No new fields.** A Done quest is simply `active: false`. Live quests that are already archived appear under Done.
- Live repeatable quests stay on the board until their **next** approval, and then close. Nothing changes the moment this is deployed.
- **Rules:** parents can already update `quests.active`, and kids already can't submit completions for inactive quests.
  - Add rules tests for a batch that approves a completion and closes its quest: as a parent (allowed) and as a kid (denied).
  - Add a test that a kid can't submit a completion for a Done quest.
- **Backend:** add a multi-collection batch, `writeMany([{coll, id, patch}])`, for Firestore and for the demo.

## Left to the builder
- The exact circular-arrow icon path. Use a standard "rotate-ccw".
- The demo seed: give it a few Done quests with approvals, so the history section has something to show.
