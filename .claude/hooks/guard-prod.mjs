// PreToolUse hook (Bash): commands that touch production or can't be undone.
// Force pushes are denied; deploys and destructive GitHub calls need the user's OK.
const input = JSON.parse(await new Promise((resolve) => {
  let s = '';
  process.stdin.on('data', (d) => (s += d));
  process.stdin.on('end', () => resolve(s || '{}'));
}));
const command = input?.tool_input?.command ?? '';

const decide = (permissionDecision, permissionDecisionReason) => {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason } }));
  process.exit(0);
};

if (/\bgit\s+push\b[^|;&]*(\s--force(-with-lease)?\b|\s-f\b|\s\+\S)/.test(command)) {
  decide('deny', 'Force pushes are not allowed here: main deploys to production and history is shared.');
}
if (/firebase(-tools)?(@[\w.]+)?\s+deploy\b/.test(command)) {
  decide('ask', 'This deploys to the live Firebase project (questtracker-75712). Approve only after the rules tests pass.');
}
if (/\bgh\s+repo\s+(delete|archive|rename|edit)\b/.test(command) || /\bgh\s+api\b.*(-X\s*|--method\s+)(DELETE|PATCH|PUT)\b/i.test(command)) {
  decide('ask', 'This changes or deletes something on GitHub.');
}
process.exit(0);
