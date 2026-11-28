# Quest Tracker

A family chore app. Parents create **quests** worth a small dollar reward, the kid completes them, and a parent approves each one. The kid can redeem his balance and then asks his parents in person to buy something. An admin page lets you fix data by hand.

- Hosting: **GitHub Pages** (static)
- Shared state and sign-in: **Firebase** (Firestore + Google Auth)
- Stack: **Vite + React + TypeScript**, deployed by GitHub Actions

**Live demo:** https://rhron255.github.io/quest-tracker/

## Demo mode vs. real mode
- **Demo mode** is on while `src/firebase.ts` has an empty `apiKey`, or when you add `?demo` to the URL (`…/quest-tracker/?demo#/`).
  - You choose who you are (Ron, Mom, Dad, Sam or a stranger) instead of signing in with Google.
  - Data is a sample family stored in **this browser only** (localStorage).
  - Admin → "Reset demo data" starts over.
- **Real mode** starts as soon as the Firebase config is filled in. It uses Google sign-in and Firestore, so everyone sees the same data live.

## Docs
- [Design spec](docs/superpowers/specs/2026-11-28-quest-tracker-design.md): goals, data model, security rules and screens
- [Design handoff](docs/design/HANDOFF.md): screens, screenshots, tokens (`src/styles/quest.css`) and component states
- [UI design brief](docs/ui-design-brief.md): what was sent to Claude Design

## Going live with Firebase
1. **Firebase project**
   1. Create a project at the Firebase console.
   2. Under Authentication → Sign-in method, enable **Google**.
   3. Create a **Firestore** database in production mode.
   4. Register a Web app and paste its config into `src/firebase.ts`.
2. **Authorized domain:** under Authentication → Settings → Authorized domains, add `rhron255.github.io`.
3. **Seed yourself as admin:** in Firestore, create the document `roles/<your-google-email>` (lower-case) with `{ role: "admin", name: "<your name>" }`. Then add the parents and the kid from the app's Family page.
   - A kid shows up in the Ledger and Admin pickers after they sign in once, because that's when their uid is recorded.
4. **Deploy the security rules:**
   ```sh
   npx firebase-tools login
   npx firebase-tools use --add          # pick your project
   npx firebase-tools deploy --only firestore:rules
   ```
5. Push to `main`. The GitHub Action tests, builds and deploys to Pages.

## Development
```sh
npm install
npm run dev          # http://localhost:5173/quest-tracker/
npm test             # unit tests (money, balance, quest card states)
npm run test:rules   # security-rules tests against the Firestore emulator (needs Java)
npm run build        # production build into dist/
```

## Code map
| Path | What |
|---|---|
| `src/backend/` | `firebase.ts` (Firestore + Google Auth) and `demo.ts` (localStorage), behind one `Backend` interface |
| `src/data/store.tsx` | App state context and the actions (submit, approve, redeem, …) |
| `src/lib/` | Pure logic: money formatting/parsing, balance and all-time totals, quest card state |
| `src/pages/` | One file per screen; `admin/AdminPage.tsx` is the data editor |
| `firestore.rules` | Who can read and write what; tested in `tests/rules.test.ts` |
