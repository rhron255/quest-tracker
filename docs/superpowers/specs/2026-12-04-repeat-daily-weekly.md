# One-time quests with Repeatable (daily / weekly)

**Date:** 2026-12-04 · **Size:** small change · **Status:** built

Builds the core of `2026-11-28-one-time-quests-design.md` ("how a quest closes", approach A), with a weekly option added. The rest of that spec (Done tab, Reopen button, history-based New quest page, removing the templates) is **not** part of this change.

## Behaviour
- Quests are **one-time** by default. Approving one also sets the quest to `active: false`, in the same batch write (single approve, swipe, and Approve all). The approve toast's **Undo** puts the completion back to `pending` and the quest back to `active: true`.
- The quest form has a **Repeatable** checkbox. When ticked, a **Daily / Weekly** toggle appears.
  - Daily: locked after an approval until tomorrow (as before).
  - Weekly: locked after an approval until the week restarts on Sunday 00:00 local time (the same weeks as `weekStats`). Card text: "Done for this week · back Sunday".
- Rejected completions don't close or lock anything; the kid can try again.
- Quests list chips: "Repeats daily" / "Repeats weekly". Admin's Quests tab has a **Repeat** column (none / daily / weekly).

## Data and production safety
- New optional field `quests.repeat`: `'none' | 'daily' | 'weekly'`. Read it with `questRepeat()`: when it's missing, `oncePerDay: true` means daily, and `false` means one-time.
- Saves write both `repeat` and `oncePerDay` (`= repeat === 'daily'`), so the existing rule that `oncePerDay` is a bool still holds, and clients from before this change still lock daily quests.
- Live quests that used to repeat any time (`oncePerDay: false`) are now one-time. Nothing changes on deploy: they stay on the board until their **next** approval, and then close.
- Rules: `repeat` is optional and must be one of the three values. Tests cover the parent batch (approve + close, and undo), a kid's batch being denied, and a kid not being able to submit for a closed quest.
- Backend: `writeMany([{ coll, id, patch }])`, an atomic batch across collections (Firestore and demo).
- Deploy the rules first: old clients never write `repeat`, so the new rules accept everything they do.
