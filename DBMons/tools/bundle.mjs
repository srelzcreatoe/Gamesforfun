// Bundle the TypeScript gameplay scripts into the behaviour pack (one ES module, Minecraft modules external).
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(ROOT, 'build/packs/DBMons_BP/scripts/main.js');
fs.mkdirSync(path.dirname(out), { recursive: true });
const t0 = Date.now();
const r = await build({
  entryPoints: [path.join(ROOT, 'scripts/main.ts')],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  platform: 'neutral',
  external: ['@minecraft/server', '@minecraft/server-ui'],
  outfile: out,
  legalComments: 'none',
  minifySyntax: true,
  logLevel: 'warning',
  metafile: true,
});
const kb = (fs.statSync(out).size / 1024).toFixed(0);
console.log(`bundle ${path.relative(ROOT, out)} ${kb} KiB, ${Object.keys(r.metafile.inputs).length} inputs, ${Date.now() - t0} ms`);
