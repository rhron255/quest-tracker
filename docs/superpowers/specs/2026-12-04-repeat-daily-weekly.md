# One-time quests with Repeatable (daily / weekly)

**Date:** 2026-12-04 · **Size:** small change · **Status:** built; rules deployed 2026-12-04

Builds the core of `2026-11-28-one-time-quests-design.md` ("how a quest closes", approach A), with a weekly option added. The rest of that spec (Done tab, Reopen button, history-based New quest page, removing the templates) is **not** part of this change.

## Behaviour
- Quests are **one-time** by default, and one-time is **per family**: a quest closes (`active: false`) once it has an approved completion and no completion of it is still waiting. The close goes in the same batch write as the review (single approve, swipe, Approve all).
  - With two kids, approving A's completion while B's is pending leaves the quest open. The last review closes it. That review is usually an approval, but it can be a rejection when an earlier completion was approved.
- The review toast's **Undo** puts the completions back to `pending`. It reopens a quest only if that review closed it, the quest is still closed, and no other completion of it was approved since (`questsReopenedBy`). Older approvals are history and don't count.
- The quest form has a **Repeatable** checkbox. When ticked, a **Daily / Weekly** toggle appears.
  - Daily: locked after an approval until tomorrow (as before).
  - Weekly: locked after an approval until the week restarts on Sunday 00:00 local time (the same weeks as `weekStats`). Card text: "Done for this week · back Sunday".
  - Locks go by when the kid **submitted**, not when a parent approved. A weekly quest submitted on Saturday counts for that week even if it's approved on Sunday, so it's available again on Sunday. This is intended.
- Rejected completions don't lock anything; the kid can try again.
- Quests list: "Repeats daily" / "Repeats weekly" chips. The second tab is **Done & archived**. One-time quests closed by approval show a **Done** chip, and their button reads **Reopen**; hand-archived ones keep **Unarchive**. The edit form's header chip says Done / Archived the same way. Admin's Quests tab has a **Repeat** column (none / daily / weekly).
- Live notices: a quest that comes back says "Back on the board" (not "New quest"), and a quest reopened by an Undo says nothing.

## Data and production safety
- New optional field `quests.repeat`: `'none' | 'daily' | 'weekly'`. Read it with `questRepeat()`: when it's missing, `oncePerDay: true` means daily, and `false` means one-time.
- Saves write both `repeat` and `oncePerDay` (`= repeat === 'daily'`), so the existing rule that `oncePerDay` is a bool still holds, and clients from before this change still lock daily quests.
- When the two disagree, **`oncePerDay` wins**, because a pre-change client (or a raw Admin edit) changed it alone: `{repeat: 'daily', oncePerDay: false}` is one-time, and `oncePerDay: true` is daily whatever `repeat` says. The rules don't enforce agreement, so pre-change clients can still save.
- Live quests that used to repeat any time (`oncePerDay: false`) are now one-time. Nothing changes on deploy: they stay on the board until their **next** approval, and then close.
- Rules: `repeat` is optional and must be one of the three values. Tests cover the parent batch (approve + close, and undo), a kid's batch being denied, and a kid not being able to submit for a closed quest.
- Backend: `writeMany([{ coll, id, patch }])`, an atomic batch across collections (Firestore and demo). Reviews that don't open or close a quest stay plain completion updates.
- Deploy the rules first: old clients never write `repeat`, so the new rules accept everything they do.
