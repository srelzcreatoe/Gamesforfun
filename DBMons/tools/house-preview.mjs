// Town & cottage preview: runs the real scripts/game/world.ts against a mock voxel world, then
//  1. audits placement: a fake player walks a mixed world (ocean, rivers, mountains, cliffs, forest, plains)
//     and every cottage that got placed is checked for water, slopes and cliffs around it;
//  2. renders the starter town and close-ups of each cottage style with three.js in headless Chromium.
//   node tools/house-preview.mjs   -> build/house-preview/*.png
//   SWAMP=1 node tools/house-preview.mjs   -> the spawn is a swamp (water pockets level with the land): town_swamp_*.png
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import * as esbuild from 'esbuild';
import { serve } from './preview/serve.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'build/house-preview');
fs.mkdirSync(OUT, { recursive: true });

// ------------------------------------------------------------------------------------ mocks
const MOCKS = {
  '@minecraft/server': `
    export class BlockVolume { constructor(a, b) { this.from = a; this.to = b; } }
    export class BlockPermutation { constructor(id, st) { this.type = { id }; this.states = st || {}; } static resolve(id, st) { return new BlockPermutation(id, st); } }
    export class ItemStack { constructor(id, n) { this.typeId = id; this.amount = n; } }
    export const system = { currentTick: 0, runJob(g) { for (const _ of g); return 0; }, run(f) { f(); }, runTimeout(f) { f(); } };
    export const world = { getDefaultSpawnLocation: () => ({ x: 0, y: 64, z: 0 }), afterEvents: {}, beforeEvents: {}, getDynamicProperty: () => undefined, setDynamicProperty: () => {} };`,
  './store': 'export const worldGet = (k, d) => d; export const worldSet = () => {};',
  './util': `export const overworld = () => globalThis.__DIM__; export const onlinePlayers = () => globalThis.__PLAYERS__;
    export const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); export const errorLog = (w, e) => console.error('[errorLog]', w, e?.message ?? e);
    export const isValid = () => true;`,
};
const bundle = await esbuild.build({
  entryPoints: [path.join(ROOT, 'scripts/game/world.ts')], bundle: true, format: 'esm', platform: 'node', write: false,
  plugins: [{ name: 'mock', setup(b) {
    b.onResolve({ filter: /^(@minecraft\/server|\.\/store|\.\/util)$/ }, (a) => ({ path: a.path, namespace: 'mock' }));
    b.onLoad({ filter: /.*/, namespace: 'mock' }, (a) => ({ contents: MOCKS[a.path], loader: 'js' }));
  } }],
});
const simFile = path.join(OUT, 'world-sim.mjs');
fs.writeFileSync(simFile, bundle.outputFiles[0].text);

// ------------------------------------------------------------------------------------ mock terrain
const hash = (x, z, s = 0) => { let h = (x * 374761393 + z * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vnoise = (x, z, f, s) => {          // smooth value noise
  const X = x / f, Z = z / f, x0 = Math.floor(X), z0 = Math.floor(Z), tx = X - x0, tz = Z - z0;
  const sm = (t) => t * t * (3 - 2 * t);
  const a = hash(x0, z0, s), b = hash(x0 + 1, z0, s), c = hash(x0, z0 + 1, s), d = hash(x0 + 1, z0 + 1, s);
  return (a + (b - a) * sm(tx)) * (1 - sm(tz)) + (c + (d - c) * sm(tx)) * sm(tz);
};
const SEA = 62;
const SWAMP = !!process.env.SWAMP;
const hcache = new Map();
/** Near spawn: gentle meadow (the town). Further out: ocean, a river, mountains with cliffs, forest and plains. */
function height(x, z) {
  const k = x * 100000 + z;
  let h = hcache.get(k);
  if (h !== undefined) return h;
  const base = vnoise(x, z, 220, 1);                         // continent
  const hills = vnoise(x, z, 40, 2) * 4 + vnoise(x, z, 13, 3) * 1.5;
  const mtn = Math.max(0, vnoise(x, z, 160, 4) - 0.58) * 130; // mountain ranges
  const cliff = vnoise(x, z, 90, 5) > 0.7 ? 9 : 0;           // sharp cliff plateaus
  h = 58 + base * 16 + hills + mtn + cliff;
  if (base < 0.3) h = 44 + base * 50;                        // ocean basins
  const river = Math.abs(vnoise(x, z, 120, 6) - 0.5);
  if (river < 0.02) h = Math.min(h, 58);                     // a winding river
  if (Math.hypot(x, z) < 110) h = SWAMP ? SEA - 1 + Math.round(vnoise(x, z, 9, 7) * 3.2) : 64 + Math.round(vnoise(x, z, 30, 7) * 2);   // spawn meadow (or swamp)
  h = Math.round(h);
  hcache.set(k, h);
  return h;
}
const forest = (x, z) => vnoise(x, z, 100, 8) > 0.55;
const trunk = (x, z) => { const h = height(x, z); return h > SEA && Math.hypot(x, z) > 60 && (forest(x, z) ? hash(x, z, 9) < 0.03 : hash(x, z, 9) < 0.002); };
const desert = (x, z) => vnoise(x, z, 260, 11) > 0.66 && Math.hypot(x, z) > 150;
const snowy = (x, z) => vnoise(x, z, 260, 12) > 0.68 && !desert(x, z) && Math.hypot(x, z) > 150;
function natural(x, y, z) {
  const h = height(x, z);
  if (y <= h) return y === h ? (h <= SEA + 1 || desert(x, z) ? 'minecraft:sand' : h > 92 ? 'minecraft:stone' : 'minecraft:grass_block') : y > h - 3 ? (desert(x, z) ? 'minecraft:sand' : 'minecraft:dirt') : 'minecraft:stone';
  if (y <= SEA) return 'minecraft:water';
  if (y === h + 1 && snowy(x, z) && !trunk(x, z)) return 'minecraft:snow_layer';
  if (desert(x, z)) return 'minecraft:air';
  if (trunk(x, z) && y <= h + 5) return 'minecraft:oak_log';
  if (y > h + 1 && hash(x, z, 10) < 0.15 && y === h + 1) return 'minecraft:short_grass';
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    if (!trunk(x + dx, z + dz)) continue;
    const th = height(x + dx, z + dz), dy = y - th;
    if (dy >= 3 && dy <= 6 && Math.abs(dx) + Math.abs(dz) <= (dy > 5 ? 1 : 3)) return 'minecraft:oak_leaves';
  }
  return 'minecraft:air';
}
const MOD = new Map(), STATE = new Map(), colTop = new Map();
const K = (x, y, z) => `${x},${y},${z}`;
const get = (x, y, z) => MOD.get(K(x, y, z)) ?? natural(x, y, z);
const put = (x, y, z, t, st) => {
  MOD.set(K(x, y, z), t);
  if (st && Object.keys(st).length) STATE.set(K(x, y, z), st); else STATE.delete(K(x, y, z));
  const ck = `${x},${z}`; if (t !== 'minecraft:air' && (colTop.get(ck) ?? -999) < y) colTop.set(ck, y);
};
const chests = new Map();
const block = (x, y, z) => {
  const t = get(x, y, z);
  return { typeId: t, isAir: t === 'minecraft:air', isLiquid: t === 'minecraft:water', location: { x, y, z }, setPermutation: (p) => put(x, y, z, p.type.id, p.states),
    getComponent: (c) => (c === 'minecraft:inventory' && t === 'minecraft:chest' ? { container: { size: 27, setItem: (i, st) => { const k = K(x, y, z); chests.set(k, [...(chests.get(k) ?? []), `${st.amount}x ${st.typeId}`]); } } } : undefined) };
};
function topmost(x, z) {
  const h = height(x, z);
  let y = Math.max(h, SEA, colTop.get(`${x},${z}`) ?? -999) + 7;
  for (; y > 0; y--) if (get(x, y, z) !== 'minecraft:air') return block(x, y, z);
  return undefined;
}
const fakeEntity = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
globalThis.__DIM__ = {
  id: 'minecraft:overworld',
  getBlock: ({ x, y, z }) => block(Math.floor(x), Math.floor(y), Math.floor(z)),
  getTopmostBlock: ({ x, z }) => topmost(Math.floor(x), Math.floor(z)),
  isChunkLoaded: () => true,
  getEntities: () => [],
  spawnEntity: () => fakeEntity(),
  fillBlocks(v, type, opts) {
    const id = typeof type === 'string' ? type : type.type.id, st = typeof type === 'string' ? undefined : type.states;
    const only = opts?.blockFilter?.includeTypes;
    const [x0, x1] = [Math.floor(Math.min(v.from.x, v.to.x)), Math.floor(Math.max(v.from.x, v.to.x))];
    const [y0, y1] = [Math.floor(Math.min(v.from.y, v.to.y)), Math.floor(Math.max(v.from.y, v.to.y))];
    const [z0, z1] = [Math.floor(Math.min(v.from.z, v.to.z)), Math.floor(Math.max(v.from.z, v.to.z))];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) if (!only || only.includes(get(x, y, z))) put(x, y, z, id, st);
  },
};
const player = { location: { x: 0, y: 65, z: 0 }, dimension: { id: 'minecraft:overworld' }, sendMessage: () => {} };
globalThis.__PLAYERS__ = [player];
const Wd = await import(pathToFileURL(simFile).href + '?t=' + Date.now());
Wd.initSites();
const tick = (n = 6) => { for (let i = 0; i < n; i++) Wd.worldTick(); };

// ------------------------------------------------------------------------------------ 1. town at spawn
tick(); tick(4);
const town = Wd.allSites().filter((s) => s.id.startsWith('th'));
console.log('town houses:', town.map((s) => `${s.id}:${s.theme}${s.skip ? ' (skipped)' : s.built ? '' : ' (not built)'}`).join(', '));
// every town building must be dry: no water on its floor, plaza or just above, and the floor above the water around it
for (const s of Wd.allSites().filter((x) => ['lab', 'center_0', 'mart_0'].includes(x.id) || x.id.startsWith('th'))) {
  if (s.skip || !s.built) { console.log(`  ${s.id}: ${s.skip ? 'skipped' : 'NOT BUILT'}`); continue; }
  let wet = 0;
  for (let lx = -2; lx <= s.W + 1; lx++) for (let lz = s.kind === 'lab' ? -12 : -5; lz <= s.D + 1; lz++) for (let ly = 0; ly <= 2; ly++) {
    const p = Wd.local(s, lx, ly, lz);
    if (get(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)).includes('water')) wet++;
  }
  console.log(`  ${s.id}: floor y=${s.gy} (sea ${SEA})${wet ? `  WATER ON IT: ${wet} blocks` : '  dry'}`);
}

// ------------------------------------------------------------------------------------ 2. placement audit
const R = 1400, STEP = 40;
for (let x = -R; x <= R; x += STEP) for (let z = -R; z <= R; z += STEP) {
  if (Math.hypot(x, z) > R) continue;
  player.location = { x, y: 80, z };
  tick(6);
}
const houses = Wd.allSites().filter((s) => s.kind === 'house' && !s.id.startsWith('th'));
const placed = houses.filter((s) => !s.skip);
const problems = [];
for (const s of placed) {
  // inspect the real terrain (heights before building) under the footprint + 2 blocks and a ring further out
  let wet = 0; const hs = []; const ring = [];
  for (let lx = -3; lx <= s.W + 2; lx++) for (let lz = -6; lz <= s.D + 2; lz++) {
    const p = Wd.local({ ...s, gy: 0 }, lx, 0, lz);
    const h = height(Math.floor(p.x), Math.floor(p.z));
    if (h < SEA) wet++;
    hs.push(h);
  }
  for (let lx = -8; lx <= s.W + 7; lx += 2) for (let lz = -11; lz <= s.D + 7; lz += 2) {
    const p = Wd.local({ ...s, gy: 0 }, lx, 0, lz);
    ring.push(Math.max(SEA, height(Math.floor(p.x), Math.floor(p.z))));   // a lake shore further out is fine: measure the water surface
  }
  const spread = Math.max(...hs) - Math.min(...hs);
  const med = hs.sort((a, b) => a - b)[hs.length >> 1];
  const cliff = Math.max(...ring.map((h) => Math.abs(h - med)));
  if (wet || spread > 3 || cliff > 7) problems.push(`${s.id} at ${s.cx},${s.cz}: wet=${wet} spread=${spread} ringDrop=${cliff}`);
}
const cells = (2 * R / 160) ** 2 * Math.PI / 4;
console.log(`audit: ${placed.length} cottages placed over ~${Math.round(cells)} cells of 160x160 (${houses.length - placed.length} rejected on build), ${problems.length} problems`);
for (const p of problems) console.log('  PROBLEM', p);
const variants = {};
for (const s of placed) variants[s.theme] = (variants[s.theme] ?? 0) + 1;
console.log('styles:', JSON.stringify(variants));
const loot = [...chests.values()];
console.log(`chests filled: ${loot.length}; e.g. ${loot.slice(0, 3).map((l) => l.join(', ')).join(' | ')}`);
// how far apart are neighbours?
const gaps = placed.map((a) => Math.min(...placed.filter((b) => b !== a).map((b) => Math.hypot(a.cx - b.cx, a.cz - b.cz))));
gaps.sort((a, b) => a - b);
console.log(`nearest-neighbour distance: min ${Math.round(gaps[0])}, median ${Math.round(gaps[gaps.length >> 1])}`);

// ------------------------------------------------------------------------------------ export scenes
function exportScene(name, cx, cz, rad, y0) {
  const blocks = [];
  const yMax = y0 + 40;
  for (let x = cx - rad; x <= cx + rad; x++) for (let z = cz - rad; z <= cz + rad; z++) {
    const top = topmost(x, z)?.location.y ?? y0;
    for (let y = Math.max(y0, top - 14); y <= Math.min(yMax, top); y++) {
      const t = get(x, y, z);
      if (t === 'minecraft:air') continue;
      const exposed = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([a, b, c]) => {
        const X = x + a, Y = y + b, Z = z + c;
        if (Math.abs(X - cx) > rad || Math.abs(Z - cz) > rad || Y < y0) return true;
        const n = get(X, Y, Z);
        return !/(planks|log|stone|cobble|brick|dirt|grass_block|sand|terracotta|tiles|quartz|concrete|andesite|wool|bookshelf|furnace|crafting|barrel)/.test(n) || /stairs|slab|pane|door|fence|carpet|plate|lantern|short_grass/.test(n);
      });
      if (exposed) blocks.push([x, y, z, t, STATE.get(K(x, y, z)) ?? null]);
    }
  }
  fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify({ cx, cz, rad, y0, blocks }));
  return blocks.length;
}
const lab = Wd.allSites().find((s) => s.id === 'lab');
exportScene('town', 2, 4, 50, 50);
// one close-up per style: pick a placed cottage of each style (or the town ones)
const shots = [];
for (const v of ['oak', 'birch', 'spruce', 'desert', 'snowy']) {
  const s = placed.find((h) => h.theme === v && h.built) ?? town.find((h) => h.theme === v && h.built);
  if (!s) { console.log('no built cottage in style', v); continue; }
  exportScene(`house_${v}`, s.cx, s.cz, 14, (s.gy ?? 64) - 6);
  shots.push({ v, s });
}

// ------------------------------------------------------------------------------------ render
const { chromium } = require('playwright');
const { server, port } = await serve(ROOT);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text()); });
  const render = async (scene, views) => {
    await page.goto(`http://127.0.0.1:${port}/preview/house.html?scene=${scene}`);
    await page.waitForFunction(() => window.READY === true, null, { timeout: 120000 });
    for (const [file, o] of views) {
      const url = await page.evaluate((v) => window.HOUSE.frame(v), o);
      fs.writeFileSync(path.join(OUT, file), Buffer.from(url.split(',')[1], 'base64'));
    }
  };
  const ly = (lab?.gy ?? 64);
  const tn = SWAMP ? 'town_swamp' : 'town';
  await render('town', [[`${tn}_overview.png`, { cx: 2, cz: 4, ty: ly + 2, yaw: 0.6, pitch: 0.62, dist: 92 }], [`${tn}_street.png`, { cx: 2, cz: -10, ty: ly + 3, yaw: 0.25, pitch: 0.22, dist: 46 }]]);
  if (SWAMP) { console.log('renders ->', path.relative(ROOT, OUT)); process.exit(0); }
  for (const { v, s } of shots) {
    const fy = Math.atan2(s.fx, s.fz);                         // look at the front door
    const g = (s.gy ?? 64) + 3;
    await render(`house_${v}`, [
      [`house_${v}.png`, { cx: s.cx, cz: s.cz, ty: g, yaw: fy + 0.6, pitch: 0.3, dist: 22 }],
      [`house_${v}_inside.png`, { cx: s.cx, cz: s.cz, ty: g - 2, yaw: fy + 0.5, pitch: 1.0, dist: 15, cutRoof: (s.gy ?? 64) + 3 }],
    ]);
  }
  console.log('renders ->', path.relative(ROOT, OUT));
} finally { await browser.close(); server.close(); }
