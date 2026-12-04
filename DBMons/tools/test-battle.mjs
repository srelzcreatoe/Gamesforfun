// Bundles scripts/battle/engine.test.ts with esbuild and runs it in node.
// Usage: node tools/test-battle.mjs [fuzzCount=2000] [--fixture]
// If data/species.json is missing (or not valid JSON yet) -- or --fixture is given -- it is replaced by
// an empty array and the test file installs its own small fixture.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const speciesPath = path.join(root, 'data', 'species.json');
const args = process.argv.slice(2);
const forceFixture = args.includes('--fixture');
const fuzzArg = args.find((a) => /^\d+$/.test(a));
const fuzz = fuzzArg !== undefined ? Number(fuzzArg) : 2000;

let speciesOk = false;
try {
  const list = JSON.parse(fs.readFileSync(speciesPath, 'utf8'));
  speciesOk = Array.isArray(list) && list.length > 0 && !forceFixture;
} catch {
  speciesOk = false;
}
if (!speciesOk) console.log(forceFixture ? 'NOTE: --fixture given - running against the test fixture.' : 'NOTE: data/species.json missing or invalid - running against the test fixture.');

/** Swaps species.json for [] when the real file is not usable yet. */
const speciesFallback = {
  name: 'species-fallback',
  setup(b) {
    if (speciesOk) return;
    b.onResolve({ filter: /species\.json$/ }, () => ({ path: 'species.json', namespace: 'species-fallback' }));
    b.onLoad({ filter: /.*/, namespace: 'species-fallback' }, () => ({ contents: '[]', loader: 'json' }));
  },
};

const outfile = path.join(root, 'build', 'test', 'engine.test.mjs');
await build({
  entryPoints: [path.join(root, 'scripts', 'battle', 'engine.test.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'es2022',
  outfile,
  sourcemap: 'inline',
  logLevel: 'warning',
  plugins: [speciesFallback],
});

const mod = await import(pathToFileURL(outfile).href + `?t=${Date.now()}`);
const failures = mod.runAll((s) => console.log(s), { fuzz });
process.exitCode = failures ? 1 : 0;
