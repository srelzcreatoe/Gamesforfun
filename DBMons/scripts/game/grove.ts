// Dreamroot Grove: DBMon's custom biome (no experimental toggles needed).
// Three named groves sit at fixed spots around world spawn: the Whispering Grove, Moonwell Grove and Stormcrest
// Grove. Each one is grown the first time a player comes near: the ground turns to Dreamroot Moss, pale
// Dreamroot trees (round, tall and weeping kinds) rise with blossom canopies, a crystal pond glows, stone trails
// wind to a crystal shrine at the centre, and glowcap fairy rings and crystal outcrops dot the moss.
// Moonwell Grove is the biggest: the Elder Dreamroot, a giant glowing tree with a hollow heart, towers over its
// Moonwell pool. That's where the story's climax happens.
// Inside a grove players get a pastel haze, drifting petals and glowing motes, and wild DBMon there are mostly
// Lumen / Spirit / Leaf / Gale / Swarm types, rarer and more often shiny (see spawn.ts).
// Growing only ever replaces air, natural soil and natural plants, never player blocks.
import { Dimension, Player, Vector3, BlockVolume, system, world } from '@minecraft/server';
import { worldGet, worldSet } from './store';
import { overworld, onlinePlayers, dist2, errorLog, psound } from './util';
import { allSites, surfaceY, structuresEnabled } from './world';
import { hudBanner } from './hud';

export interface Grove {
  id: string; cx: number; cz: number; r: number; seed: number; gy?: number; built?: boolean;
  v?: number;      // layout version; v1 groves (radius 20) are widened in place
  ext?: number;    // while widening: radius of the already-grown inner grove that must be left alone
}

const KEY = 'dbm:groves';
/** [distance, angle in degrees] from world spawn; nudged around if a town or gym is in the way. */
const PLAN: [number, number][] = [[170, 125], [470, 230], [760, 25]];
/** Radius per grove. Moonwell Grove (grove_1) holds the Elder Dreamroot and is the biggest. */
const SIZE = [46, 56, 46];
export const GROVE_NAMES = ['Whispering Grove', 'Moonwell Grove', 'Stormcrest Grove'];
const ELDER = 1;
const VERSION = 2;
const FOG_ID = 'dbm_grove';
let groves: Grove[] = [];

const polar = (o: { x: number; z: number }, d: number, angDeg: number) => {
  const a = (angDeg * Math.PI) / 180;
  return { x: Math.round(o.x + Math.sin(a) * d), z: Math.round(o.z - Math.cos(a) * d) };
};
/** Deterministic hash -> [0, 1). */
function hash(x: number, z: number, s: number): number {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
const flat = (x: number, z: number): Vector3 => ({ x, y: 0, z });
const indexOf = (g: Grove) => Number(g.id.split('_')[1]) || 0;
export const groveName = (g: Grove) => GROVE_NAMES[indexOf(g)] ?? 'Dreamroot Grove';

export function initGroves() {
  const saved = worldGet<Grove[] | null>(KEY, null);
  if (saved && saved.length) {
    groves = saved;
    // v1 worlds: widen every grove around what is already there (the inner grove, its shrine and trees stay)
    let dirty = false;
    groves.forEach((g, i) => {
      if ((g.v ?? 1) >= VERSION) return;
      if (g.built) { g.ext = g.r; g.built = false; }
      g.r = SIZE[i] ?? 46; g.v = VERSION; dirty = true;
    });
    if (dirty) worldSet(KEY, groves);
    return;
  }
  const sp = world.getDefaultSpawnLocation();
  const S = { x: Math.round(sp.x), z: Math.round(sp.z) };
  const sites = allSites();
  groves = PLAN.map(([d, a], i) => {
    const r = SIZE[i] ?? 46;
    let c = polar(S, d, a);
    for (let k = 1; k <= 23 && sites.some((s) => dist2(flat(c.x, c.z), flat(s.cx, s.cz)) < r + 55); k++) c = polar(S, d, a + 15 * k);
    return { id: `grove_${i}`, cx: c.x, cz: c.z, r, seed: (Math.abs(S.x * 31 + S.z * 17) + i * 977) % 100000, v: VERSION };
  });
  worldSet(KEY, groves);
}

export const allGroves = () => groves;
/** The grove containing a location (pad widens the radius). */
export function groveAt(loc: Vector3, pad = 0): Grove | undefined {
  return groves.find((g) => dist2(loc, flat(g.cx, g.cz)) < g.r + pad);
}
export function nearestGrove(loc: Vector3): Grove | undefined {
  let best: Grove | undefined, bd = Infinity;
  for (const g of groves) { const d = dist2(loc, flat(g.cx, g.cz)); if (d < bd) { bd = d; best = g; } }
  return best;
}

// ------------------------------------------------------------------------------- blocks
const SOIL = /grass_block|dirt|podzol|mycelium|moss_block|(^|:)sand$|red_sand|gravel|snow|clay|(^|:)mud$|(^|:)stone$|andesite$|diorite$|granite$|tuff$|terracotta$/;
const UNDER = /grass_block|dirt|podzol|mycelium|(^|:)sand$|red_sand|gravel|clay|(^|:)mud$/;
/** Natural clutter a growing grove may clear or grow through: trees, leaves and plants (never player blocks). */
const NATURAL = /(_log|_leaves|leaves_flowered|^minecraft:(vine|short_grass|tall_grass|tallgrass|fern|large_fern|double_plant|snow_layer|brown_mushroom|red_mushroom|deadbush|dead_bush|sweet_berry_bush|pink_petals|leaf_litter|wildflowers|moss_carpet|glow_lichen|azalea|flowering_azalea|dandelion|poppy|yellow_flower|red_flower|blue_orchid|allium|azure_bluet|red_tulip|orange_tulip|white_tulip|pink_tulip|oxeye_daisy|cornflower|lily_of_the_valley|sunflower|lilac|rose_bush|peony|bush|firefly_bush|short_dry_grass|tall_dry_grass|bee_nest|cocoa|pumpkin|melon_block|leaves|leaves2|log|log2|brown_mushroom_block|red_mushroom_block|mushroom_stem|hanging_roots))$/;
const GROVE_SOFT = /^dbmon:(grove_leaves|glowcap|grove_bloom)$/;
const T = {
  grass: 'dbmon:grove_grass', soil: 'dbmon:grove_soil', log: 'dbmon:grove_log', leaves: 'dbmon:grove_leaves',
  glowcap: 'dbmon:glowcap', bloom: 'dbmon:grove_bloom', crystal: 'dbmon:dream_crystal',
  calcite: 'minecraft:calcite', amethyst: 'minecraft:amethyst_block', water: 'minecraft:water', lantern: 'minecraft:sea_lantern',
  froglight: 'minecraft:pearlescent_froglight', lily: 'minecraft:waterlily', air: 'minecraft:air',
};
type Mode = 'air' | 'soft' | 'any';
/** Place a block. 'air' only into air, 'soft' also over natural plants/leaves, 'any' always (grove ground only). */
function put(dim: Dimension, x: number, y: number, z: number, type: string, mode: Mode = 'air') {
  try {
    const b = dim.getBlock({ x, y, z });
    if (!b) return false;
    if (mode !== 'any' && !b.isAir && !(mode === 'soft' && (NATURAL.test(b.typeId) || GROVE_SOFT.test(b.typeId)))) return false;
    b.setType(type);
    return true;
  } catch { return false; }
}
const typeAt = (dim: Dimension, x: number, y: number, z: number) => { try { return dim.getBlock({ x, y, z })?.typeId ?? ''; } catch { return ''; } };

// ------------------------------------------------------------------------------- layout
interface TreeSpot { x: number; z: number; h: number; kind: 'round' | 'tall' | 'weep' }
interface Layout {
  pond: { x: number; z: number; r: number };
  elder?: { x: number; z: number };
  trails: { x: number; z: number }[];        // trail end points (they all start at the shrine)
  trees: TreeSpot[];
  outcrops: { x: number; z: number }[];
  rings: { x: number; z: number }[];
}

/** Edge radius at an angle: a wavy outline between ~72% and 100% of the grove radius. */
function edge(g: Grove, ang: number) {
  const w = 0.5 * Math.sin(ang * 3 + g.seed) + 0.5 * Math.sin(ang * 5 + g.seed * 1.7);
  return g.r * (0.86 + 0.14 * w);
}
const inside = (g: Grove, dx: number, dz: number, pad = 0) => Math.hypot(dx, dz) <= edge(g, Math.atan2(dz, dx)) - pad;

function layout(g: Grove): Layout {
  const s = g.seed, ext = g.ext ?? 0, elderGrove = indexOf(g) === ELDER;
  const at = (a: number, d: number) => ({ x: Math.round(Math.cos(a) * d), z: Math.round(Math.sin(a) * d) });
  // the pond (Moonwell Grove's Moonwell faces the Elder Dreamroot across the shrine)
  const pa = hash(7, 7, s) * Math.PI * 2;
  const pond = elderGrove ? { x: 0, z: Math.max(27, ext + 7), r: 6 } : { ...at(pa, Math.max(g.r * 0.5, ext + 7)), r: 4.5 };
  const elder = elderGrove ? { x: 0, z: -Math.max(30, ext + 10) } : undefined;
  // trails: shrine -> pond, shrine -> Elder Dreamroot, plus two out to the edge
  const trails = [{ x: pond.x, z: pond.z }];
  if (elder) trails.push({ x: elder.x, z: elder.z + 6 });
  for (let i = 0; i < 2; i++) {
    const a = pa + Math.PI * (0.7 + i * 0.6) + (hash(i, 31, s) - 0.5) * 0.5;
    trails.push(at(a, edge(g, a) - 1));
  }
  const trailCells = new Set<number>();
  const ck = (x: number, z: number) => (x + 128) * 512 + (z + 128);
  for (const t of trails) {
    const len = Math.hypot(t.x, t.z);
    for (let d = 6; d < len; d += 0.5) {
      const ux = t.x / len, uz = t.z / len, wob = Math.sin(d / 5 + s) * 1.6;
      trailCells.add(ck(Math.round(ux * d - uz * wob), Math.round(uz * d + ux * wob)));
    }
  }
  const nearTrail = (x: number, z: number, m: number) => { for (let a = -m; a <= m; a++) for (let b = -m; b <= m; b++) if (trailCells.has(ck(x + a, z + b))) return true; return false; };
  const clear = (x: number, z: number, m: number) =>
    Math.hypot(x - pond.x, z - pond.z) > pond.r + m && (!elder || Math.hypot(x - elder.x, z - elder.z) > 15 + m) && !nearTrail(x, z, 2);
  // trees on a jittered grid
  const trees: TreeSpot[] = [];
  const step = 9;
  for (let gz = -g.r; gz <= g.r; gz += step) for (let gx = -g.r; gx <= g.r; gx += step) {
    const x = Math.round(gx + (hash(gx, gz, s + 1) - 0.5) * 5), z = Math.round(gz + (hash(gx, gz, s + 2) - 0.5) * 5);
    const d = Math.hypot(x, z);
    if (d < Math.max(9, ext ? ext + 4 : 0) || !inside(g, x, z, 3) || !clear(x, z, 4) || hash(gx, gz, s + 3) > 0.72) continue;
    const k = hash(gx, gz, s + 4);
    const kind: TreeSpot['kind'] = k < 0.55 ? 'round' : k < 0.82 ? 'tall' : 'weep';
    const h = kind === 'tall' ? 8 + Math.floor(hash(gx, gz, s + 5) * 3) : kind === 'weep' ? 6 + Math.floor(hash(gx, gz, s + 5) * 2) : 5 + Math.floor(hash(gx, gz, s + 5) * 3);
    trees.push({ x, z, h, kind });
  }
  const freeOf = (x: number, z: number) => clear(x, z, 3) && !trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5) && Math.hypot(x, z) > Math.max(9, ext + 4);
  const outcrops: Layout['outcrops'] = [], rings: Layout['rings'] = [];
  for (let i = 0; i < 8 && outcrops.length < (elderGrove ? 6 : 5); i++) {
    const a = (i / 8) * Math.PI * 2 + hash(i, 41, s) * 0.6, c = at(a, g.r * (0.55 + hash(i, 42, s) * 0.25));
    if (inside(g, c.x, c.z, 3) && freeOf(c.x, c.z)) outcrops.push(c);
  }
  for (let i = 0; i < 6 && rings.length < 2; i++) {
    const a = hash(i, 51, s) * Math.PI * 2, c = at(a, g.r * (0.3 + hash(i, 52, s) * 0.3));
    if (inside(g, c.x, c.z, 4) && freeOf(c.x, c.z) && !outcrops.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 7)) rings.push(c);
  }
  return { pond, elder, trails, trees, outcrops, rings };
}

// ------------------------------------------------------------------------------- growing a grove
const growing = new Set<string>();
function loadedAround(dim: Dimension, g: Grove) {
  const m = g.r + 4;
  try { return [[-m, -m], [m, -m], [-m, m], [m, m], [0, 0]].every(([dx, dz]) => dim.isChunkLoaded({ x: g.cx + dx, y: 64, z: g.cz + dz })); } catch { return false; }
}
/** Sites (towns, gyms, the lab...) are never touched: a square around each one is off limits. */
function siteGuard(): (x: number, z: number) => boolean {
  const boxes = allSites().map((s) => ({ x: s.cx, z: s.cz, h: Math.max(s.W, s.D) / 2 + 5 }));
  return (x, z) => boxes.some((b) => Math.abs(x - b.x) <= b.h && Math.abs(z - b.z) <= b.h);
}
// a temporary ticking area loads the whole grove while it grows (it is wider than the default simulation distance)
const areaName = (g: Grove) => `dbm_${g.id}`;
const areas = new Set<string>();
function loadArea(dim: Dimension, g: Grove) {
  if (areas.has(g.id)) return;
  areas.add(g.id);
  const m = g.r + 5;
  try { dim.runCommand(`tickingarea add ${g.cx - m} 0 ${g.cz - m} ${g.cx + m} 0 ${g.cz + m} ${areaName(g)}`); } catch { /* limit reached: grows once players have loaded it */ }
}
function freeArea(dim: Dimension, g: Grove) {
  areas.delete(g.id);
  try { dim.runCommand(`tickingarea remove ${areaName(g)}`); } catch { /* none */ }
}

function grow(dim: Dimension, g: Grove) {
  if (growing.has(g.id)) return;
  growing.add(g.id);
  const L = layout(g);
  const ext = g.ext ?? 0;
  const blocked = siteGuard();
  const ground = new Map<number, number>();               // column key -> ground y
  const key = (dx: number, dz: number) => (dx + 128) * 512 + (dz + 128);
  const gAt = (dx: number, dz: number) => ground.get(key(dx, dz));
  const isGrass = (dx: number, dz: number) => { const y = gAt(dx, dz); return y !== undefined && typeAt(dim, g.cx + dx, y, g.cz + dz) === T.grass; };
  system.runJob((function* () {
    try {
      // 1. ground: moss over natural soil, clear natural plants and trees above (old grove trees stay)
      let n = 0;
      for (let dz = -g.r; dz <= g.r; dz++) {
        for (let dx = -g.r; dx <= g.r; dx++) {
          if (!inside(g, dx, dz)) continue;
          const x = g.cx + dx, z = g.cz + dz;
          if (blocked(x, z)) continue;
          const y = surfaceY(dim, x, z);
          if (y === undefined) continue;
          const b = dim.getBlock({ x, y, z });
          if (!b || b.isLiquid) continue;
          if (ext && Math.hypot(dx, dz) < ext - 4) { ground.set(key(dx, dz), y); continue; }   // old inner grove: as it is
          let top = y;
          try { top = dim.getTopmostBlock({ x, z })?.location.y ?? y; } catch { /* */ }
          for (let k = y + 1; k <= Math.min(top, y + 28); k++) {
            const t = typeAt(dim, x, k, z);
            if (t && !t.startsWith('dbmon:') && NATURAL.test(t)) put(dim, x, k, z, T.air, 'any');
          }
          if (SOIL.test(b.typeId)) {
            b.setType(T.grass);
            for (let k = 1; k <= 3; k++) { const u = dim.getBlock({ x, y: y - k, z }); if (u && UNDER.test(u.typeId)) u.setType(T.soil); else break; }
          }
          ground.set(key(dx, dz), y);
          if (++n % 40 === 0) yield;
        }
      }
      // 2. crystal shrine at the centre (kept as it is when an old grove is widened)
      if (!ext || g.gy === undefined) {
        const cy: number[] = [];
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const y = gAt(dx, dz); if (y !== undefined) cy.push(y); }
        cy.sort((a, b) => a - b);
        const gy = cy.length ? cy[Math.floor(cy.length / 2)] : surfaceY(dim, g.cx, g.cz) ?? 64;
        g.gy = gy;
        for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
          const d = Math.hypot(dx, dz);
          if (d > 5.4) continue;
          const x = g.cx + dx, z = g.cz + dz;
          for (let k = gy + 1; k <= gy + 7; k++) { const t = typeAt(dim, x, k, z); if (t && (NATURAL.test(t) || GROVE_SOFT.test(t))) put(dim, x, k, z, T.air, 'any'); }
          dim.fillBlocks(new BlockVolume({ x, y: gy - 3, z }, { x, y: gy - 1, z }), T.soil, { ignoreChunkBoundErrors: true, blockFilter: { includeTypes: ['minecraft:air', 'minecraft:water', 'minecraft:dirt', 'minecraft:grass_block', T.grass, 'minecraft:short_grass', 'minecraft:tall_grass'] } });
          dim.getBlock({ x, y: gy, z })?.setType(d <= 1.5 ? T.amethyst : d <= 3.5 ? T.calcite : d <= 4.5 ? T.amethyst : T.grass);
          ground.set(key(dx, dz), gy);
        }
        put(dim, g.cx, gy + 1, g.cz, T.amethyst);
        put(dim, g.cx, gy + 2, g.cz, T.crystal);
        for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) put(dim, g.cx + dx, gy + 1, g.cz + dz, T.crystal);
        yield;
      }
      // 3. the crystal pond
      yield* pond(dim, g, L, gAt, indexOf(g) === ELDER);
      // 4. trails of dream-dirt and pale stepping stones
      for (const t of L.trails) {
        const len = Math.hypot(t.x, t.z), ux = t.x / len, uz = t.z / len;
        for (let d = 6; d < len - (t === L.trails[0] ? L.pond.r + 1 : 0); d += 0.5) {
          const wob = Math.sin(d / 5 + g.seed) * 1.6;
          for (let w = -1; w <= 1; w++) {
            const dx = Math.round(ux * d - uz * (wob + w)), dz = Math.round(uz * d + ux * (wob + w));
            if (!isGrass(dx, dz)) continue;
            const h = hash(g.cx + dx, g.cz + dz, g.seed + 21);
            const y = gAt(dx, dz)!;
            if (typeAt(dim, g.cx + dx, y + 1, g.cz + dz) !== T.air && !GROVE_SOFT.test(typeAt(dim, g.cx + dx, y + 1, g.cz + dz))) continue;
            if (w === 0 ? h < 0.92 : h < 0.55) {
              put(dim, g.cx + dx, y + 1, g.cz + dz, T.air, 'soft');
              dim.getBlock({ x: g.cx + dx, y, z: g.cz + dz })?.setType(w === 0 && h < 0.5 ? T.calcite : T.soil);
            }
          }
        }
        yield;
      }
      // 5. the Elder Dreamroot
      if (L.elder) yield* elderTree(dim, g, L.elder.x, L.elder.z, gAt, isGrass);
      // 6. dreamroot trees
      for (const t of L.trees) {
        if (!isGrass(t.x, t.z)) continue;
        yield* tree(dim, g, t, gAt(t.x, t.z)!, isGrass);
      }
      // 7. crystal outcrops and glowcap fairy rings
      for (const o of L.outcrops) {
        const by = gAt(o.x, o.z);
        if (by === undefined || !isGrass(o.x, o.z)) continue;
        const x = g.cx + o.x, z = g.cz + o.z;
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
          const d = Math.hypot(dx, dz), h = hash(x + dx, z + dz, g.seed + 61);
          if (d > 2.3 || !isGrass(o.x + dx, o.z + dz)) continue;
          const y = gAt(o.x + dx, o.z + dz)!;
          dim.getBlock({ x: x + dx, y, z: z + dz })?.setType(d < 1.2 ? T.amethyst : h < 0.6 ? T.calcite : T.amethyst);
          if (d < 1.2) { put(dim, x + dx, y + 1, z + dz, T.amethyst, 'soft'); put(dim, x + dx, y + 2, z + dz, d < 0.5 ? T.amethyst : T.crystal, 'air'); }
          else if (h < 0.35) put(dim, x + dx, y + 1, z + dz, T.crystal, 'soft');
        }
        put(dim, x, by + 3, z, T.crystal, 'air');
        yield;
      }
      for (const c of L.rings) {
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2, dx = c.x + Math.round(Math.cos(a) * 2.7), dz = c.z + Math.round(Math.sin(a) * 2.7);
          if (isGrass(dx, dz)) put(dim, g.cx + dx, gAt(dx, dz)! + 1, g.cz + dz, T.glowcap, 'soft');
        }
        if (isGrass(c.x, c.z)) put(dim, g.cx + c.x, gAt(c.x, c.z)! + 1, g.cz + c.z, T.bloom, 'soft');
        yield;
      }
      // 8. blooms, glowcaps and the odd crystal on the moss
      n = 0;
      for (const [k, y] of ground) {
        const dx = Math.floor(k / 512) - 128, dz = (k % 512) - 128;
        if (Math.hypot(dx, dz) < 6) continue;
        const x = g.cx + dx, z = g.cz + dz;
        const h = hash(x, z, g.seed);
        const type = h < 0.085 ? T.bloom : h < 0.12 ? T.glowcap : h < 0.126 ? T.crystal : '';
        if (!type || typeAt(dim, x, y, z) !== T.grass) continue;
        put(dim, x, y + 1, z, type);
        if (++n % 24 === 0) yield;
      }
      g.built = true;
      g.ext = undefined;
      worldSet(KEY, groves);
      for (const p of onlinePlayers()) if (dist2(p.location, flat(g.cx, g.cz)) < g.r + 90) p.sendMessage(`§d[DBMon] §fThe §d${groveName(g)}§f blossomed nearby! Rare DBMon gather there.`);
    } catch (e) { errorLog(`grove ${g.id}`, e); }
    growing.delete(g.id);
    freeArea(dim, g);
  })());
}

type GroundAt = (dx: number, dz: number) => number | undefined;

/** A round crystal pond: water two deep over calcite and amethyst, a pale rim, lily pads and glowing lanterns. */
function* pond(dim: Dimension, g: Grove, L: Layout, gAt: GroundAt, moonwell: boolean): Generator<void, void, void> {
  const P = L.pond, R = P.r;
  const cells: { dx: number; dz: number; d: number; y: number }[] = [];
  for (let dz = -Math.ceil(R + 2); dz <= R + 2; dz++) for (let dx = -Math.ceil(R + 2); dx <= R + 2; dx++) {
    const d = Math.hypot(dx, dz) / (0.92 + 0.08 * Math.sin(Math.atan2(dz, dx) * 3 + g.seed));
    const y = gAt(P.x + dx, P.z + dz);
    if (d > R + 1.4 || y === undefined) continue;
    const t = typeAt(dim, g.cx + P.x + dx, y, g.cz + P.z + dz);
    if (t !== T.grass && t !== T.soil) continue;                      // never dig into anything but grove moss
    cells.push({ dx, dz, d, y });
  }
  const inner = cells.filter((c) => c.d <= R);
  if (inner.length < R * R) return;                                    // mostly blocked: no pond here
  const level = Math.min(...inner.map((c) => c.y));
  let n = 0;
  for (const c of cells) {
    const x = g.cx + P.x + c.dx, z = g.cz + P.z + c.dz, h = hash(x, z, g.seed + 71);
    for (let k = level + 1; k <= c.y + 1; k++) { const t = typeAt(dim, x, k, z); if (k <= c.y || GROVE_SOFT.test(t) || NATURAL.test(t)) put(dim, x, k, z, T.air, 'any'); }
    if (c.d <= R) {
      const depth = c.d < R - 1.6 ? 2 : 1;
      for (let k = 0; k < depth; k++) put(dim, x, level - k, z, T.water, 'any');
      put(dim, x, level - depth, z, c.d < 1.2 && moonwell ? T.lantern : h < 0.07 ? T.lantern : c.d < R * 0.55 && h < 0.55 ? T.amethyst : T.calcite, 'any');
      if (depth === 2 || moonwell) put(dim, x, level - depth - 1, z, T.calcite, 'any');
      if (h > 0.93 && c.d > 1.5) put(dim, x, level + 1, z, T.lily, 'air');
    } else {
      put(dim, x, level, z, h < 0.6 ? T.calcite : moonwell && h < 0.85 ? T.amethyst : T.grass, 'any');
      if (h > 0.9) put(dim, x, level + 1, z, T.crystal, 'air');
    }
    if (++n % 30 === 0) yield;
  }
  if (moonwell) {
    // the Moonwell: six pale pillars crowned with dream crystals
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3, dx = P.x + Math.round(Math.cos(a) * (R + 2.6)), dz = P.z + Math.round(Math.sin(a) * (R + 2.6));
      const y = gAt(dx, dz);
      if (y === undefined || typeAt(dim, g.cx + dx, y, g.cz + dz) !== T.grass) continue;
      for (let k = 1; k <= 3; k++) put(dim, g.cx + dx, y + k, g.cz + dz, k === 3 ? T.amethyst : T.calcite, 'soft');
      put(dim, g.cx + dx, y + 4, g.cz + dz, T.crystal, 'air');
    }
    yield;
  }
}

/** A leafy ellipsoid; returns nothing. Shell-only (the inside stays hollow) to keep block counts down. */
function* canopy(dim: Dimension, seed: number, cx: number, cy: number, cz: number, rx: number, ry: number, glow: number): Generator<void, void, void> {
  const R = Math.ceil(rx), Y = Math.ceil(ry);
  for (let oy = -Y; oy <= Y; oy++) {
    for (let oz = -R; oz <= R; oz++) for (let ox = -R; ox <= R; ox++) {
      const nrm = (ox / rx) ** 2 + (oy / ry) ** 2 + (oz / rx) ** 2;
      const lim = 1 - hash(cx + ox, cz + oz, seed + oy) * 0.2;
      if (nrm > lim || nrm < lim * 0.42) continue;
      put(dim, cx + ox, cy + oy, cz + oz, nrm > lim * 0.7 && hash(cx + ox, cz + oz, seed + oy + 99) < glow ? T.froglight : T.leaves, 'soft');
    }
    yield;
  }
}

/** One dreamroot tree: 'round' (classic), 'tall' (two tiers) or 'weep' (wide, with long hanging blossoms). */
function* tree(dim: Dimension, g: Grove, t: TreeSpot, by: number, isGrass: (dx: number, dz: number) => boolean): Generator<void, void, void> {
  const x = g.cx + t.x, z = g.cz + t.z, s = g.seed;
  for (let k = 1; k <= t.h; k++) put(dim, x, by + k, z, T.log, 'soft');
  const top = by + t.h;
  const blob = (cy: number, r: number, yMin: number, yMax: number, yk: number) => {
    for (let oy = yMin; oy <= yMax; oy++) for (let oz = -4; oz <= 4; oz++) for (let ox = -4; ox <= 4; ox++) {
      const rr = (oy === yMax ? r * 0.45 : r - (oy < 0 ? 0.6 : 0)) - hash(x + ox, z + oz, s + oy + cy) * 0.7;
      if (Math.hypot(ox, oy * yk, oz) > rr) continue;
      put(dim, x + ox, cy + oy, z + oz, T.leaves, 'soft');
    }
  };
  if (t.kind === 'round') blob(top, 3.2, -2, 3, 1.3);
  else if (t.kind === 'tall') { blob(top - 4, 2.6, -1, 1, 1.4); yield; blob(top, 3.3, -1, 3, 1.25); }
  else blob(top, 3.9, -1, 2, 1.7);
  yield;
  // hanging blossoms under the canopy rim (long strands on weeping trees)
  const rim = t.kind === 'weep' ? [2.4, 3.9] : [2, 3];
  for (let oz = -4; oz <= 4; oz++) for (let ox = -4; ox <= 4; ox++) {
    const d = Math.hypot(ox, oz), h = hash(x + ox, z + oz, s + 9);
    if (d < rim[0] || d > rim[1] || h > (t.kind === 'weep' ? 0.6 : 0.3)) continue;
    let y = top + 1;
    while (y > top - 3 && typeAt(dim, x + ox, y, z + oz) !== T.leaves) y--;
    if (typeAt(dim, x + ox, y, z + oz) !== T.leaves) continue;
    const len = t.kind === 'weep' ? 2 + Math.floor(h * 6) : 1;
    for (let k = 1; k <= len && y - k > by + 1; k++) if (!put(dim, x + ox, y - k, z + oz, T.leaves, 'air')) break;
  }
  // glowcaps at the roots
  for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (hash(x + ox, z + oz, s + 4) < 0.5 && isGrass(t.x + ox, t.z + oz)) put(dim, x + ox, by + 1, z + oz, T.glowcap, 'soft');
  yield;
}

/** The Elder Dreamroot: a flared trunk with roots and a hollow heart facing the shrine, five great branches and a
 *  glowing canopy hung with blossom strands and froglight lanterns. */
function* elderTree(dim: Dimension, g: Grove, ex: number, ez: number, gAt: GroundAt, isGrass: (dx: number, dz: number) => boolean): Generator<void, void, void> {
  const s = g.seed + 500, x0 = g.cx + ex, z0 = g.cz + ez;
  const ys: number[] = [];
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const y = gAt(ex + dx, ez + dz); if (y !== undefined) ys.push(y); }
  if (ys.length < 12) return;
  ys.sort((a, b) => a - b);
  const by = ys[Math.floor(ys.length / 2)];
  const H = 22;
  const trunkR = (k: number) => (k < 8 ? 4.4 - Math.max(0, k) * 0.17 : k < 16 ? 3.05 : 3.05 - (k - 15) * 0.12);
  // trunk: flared at the base, sunk 3 blocks into the ground, with knotted bark ridges
  for (let k = -3; k <= H; k++) {
    const rr = trunkR(k);
    for (let oz = -6; oz <= 6; oz++) for (let ox = -6; ox <= 6; ox++) {
      const d = Math.hypot(ox, oz);
      const knot = k > 0 && d > rr && d <= rr + 1 && hash(x0 + ox, z0 + oz, s + (k >> 2)) < 0.16;
      if (d <= rr || knot) put(dim, x0 + ox, by + k, z0 + oz, T.log, k <= 0 ? 'any' : 'soft');
    }
    if (k % 3 === 0) yield;
  }
  // roots: thick, low, spreading over the moss (none in front of the hollow)
  const fl = Math.hypot(ex, ez) || 1, fx = -ex / fl, fz = -ez / fl;   // facing the shrine
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + hash(i, 1, s) * 0.4, ux = Math.cos(a), uz = Math.sin(a);
    if (ux * fx + uz * fz > 0.55) continue;                            // keep the way to the hollow open
    const len = 7 + Math.floor(hash(i, 2, s) * 5);
    for (let st = 0; st <= len; st++) {
      const h = Math.max(0, Math.round(3.4 - st * 0.42));
      for (const w of st < len * 0.6 ? [0, 1] : [0]) {
        const dx = Math.round(ex + ux * (3.6 + st) - uz * w), dz = Math.round(ez + uz * (3.6 + st) + ux * w);
        const gy = gAt(dx, dz) ?? by;
        for (let y = gy; y <= gy + h; y++) put(dim, g.cx + dx, y, g.cz + dz, T.log, y <= gy ? 'any' : 'soft');
      }
    }
    yield;
  }
  // the hollow heart: an arched alcove facing the shrine with the Dream Core inside. Its floor matches the ground
  // in front (hillsides), and a small forecourt is cleared so it is never buried.
  const px = -fz, pz = fx;
  const hy = Math.max(by, gAt(Math.round(ex + fx * 7), Math.round(ez + fz * 7)) ?? by);
  for (let k = 1; k <= 6; k++) for (let st = 0; st <= 6; st++) for (let w = -1; w <= 1; w++) {
    if (k === 6 && w !== 0) continue;                                // pointed arch
    const hx = Math.round(x0 + fx * st + px * w), hz = Math.round(z0 + fz * st + pz * w);
    if (typeAt(dim, hx, hy + k, hz) === T.log) put(dim, hx, hy + k, hz, T.air, 'any');
  }
  for (let st = 5; st <= 10; st++) for (let w = -2; w <= 2; w++) {
    const hx = Math.round(x0 + fx * st + px * w), hz = Math.round(z0 + fz * st + pz * w);
    for (let y = hy + 1; y <= hy + 4; y++) { const t = typeAt(dim, hx, y, hz); if (t === T.grass || t === T.soil || t === T.log || GROVE_SOFT.test(t) || NATURAL.test(t)) put(dim, hx, y, hz, T.air, 'any'); }
    const t = typeAt(dim, hx, hy, hz);
    if (t === T.soil || t === T.log || t === 'minecraft:air') put(dim, hx, hy, hz, T.grass, 'any');
  }
  put(dim, x0, hy, z0, T.amethyst, 'any');
  put(dim, x0, hy + 1, z0, T.crystal, 'any');
  put(dim, x0, hy + 7, z0, T.froglight, 'any');
  for (const w of [-1, 1]) { put(dim, Math.round(x0 + fx * 2 + px * w), hy + 1, Math.round(z0 + fz * 2 + pz * w), T.glowcap, 'air'); put(dim, Math.round(x0 + px * w), hy + 1, Math.round(z0 + pz * w), T.crystal, 'air'); }
  yield;
  // great branches reaching out under the crown
  const ends: Vector3[] = [];
  for (let i = 0; i < 6; i++) {
    const b = (i / 6) * Math.PI * 2 + hash(i, 3, s) * 0.7, ux = Math.cos(b), uz = Math.sin(b), k0 = H - 11 + i;
    const len = 10 + Math.floor(hash(i, 4, s) * 4);
    let e: Vector3 = { x: x0, y: by + k0, z: z0 };
    for (let st = 0; st <= len; st++) {
      e = { x: Math.round(x0 + ux * (2.5 + st)), y: by + k0 + Math.round(st * 0.55), z: Math.round(z0 + uz * (2.5 + st)) };
      put(dim, e.x, e.y, e.z, T.log, 'soft');
      if (st < len * 0.7) { put(dim, e.x, e.y + 1, e.z, T.log, 'soft'); put(dim, e.x + (Math.abs(uz) > 0.5 ? 1 : 0), e.y, e.z + (Math.abs(uz) > 0.5 ? 0 : 1), T.log, 'soft'); }
    }
    ends.push(e);
    yield;
  }
  // canopy: a crown over the trunk plus a cloud at every branch end, sprinkled with froglight
  yield* canopy(dim, s, x0, by + H + 3, z0, 9.5, 4.6, 0.03);
  for (const e of ends) yield* canopy(dim, s + e.x, e.x, e.y + 2, e.z, 5.6, 3.6, 0.035);
  // hanging blossom strands under the whole canopy, some ending in a lantern
  for (let oz = -18; oz <= 18; oz++) {
    for (let ox = -18; ox <= 18; ox++) {
      const d = Math.hypot(ox, oz), h = hash(x0 + ox, z0 + oz, s + 77);
      if (d > 18 || d < trunkR(14) + 2 || h > 0.12) continue;
      let y = by + H + 4;
      while (y > by + 9 && typeAt(dim, x0 + ox, y, z0 + oz) === T.air) y--;
      if (typeAt(dim, x0 + ox, y, z0 + oz) !== T.leaves) continue;
      const len = 2 + Math.floor(hash(ox, oz, s + 78) * 6);
      for (let k = 1; k <= len; k++) if (!put(dim, x0 + ox, y - k, z0 + oz, k === len && h < 0.03 ? T.froglight : T.leaves, 'air')) break;
    }
    yield;
  }
  // glowcaps, blooms and crystals in a ring around the roots
  for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) {
    const d = Math.hypot(dx, dz), h = hash(x0 + dx, z0 + dz, s + 88);
    if (d < 4 || d > 10 || !isGrass(ex + dx, ez + dz)) continue;
    const t = h < 0.16 ? T.glowcap : h < 0.22 ? T.bloom : h < 0.245 ? T.crystal : '';
    if (t) put(dim, x0 + dx, gAt(ex + dx, ez + dz)! + 1, z0 + dz, t, 'air');
  }
  yield;
}

// ------------------------------------------------------------------------------- atmosphere
const insideOf = new Map<string, string>();             // player id -> grove id ('' = outside)
let pulse = 0;
function cmd(p: Player, c: string) { try { p.runCommand(c); } catch { /* not available */ } }

/** Called every ~1.5 s: grows nearby groves, handles fog/banner on enter/leave and spawns ambience. */
export function groveTick() {
  if (!groves.length) return;
  pulse++;
  const dim = overworld();
  if (pulse === 1) for (const g of groves) if (g.built) freeArea(dim, g);    // drop areas left by an interrupted grow
  const players = onlinePlayers();
  for (const g of groves) {
    if (g.built || growing.has(g.id) || !structuresEnabled()) continue;
    const near = players.some((p) => p.dimension.id === 'minecraft:overworld' && dist2(p.location, flat(g.cx, g.cz)) < g.r + 48);
    if (!near && !areas.has(g.id)) continue;                         // once its area is loading, finish it
    if (loadedAround(dim, g)) grow(dim, g); else loadArea(dim, g);
  }
  for (const p of players) {
    const g = p.dimension.id === 'minecraft:overworld' ? groveAt(p.location, 3) : undefined;
    const now = g?.built ? g.id : '';
    const was = insideOf.get(p.id);
    if (was === undefined) cmd(p, `fog @s remove ${FOG_ID}`);        // fresh session: drop any stale fog
    if (now !== (was ?? '')) {
      if (now && g) {
        cmd(p, `fog @s push dbmon:grove_fog ${FOG_ID}`);
        hudBanner(p, `§d§l${groveName(g)}\n§7Dreamroot Grove - rare DBMon gather here`, 60);
        psound(p, 'chime.amethyst_block', 1, 0.8);
      } else if (was) cmd(p, `fog @s remove ${FOG_ID}`);
    }
    insideOf.set(p.id, now);
    if (!g || !now) continue;
    try {
      const at = p.location;
      p.dimension.spawnParticle('dbmon:grove_mote', at);
      if (pulse % 2 === 0) p.dimension.spawnParticle('dbmon:grove_petal', at);
      if (g.gy !== undefined && pulse % 2 === 1 && dist2(at, flat(g.cx, g.cz)) < 12) p.dimension.spawnParticle('dbmon:grove_shrine', { x: g.cx + 0.5, y: g.gy + 1.2, z: g.cz + 0.5 });
    } catch { /* chunk unloaded */ }
  }
}
export function groveForget(id: string) { insideOf.delete(id); }

/** Admin/testing: regrow a grove (or all of them) completely. */
export function regrowGrove(id: string): boolean {
  const list = id === 'all' ? groves : groves.filter((g) => g.id === id);
  if (!list.length) return false;
  for (const g of list) { g.built = false; g.ext = undefined; grow(overworld(), g); }
  return true;
}

/** World position of the Elder Dreamroot's hollow (Moonwell Grove), once that grove has grown. */
export function elderHollow(): Vector3 | undefined {
  const g = groves[ELDER];
  if (!g?.built || g.gy === undefined) return undefined;
  const L = layout({ ...g, ext: undefined });
  if (!L.elder) return undefined;
  return { x: g.cx + L.elder.x + 0.5, y: g.gy + 1, z: g.cz + L.elder.z + 4.5 };
}
