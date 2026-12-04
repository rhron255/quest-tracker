# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Quest Tracker is a family chore app. Parents post quests worth a dollar reward, the kid completes them, a parent approves, and the kid redeems his balance. It is a Vite + React + TypeScript SPA on GitHub Pages, with Firebase (Google sign-in + Firestore) for shared state. **It is live in production with real family data**, so changes must be backward compatible with documents that already exist.

## Commands

```sh
npm run dev                          # http://localhost:5173/quest-tracker/  (add ?demo for demo mode)
npm test                             # unit tests (Vitest, src/**/*.test.ts)
npx vitest run src/lib/stats.test.ts # one test file
npx vitest run -t "questStateFor"    # tests matching a name
npm run test:rules                   # firestore.rules tests against the Firestore emulator (needs Java)
npm run build                        # tsc -b && vite build -> dist/
npm run smoke                        # browser smoke test of dist/ in demo mode (build first); screenshots in .smoke/
npx -y firebase-tools@13.29.1 deploy --only firestore:rules --project questtracker-75712
```

- On Windows the emulator's Java process can outlive `test:rules` and keep port 8080. Before re-running, stop the `java.exe` whose command line contains `cloud-firestore-emulator`.
- Guardrails live in `.claude/settings.json` and `.claude/hooks/`:
  - Before a push, a hook runs `npm test`, `npm run build` and `npm run smoke`, plus `npm run test:rules` when `firestore.rules` changed. A failure blocks the push.
  - `npm run smoke` (`scripts/smoke.mjs`) opens every page as the kid, a parent and the admin in light and dark mode. It fails on page or console errors and also runs the approve / Undo / weekly-quest flow. When Playwright's Chromium isn't installed it skips with a note and doesn't block; install it once with `npx playwright install chromium`. Playwright is pinned to the version of the browser preinstalled in cloud sessions.
  - Force pushes are denied; Firebase deploys need approval; editing `src/styles/quest.css` asks first.
  - Hooks react to command *text*, so don't put push or deploy commands inside test commands. Feed hook tests from payload files.
- Pushing to `main` deploys to Pages through `.github/workflows/deploy.yml`, which runs `npm test`, `npm run test:rules` (with Java) and `npm run build`. When a change touches both `firestore.rules` and the app, deploy the rules first, and keep them valid for both the old and the new client.

## Architecture

**One backend interface, two implementations** (`src/backend/`).
- `Backend` in `types.ts` exposes auth plus generic writes: `create`, `update`, `set`, `remove`, `updateMany`.
- `firebase.ts` uses Firestore listeners and Google sign-in.
- `demo.ts` keeps a seeded sample family in localStorage (`qt-demo-v1`, `qt-demo-auth`). Sign-in is a persona picker, and tabs stay in sync through `storage` events.
- `backend/index.ts` picks demo mode when `src/firebase.ts` has an empty `apiKey` or the URL has `?demo`. Use `?demo` to test anything without touching production data.

**Data flow.**
- The backend pushes one `AppState` (auth, all collections, `loaded`, `online`, `remoteChange`) to `StoreProvider` in `src/data/store.tsx`.
- Screens call `useApp()` to get `me`, `data`, `kids`, `nameOf` and `actions`.
- Every domain write goes through `makeActions` there; pages don't call the backend directly, except the Admin data editor.
- Collections are small, so everything is loaded and filtered client-side. A kid only receives their own records: the Firestore queries filter by `kidUid`, and demo mode mirrors this with `visibleTo()`. Keep `visibleTo()` in step with the rules.

**Pure logic lives in `src/lib/`**, with unit tests.
- `balance.ts`: balance = approved completions + adjustments − redemptions. Nothing is stored.
- `questState.ts`: the kid's quest card states, and quest icons.
- `stats.ts`: per-quest and per-week stats.
- `money.ts`: money is always integer cents.
- `dates.ts`.

**Data model.**
- Timestamps are epoch milliseconds (numbers), not Firestore Timestamps.
- `roles/{email}` is keyed by lower-case email, and its role is `admin` / `parent` / `kid`. The app writes the user's `uid` onto it at first sign-in.
- `quests.icon` is optional; old quests without it render the flag icon.
- `quests.repeat` (`none` / `daily` / `weekly`) is optional; read it with `questRepeat()`, which falls back to `oncePerDay`. One-time quests close (`active: false`) in the same batch as their approval.
- `firestore.rules` is the security boundary; the Firebase web config is public by design.
- Every allow/deny in the rules has a case in `tests/rules.test.ts`.

**Live updates.**
- `components/LiveNotices.tsx` compares consecutive snapshots when `remoteChange` is true, meaning the write came from another device: in Firestore, snapshots without pending writes.
- On such a change it shows a toast and briefly highlights the changed card via `useFresh()`.

**Routing and layout.**
- `HashRouter`, because Pages has no SPA fallback. Vite `base` is `/quest-tracker/`.
- `App.tsx` routes by role: the kid gets Board and History; parents get Home, Approvals, Quests, Ledger and Family; admin also gets Admin.
- On wide screens `/admin` uses a desktop layout with a top bar; everything else is a phone-width column with bottom tabs.

**PWA.**
- `public/manifest.webmanifest`, `public/icons/` and `public/sw.js`.
- The service worker is network-first for same-origin GETs only, and is registered in production builds only (`src/main.tsx`).

## Design

- `docs/design/HANDOFF.md` is the source of truth for the look and component states.
- `docs/design/screens/*.html` and `docs/design/screenshots/` hold the Claude Design mockups that the pages are built to match.
- `src/styles/quest.css` holds the design tokens and component classes from that handoff. Treat it as design-owned, and put app-specific layout and overrides in `src/styles/app.css`.
- Light and dark mode come from the `dark` class on `<body>`, which follows `prefers-color-scheme`. Check both modes.
- Behaviour, data and security decisions are in `docs/superpowers/specs/`.
