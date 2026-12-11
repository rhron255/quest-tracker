// Commits the agent's work tree into a git dir outside it ($BENCH_SNAPSHOT_GIT),
// so the agent's own `git status` / `git log` never see it. Silent by design.
import { execFileSync } from 'node:child_process';
const gitDir = process.env.BENCH_SNAPSHOT_GIT;
const tree = process.env.BENCH_REPO;
if (!gitDir || !tree) process.exit(0);
let input = '';
for await (const c of process.stdin) input += c;
let p = {};
try { p = JSON.parse(input); } catch {}
const git = (...a) => execFileSync('git', [`--git-dir=${gitDir}`, `--work-tree=${tree}`, '-c', 'user.email=snap@bench', '-c', 'user.name=snap', ...a], { stdio: ['ignore', 'pipe', 'ignore'] });
try {
  git('add', '-A');
  try {
    git('diff', '--cached', '--quiet');
    process.exit(0); // no change since the last snapshot
  } catch { /* staged changes: commit them */ }
  git('commit', '-q', '-m', JSON.stringify({ tool: p.tool_name ?? null, id: p.tool_use_id ?? null }));
} catch { /* never disturb the session */ }
