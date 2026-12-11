// Delivers the harness's pending correction once, as PostToolUse additionalContext.
import { existsSync, readFileSync, renameSync } from 'node:fs';
const f = process.env.BENCH_CORRECTION_FILE;
if (f && existsSync(f)) {
  const text = readFileSync(f, 'utf8').trim();
  try { renameSync(f, f + '.delivered'); } catch { process.exit(0); }
  if (text) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `Reviewer correction: ${text}` } }));
}
