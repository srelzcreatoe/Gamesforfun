// Bundle the TypeScript gameplay scripts into the behavior pack.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
await build({
  entryPoints: [path.join(root, 'src/main.ts')],
  outfile: path.join(root, 'packs/BP/scripts/main.js'),
  bundle: true,
  format: 'esm',
  target: 'es2020',
  platform: 'neutral',
  external: ['@minecraft/server', '@minecraft/server-ui'],
  legalComments: 'none',
  banner: { js: '// Spider-Man: Incursion - unofficial fan add-on. Generated from src/*.ts by tools/build.mjs' },
  logLevel: 'info',
});
