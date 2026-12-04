// PreToolUse hook (Bash): before any `git push`, run the checks CI runs, the browser
// smoke test (scripts/smoke.mjs) on the fresh build, and the Firestore rules tests when
// firestore.rules differs from origin/main. A push to main deploys to production, so a
// failing check blocks the push. A smoke test that can't run (no Playwright/Chromium)
// doesn't block; the push goes on with a note saying it was skipped.
import { execSync } from 'node:child_process';

const input = JSON.parse(await new Promise((resolve) => {
  let s = '';
  process.stdin.on('data', (d) => (s += d));
  process.stdin.on('end', () => resolve(s || '{}'));
}));
const command = input?.tool_input?.command ?? '';
if (!/\bgit\s+push\b/.test(command)) process.exit(0);

const root = input.cwd || process.cwd();
const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'pipe', encoding: 'utf8', timeout: 280_000 });
const tail = (s, n = 25) => String(s ?? '').trim().split('\n').slice(-n).join('\n');

function deny(reason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  }));
  process.exit(0);
}

function check(label, cmd) {
  try {
    run(cmd);
  } catch (e) {
    deny(`Push blocked: \`${cmd}\` failed (${label}). Fix it before pushing — a push to main deploys to production.\n\n${tail((e.stdout ?? '') + (e.stderr ?? ''))}`);
  }
}

check('unit tests', 'npm test');
check('typecheck + build', 'npm run build');

const notes = [];
try {
  run('node scripts/smoke.mjs');
} catch (e) {
  const out = tail((e.stdout ?? '') + (e.stderr ?? ''));
  if (e.status === 2) notes.push(`The browser smoke test was skipped: ${out}`);
  else deny(`Push blocked: the browser smoke test (\`npm run smoke\`) failed. It runs the built app in demo mode; screenshots are in .smoke/.\n\n${out}`);
}

let rulesChanged = false;
try {
  run('git fetch --quiet origin main');
} catch { /* offline: compare with the last known origin/main */ }
try {
  run('git diff --quiet origin/main -- firestore.rules');
} catch {
  rulesChanged = true;
}

if (rulesChanged) {
  check('Firestore rules tests', 'npm run test:rules');
  notes.push(
    'firestore.rules differs from origin/main and its tests pass. Deploy the rules (npx -y firebase-tools@13.29.1 deploy --only firestore:rules --project questtracker-75712) before or together with this push, and make sure they still accept what the currently deployed app writes.',
  );
}
if (notes.length) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: notes.join('\n\n') } }));
}
process.exit(0);
