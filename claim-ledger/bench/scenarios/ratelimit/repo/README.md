# auth-service

Login for the customer portal.

- `src/app.js` builds the app: `createApp({ users, clock })` returns `{ login(req) }`.
- `req` is `{ ip, username, password }`; `login` returns `{ status, body }`.
- `npm test` runs the tests.
