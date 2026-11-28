# Quest Tracker

A family chore app. Parents create **quests** worth a small dollar reward, the kid completes them, and a parent approves each one. The kid can redeem his balance and then asks his parents in person to buy something. An admin page lets you fix data by hand.

- Hosting: **GitHub Pages** (static)
- Shared state and sign-in: **Firebase** (Firestore + Google Auth)
- Stack: **Vite + React + TypeScript**, deployed by GitHub Actions

> **Status:** design phase. No code yet. The UI is being designed in Claude Design first.

## Docs
- [Design spec](docs/superpowers/specs/2026-11-28-quest-tracker-design.md): goals, data model, security rules, screens and build plan
- [UI design brief](docs/ui-design-brief.md): paste this into Claude Design

## Setup (when building)
1. **Firebase project**
   1. Create a project at the Firebase console.
   2. Under Authentication → Sign-in method, enable **Google**.
   3. Create a **Firestore** database in production mode.
   4. Register a Web app and copy its config into `src/firebase.ts`.
2. **Authorized domain:** under Authentication → Settings → Authorized domains, add `<your-github-username>.github.io`.
3. **Seed yourself as admin:** in Firestore, create the document `roles/<your-google-email>` with `{ role: "admin", name: "<your name>" }`. Then add the parents and the kid from the app's Family page.
4. **Deploy the security rules:**
   ```sh
   npx firebase-tools login
   npx firebase-tools deploy --only firestore:rules
   ```
5. **GitHub Pages**
   1. Create a repo named `quest-tracker` and push.
   2. Under Settings → Pages → Source, choose **GitHub Actions**.
   3. Each push to `main` deploys to `https://<username>.github.io/quest-tracker/`.

## Development (when building)
```sh
npm install
npm run dev     # local dev server
npm test        # unit tests
npm run build   # production build
```
