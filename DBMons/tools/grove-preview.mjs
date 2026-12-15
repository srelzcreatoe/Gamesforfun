// Dreamroot Grove preview: runs the real scripts/game/grove.ts generator against a mock voxel world
// (rolling grass hills, oak trees, a pond), then renders the result with three.js in headless Chromium.
//   node tools/grove-preview.mjs [--grove=N]          -> build/grove-preview/groveN_*.png (default N=1, Moonwell Grove)
//   node tools/grove-preview.mjs [--grove=N] --video  -> also build/grove-preview/groveN_turntable.mp4
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import * as esbuild from 'esbuild';
import { serve } from './preview/serve.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'build/grove-preview');
fs.mkdirSync(OUT, { recursive: true });

// ------------------------------------------------------------------------------------ mock world
const MOCKS = {
  '@minecraft/server': `
    export class BlockVolume { constructor(a, b) { this.from = a; this.to = b; } }
    export const system = { currentTick: 0, runJob(g) { for (const _ of g); return 0; }, run(f) { f(); }, runTimeout(f) { f(); } };
    export const world = { getDefaultSpawnLocation: () => ({ x: 0, y: 64, z: 0 }), afterEvents: {}, beforeEvents: {}, getDynamicProperty: () => undefined, setDynamicProperty: () => {} };
    export const HudElement = {}; export const HudVisibility = {};`,
  './store': 'export const worldGet = (k, d) => d; export const worldSet = () => {}; export const getData = () => ({});',
  './util': `export const overworld = () => globalThis.__DIM__; export const onlinePlayers = () => [];
    export const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); export const errorLog = (w, e) => console.error(w, e);
    export const psound = () => {}; export const isValid = () => true;`,
  './hud': 'export const hudBanner = () => {};',
};
const bundle = await esbuild.build({
  entryPoints: [path.join(ROOT, 'scripts/game/grove.ts')], bundle: true, format: 'esm', platform: 'node', write: false,
  plugins: [{ name: 'mock', setup(b) {
    b.onResolve({ filter: /^(@minecraft\/server|\.\/store|\.\/util|\.\/hud)$/ }, (a) => ({ path: a.path, namespace: 'mock' }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({ contents: MOCKS[a.path], loader: 'js' }));
  } }],
});
const simFile = path.join(OUT, 'grove-sim.mjs');
fs.writeFileSync(simFile, bundle.outputFiles[0].text);

const W = new Map();
const K = (x, y, z) => `${x},${y},${z}`;
const get = (x, y, z) => W.get(K(x, y, z)) || 'minecraft:air';
const put = (x, y, z, t) => { if (t === 'minecraft:air') W.delete(K(x, y, z)); else W.set(K(x, y, z), t); };
const GI = Number((process.argv.find((a) => a.startsWith('--grove=')) || '--grove=1').split('=')[1]);
const R = 82;
let seed = 11;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const height = (x, z) => 64 + Math.round(2.4 * Math.sin(x / 9 + 1) + 2 * Math.cos(z / 11) + Math.sin((x + z) / 5) * 0.8 - (Math.hypot(x - 15, z + 13) < 5 ? 3 : 0));
for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) {
  const h = height(x, z);
  for (let y = 52; y <= h; y++) put(x, y, z, y === h ? (h < 63 ? 'minecraft:sand' : 'minecraft:grass_block') : y > h - 3 ? 'minecraft:dirt' : 'minecraft:stone');
  for (let y = h + 1; y <= 62; y++) put(x, y, z, 'minecraft:water');
  if (h >= 63 && rnd() < 0.22) put(x, h + 1, z, rnd() < 0.9 ? 'minecraft:short_grass' : 'minecraft:poppy');
}
for (let i = 0; i < 60; i++) {        // vanilla oaks, inside and around the grove
  const x = Math.round((rnd() - 0.5) * 150), z = Math.round((rnd() - 0.5) * 150);
  const h = height(x, z);
  if (h < 63) continue;
  for (let y = h + 1; y <= h + 5; y++) put(x, y, z, 'minecraft:oak_log');
  for (let dy = 3; dy <= 6; dy++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++)
    if (Math.abs(dx) + Math.abs(dz) <= (dy > 5 ? 1 : 3) && get(x + dx, h + dy, z + dz) === 'minecraft:air') put(x + dx, h + dy, z + dz, 'minecraft:oak_leaves');
}
const block = (x, y, z) => {
  const t = get(x, y, z);
  return { typeId: t, isAir: t === 'minecraft:air', isLiquid: t === 'minecraft:water', location: { x, y, z }, setType: (n) => put(x, y, z, n) };
};
globalThis.__DIM__ = {
  id: 'minecraft:overworld',
  getBlock: ({ x, y, z }) => block(x, y, z),
  getTopmostBlock: ({ x, z }) => { for (let y = 120; y > 0; y--) if (get(x, y, z) !== 'minecraft:air') return block(x, y, z); return undefined; },
  isChunkLoaded: () => true,
  runCommand: () => ({ successCount: 1 }),
  spawnParticle: () => {},
  fillBlocks(v, type, o = {}) {
    const inc = o.blockFilter?.includeTypes;
    for (let x = Math.min(v.from.x, v.to.x); x <= Math.max(v.from.x, v.to.x); x++)
      for (let y = Math.min(v.from.y, v.to.y); y <= Math.max(v.from.y, v.to.y); y++)
        for (let z = Math.min(v.from.z, v.to.z); z <= Math.max(v.from.z, v.to.z); z++)
          if (!inc || inc.includes(get(x, y, z))) put(x, y, z, type);
  },
};
const G = await import(pathToFileURL(simFile).href + '?t=' + Date.now());
G.initGroves();
const g = G.allGroves()[GI];
g.cx = 0; g.cz = 0;
G.regrowGrove(g.id);
if (!g.built) throw new Error('grove did not finish growing');
const counts = {};
for (const t of W.values()) counts[t] = (counts[t] || 0) + 1;
console.log('grove built at ground', g.gy, Object.entries(counts).filter(([k]) => k.startsWith('dbmon:')).map(([k, v]) => `${k.slice(6)} ${v}`).join(', '));
// leftover vanilla trees or plants inside the grove would mean the clearing pass missed them
const stray = [...W.entries()].filter(([k, t]) => { const [x, , z] = k.split(',').map(Number); return /oak|short_grass|poppy/.test(t) && Math.hypot(x, z) < g.r * 0.6; });
if (stray.length) console.log('WARNING stray vanilla blocks inside grove:', stray.length);
// floating check: every log must stand on moss or another log
const floating = [...W.entries()].filter(([k, t]) => { const [x, y, z] = k.split(',').map(Number); return t === 'dbmon:grove_log' && !/grove_log|grove_grass/.test(get(x, y - 1, z)); });
if (floating.length) console.log('WARNING floating logs:', floating.length);

// export visible blocks of a diorama cut (|x|,|z| <= 32, y >= 56)
const C = g.r + 10, Y0 = 56;
const blocks = [];
const OPAQUE = (t) => t !== 'minecraft:air' && !/leaves|short_grass|poppy|glowcap|bloom|crystal|water|waterlily/.test(t);
for (const [k, t] of W) {
  const [x, y, z] = k.split(',').map(Number);
  if (Math.abs(x) > C || Math.abs(z) > C || y < Y0) continue;
  const n = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const vis = n.some(([a, b, c]) => { const X = x + a, Yy = y + b, Z = z + c; return Math.abs(X) > C || Math.abs(Z) > C || Yy < Y0 || !OPAQUE(get(X, Yy, Z)); });
  if (vis) blocks.push([x, y, z, t]);
}
fs.writeFileSync(path.join(OUT, 'scene.json'), JSON.stringify({ C, Y0, gy: g.gy, r: g.r, blocks }));
console.log('scene blocks', blocks.length);

// ------------------------------------------------------------------------------------ render
const video = process.argv.includes('--video');
const { chromium } = require('playwright');
const { server, port } = await serve(ROOT);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text()); });
  await page.goto(`http://127.0.0.1:${port}/preview/grove.html`);
  await page.waitForFunction(() => window.READY === true, null, { timeout: 120000 });
  const shot = async (o, file) => { const url = await page.evaluate((v) => window.GROVE.frame(v), o); fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64')); };
  const F = (n) => path.join(OUT, `grove${GI}_${n}.png`), D = g.r / 46;
  await shot({ yaw: 0.7, pitch: 0.62, dist: 118 * D, t: 0 }, F('overview'));
  await shot({ yaw: 2.4, pitch: 0.2, dist: 42 * D, t: 1.5, ty: 6 }, F('shrine'));
  await shot({ yaw: 4.2, pitch: 0.16, dist: 46 * D, t: 3, ty: 8, night: true }, F('night'));
  if (GI === 1) {
    await shot({ yaw: 0.35, pitch: 0.1, dist: 40, t: 2, ty: 11, cz: -30, cx: 0 }, F('elder'));
    await shot({ yaw: 0.02, pitch: 0.06, dist: 20, t: 4, ty: 2, cz: -30, cx: 0, night: true }, F('elder_night'));
    await shot({ yaw: 3.0, pitch: 0.35, dist: 22, t: 1, ty: 2, cz: 27, cx: 0, night: true }, F('moonwell'));
  }
  console.log('stills ->', path.relative(ROOT, OUT));
  if (video) {
    const TMP = path.join(OUT, 'frames');
    fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP);
    const N = 180;
    for (let i = 0; i < N; i++) await shot({ yaw: 0.7 + (i / N) * Math.PI * 2, pitch: 0.4 - Math.sin((i / N) * Math.PI * 2) * 0.12, dist: 100 * (g.r / 46), ty: 8, t: i / 30, night: i > N / 2 }, path.join(TMP, `f${String(i).padStart(4, '0')}.png`));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(TMP, 'f%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '26', '-preset', 'slow', path.join(OUT, `grove${GI}_turntable.mp4`)]);
    fs.rmSync(TMP, { recursive: true, force: true });
    console.log(`video -> build/grove-preview/grove${GI}_turntable.mp4`);
  }
} finally { await browser.close(); server.close(); }
