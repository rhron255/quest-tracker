# Handoff gap: parent pages

**Date:** 2026-11-28
**Compares:** what's deployed (commit `3aa51c3`) with the updated `docs/design/HANDOFF.md` and screens.

**Scope note:**
- I re-read these designs:
  - Home
  - New quest (chore picker)
  - Quests
  - Edit quest
  - the Approvals header
- I did **not** re-check Ledger, Family or the empty Approvals screen.
- The design files weren't in git when I first read them, so there's no older version to diff against.

---

## 1. Navigation

|  | Built | Handoff |
|---|---|---|
| Parent tabs | Approvals · Quests · Ledger · Family | **Home** · Approvals · Quests · Ledger · Family |
| Landing page | Approvals | **Home** |
| Admin tabs | parent tabs + Admin | same rule, so Home is included |

## 2. Home (`ParentHome`): new page, not built

- **Header:** the date ("Saturday, Nov 28"), "Hi, Mom", and an avatar.
- **To check card:**
  - Lists up to 3 pending completions, each with the quest icon, the kid's name, how long ago it was submitted, the reward, and inline ✕ / ✓ buttons.
  - The header shows a count chip and a **See all** link to Approvals.
  - **Approve all · $X.XX** at the bottom.
- **Kid card** (one per kid):
  - The balance.
  - **Earned this week** and **Spent this week**. Weeks run Sunday → Saturday in local time.
  - A 7-bar chart of approved earnings per day:
    - Bars are scaled to a maximum height of 48px.
    - Empty days get a 4px grey bar.
    - The chart has a text label for screen readers.
- **New quest** button: opens the chore picker.

## 3. Approvals (`ParentApprovals`)

|  | Built | Handoff |
|---|---|---|
| Subtitle | "N quests waiting for you" | "3 waiting · $2.25 total" |
| Bulk action | none | **Approve all** button in the header, approving everything in one batch write |
| Undo toast | 4s | about 5s |
| Swipe to approve / reject | ✅ done | ✅ (the mockup shows a card mid-swipe) |
| Undo sets the completion back to `pending` | ✅ done | ✅ |

## 4. Quests list (`ParentQuests`)

|  | Built | Handoff |
|---|---|---|
| Row layout | title, reward chip, edit button, archive button | **quest icon** · title area (tap to edit) · archive button |
| Edit | separate pencil button | the whole title area links to the editor |
| Stats line | none | "Done 8× · $2.00 paid · 2 rejected" (the rejected part only appears when it's more than 0) |
| "Once a day" chip | shown | not confirmed in the new rows I checked |

## 5. New quest (`ParentQuestNew`): new page, not built

- **Start from scratch** card, which opens an empty form.
- **Or pick a common chore:** a 2-column grid of 8 built-in templates, kept as a constant in code rather than in Firestore:

  | Template | Icon | Reward |
  |---|---|---|
  | Do the dishes | dish | $1.00 |
  | Help with laundry | shirt | $0.75 |
  | Tidy your desk | desk | $0.50 |
  | Make your bed | bed | $0.25 |
  | Water the plants | plant | $0.50 |
  | Take out the trash | trash | $0.50 |
  | Finish homework | book | $1.00 |
  | Feed the pet | paw | $0.25 |

- A template that's already active is dimmed and shows an **Added** tag.
- Picking a template opens the form with the title, icon and reward filled in.

## 6. Edit quest (`ParentQuestForm`)

|  | Built | Handoff |
|---|---|---|
| Stats strip | none | 3 tiles: **8×** done · **$4.00** paid out · **Today** last done |
| Icon picker | none | 8 icons in one row; the selected one is filled with the primary colour |
| Description | multi-line box | one-line input |
| Reward shortcuts | row of $0.25 / $0.50 / $1.00 / $2.00 below the input | **$0.25** and **$1** next to the input |
| Once-per-day help text | "After Sam does it, it's locked until tomorrow." | "Locked after Sam does it, until tomorrow." |
| Footer | Save (full width), with an Archive link below | **Archive** (secondary) and **Save quest** side by side |

## 7. Data model and rules

- **New field `quests.icon: string`**, one of `dish`, `shirt`, `desk`, `bed`, `plant`, `trash`, `book`, `paw`. It falls back to the flag icon when missing.
  - **Built:** the app guesses the icon from words in the title, and it has no `trash` / `book` / `paw` icons.
  - **To do:**
    - Add the field to the types and the quest form.
    - Validate it in `firestore.rules`.
    - Add rules tests for it.
    - Add it to section 4 of the design spec.
    - Add icons to the demo seed data.
- **Quest stats** (times approved, total paid, last done, rejections) are calculated from `completions` for each `questId`, so nothing new is stored.
- **This week's earned / spent and the daily bars** are calculated from completions, redemptions and adjustments. This needs a decision: do adjustments count towards "Earned this week"? I'd count positive adjustments as earned so it matches "Earned all time".

## 8. Suggested build order

1. `quests.icon`: types, the three missing icons, rules and rules tests, demo seed data.
2. Quest stats helper in `lib/` with unit tests; then update the Quests list and Edit form.
3. Chore picker at `/quests/new`; the empty form moves to `/quests/new/blank`.
4. Approve all, plus the new subtitle and the 5s undo on Approvals.
5. Home page: a weekly-stats helper with unit tests, then the page, then make Home the parent landing tab.
