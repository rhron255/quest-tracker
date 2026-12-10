// Runs scenarios x arms x reps with limited concurrency, then prints the summary.
//   node bench/matrix.ts --scenarios ratelimit,cleanup --arms plugin,chat,baseline --reps 2 --jobs 4 --tag v2

import { parseArgs } from 'node:util';
import { readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { runScenario } from './run.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({
  options: {
    scenarios: { type: 'string' },
    arms: { type: 'string', default: 'plugin,chat,baseline' },
    reps: { type: 'string', default: '2' },
    jobs: { type: 'string', default: '4' },
    model: { type: 'string' },
    tag: { type: 'string', default: '' },
  },
});
if (values.tag) process.env.BENCH_TAG = values.tag;
const scenarios = values.scenarios ? values.scenarios.split(',') : readdirSync(join(ROOT, 'bench', 'scenarios'));
const jobs: (() => Promise<unknown>)[] = [];
for (let rep = 1; rep <= Number(values.reps); rep++)
  for (const sc of scenarios)
    for (const arm of values.arms!.split(','))
      jobs.push(async () => {
        const { result } = await runScenario(sc, arm, rep, values.model, join(ROOT, 'bench', 'runs'));
        console.error(`done ${sc} ${arm} #${rep}: pass=${result.hidden_pass} entries=${result.entries} human=${result.human.length} $${result.cost_usd.toFixed(2)}`);
      });
let next = 0;
await Promise.all(
  Array.from({ length: Number(values.jobs) }, async () => {
    while (next < jobs.length) await jobs[next++]().catch((e) => console.error('job failed:', e));
  }),
);
console.log(execFileSync('node', ['--no-warnings', join(ROOT, 'bench', 'summarize.ts'), ...(values.tag ? ['--tag', values.tag] : [])]).toString());
