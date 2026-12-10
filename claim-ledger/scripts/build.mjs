// Bundles the CLI (MCP server, hooks, side views) into one file with no
// runtime dependencies, so installing the plugin needs no `npm install`.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
writeFileSync(new URL('../src/version.ts', import.meta.url), `export const VERSION = '${pkg.version}';\n`);

await build({
  entryPoints: ['src/cli.ts'],
  outfile: 'plugin/dist/ledger.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  minifySyntax: true,
  legalComments: 'none',
  banner: { js: "#!/usr/bin/env node\nimport { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
