import {
  BlockPermutation, BlockVolume, Dimension, ItemStack, Player, system, Vector3, world,
} from '@minecraft/server';
import { progress, Progress } from './bus';
import { data, save } from './data';
import { giveReward } from './suits';
import { addXp } from './stats';
import { generateSite, siteInfo, SiteInfo, SiteKind, SITE_NAMES } from './structgen';
import { cmd, particle, pick, psound, safe, sound, takeItem, tell, title, V } from './util';

/**
 * Overworld landmarks. Peter's apartment building and the saga 5 sites appear naturally as you
 * explore (about one structure in every other 288x288 area), and the story makes sure the one it
 * needs exists near you. Each has a loot chest and a backpack to find. Nothing is ever built on top
 * of anything a player made: a site that would cover planks, glass, beds, chests, doors or other
 * crafted blocks is moved or skipped.
 */

/** `done: false` = still being built (or cut short by quitting: it is finished when you come back). */
export interface Site { k: SiteKind; x: number; y: number; z: number; done?: boolean; lift?: number }

interface Store { sites: Site[]; skip: string[] }

const KEY = 'spidey_sites';
let store: Store | undefined;

function db(): Store {
  if (store) return store;
  store = { sites: [], skip: [] };
  try {
    const raw = world.getDynamicProperty(KEY);
    if (typeof raw === 'string') {
      const s = JSON.parse(raw) as Partial<Store>;
      store = { sites: Array.isArray(s.sites) ? s.sites : [], skip: Array.isArray(s.skip) ? s.skip : [] };
    }
  } catch {
    /* fresh */
  }
  return store;
}

function persist() {
  const s = db();
  // keep the skip list bounded (it only saves a few block reads)
  if (s.skip.length > 1500) s.skip.splice(0, s.skip.length - 1500);
  safe(() => world.setDynamicProperty(KEY, JSON.stringify(s)));
}

export function allSites(): Site[] {
  return db().sites;
}

const ow = () => world.getDimension('overworld');

export function siteCenter(s: Site): Vector3 {
  const i = siteInfo(s.k);
  return { x: s.x + i.w / 2, y: s.y + 1, z: s.z + i.d / 2 };
}

export function siteArena(s: Site): Vector3 {
  const a = siteInfo(s.k).arena;
  return { x: s.x + a.x + 0.5, y: s.y + a.y, z: s.z + a.z + 0.5 };
}

export function nearestSite(at: Vector3, kind?: SiteKind, maxDist = 1e9): Site | undefined {
  let best: Site | undefined;
  let bd = maxDist;
  for (const s of db().sites) {
    if (kind && s.k !== kind) continue;
    const d = V.dist(siteCenter(s), at);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

// ------------------------------------------------------------------ building
/** Writes the generator's blocks into the world at an offset; blocks may carry states. */
class WorldStructSink {
  failures = 0;
  constructor(private dim: Dimension, private o: Vector3) {}
  private perm(b: string): BlockPermutation | string {
    const k = b.indexOf('[');
    if (k < 0) return b;
    const id = b.slice(0, k);
    const states: Record<string, string | number | boolean> = {};
    for (const part of b.slice(k + 1, -1).split(',')) {
      const [rk, rv] = part.split('=');
      const key = rk.replace(/"/g, '').trim();
      const v = rv.replace(/"/g, '').trim();
      states[key] = v === 'true' ? true : v === 'false' ? false : /^-?\d+$/.test(v) ? Number(v) : v;
    }
    try {
      return BlockPermutation.resolve(id, states);
    } catch {
      return id;
    }
  }
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), az = Math.min(z0, z1), bz = Math.max(z0, z1);
    const ay = Math.max(-63 - this.o.y, Math.min(y0, y1)), by = Math.min(318 - this.o.y, Math.max(y0, y1));
    if (ay > by) return;
    const b = this.perm(block);
    const dx = bx - ax + 1, dz = bz - az + 1;
    const layers = Math.max(1, Math.floor(32768 / (dx * dz)));
    for (let y = ay; y <= by; y += layers) {
      const yy = Math.min(by, y + layers - 1);
      try {
        this.dim.fillBlocks(new BlockVolume(
          { x: this.o.x + ax, y: this.o.y + y, z: this.o.z + az }, { x: this.o.x + bx, y: this.o.y + yy, z: this.o.z + bz }),
        b, { ignoreChunkBoundErrors: true });
      } catch (e) {
        if (++this.failures < 6) console.warn(`[spidey] site fill ${block} failed: ${e}`);
      }
    }
  }
  set(x: number, y: number, z: number, block: string) {
    const b = this.perm(block);
    const at = { x: this.o.x + x, y: this.o.y + y, z: this.o.z + z };
    try {
      if (typeof b === 'string') this.dim.setBlockType(at, b);
      else this.dim.setBlockPermutation(at, b);
    } catch (e) {
      if (++this.failures < 6) console.warn(`[spidey] site set ${block} failed: ${e}`);
    }
  }
}

/** Crafted blocks: a site never covers these (a base, a village, a ruin someone made). */
const MADE = /cobblestone|stonebrick|stone_bricks|_wall$|trapdoor|button|lever|pressure_plate|redstone|repeater|hopper|farmland|grass_path|dirt_path|hay_block|polished|smooth_stone|scaffolding|enchanting|beacon|shulker|banner|stripped|glazed|flower_pot|frame|jukebox|noteblock|piston|observer|loom|stonecutter|grindstone|cauldron|brewing|end_rod|planks|glass|_bed$|^minecraft:bed|chest|barrel|door|torch|lantern|wool|concrete|_bricks|brick_block|crafting_table|furnace|fence|_slab|stairs|carpet|bookshelf|ladder|rail|sign|terracotta|quartz|bell|anvil|smoker|lectern|composter|campfire/;

function surfaceOf(info: SiteInfo): [number, number, number, number] {
  return info.surface ?? [0, 0, info.w - 1, info.d - 1];
}

function loaded(dim: Dimension, x0: number, z0: number, x1: number, z1: number): boolean {
  for (let x = x0; x <= x1 + 15; x += 16) {
    for (let z = z0; z <= z1 + 15; z += 16) {
      if (!safe(() => dim.isChunkLoaded({ x: Math.min(x, x1), y: 64, z: Math.min(z, z1) }), false)) return false;
    }
  }
  return true;
}

interface Survey { ok: boolean; y: number; why?: string }

/** Somebody's bed or the world spawn is close: leave that place alone. */
function nearHome(x: number, z: number): boolean {
  const ds = safe(() => world.getDefaultSpawnLocation());
  if (ds && Math.hypot(ds.x - x, ds.z - z) < 48) return true;
  return world.getAllPlayers().some((p) => {
    const sp = safe(() => p.getSpawnPoint());
    return !!sp && sp.dimension.id === 'minecraft:overworld' && Math.hypot(sp.x - x, sp.z - z) < 48;
  });
}

/**
 * Checks a spot: dry land, not too steep, nothing player-made in the way. `relaxed` accepts water
 * and slopes (the site gets a foundation), for worlds that have nothing better: never builds.
 */
function survey(dim: Dimension, x: number, z: number, info: SiteInfo, relaxed = false): Survey {
  const [sx0, sz0, sx1, sz1] = surfaceOf(info);
  const pts = [[(sx0 + sx1) / 2, (sz0 + sz1) / 2], [sx0, sz0], [sx1, sz0], [sx0, sz1], [sx1, sz1]];
  const hs: number[] = [];
  for (const [px, pz] of pts) {
    const top = safe(() => dim.getTopmostBlock({ x: x + Math.floor(px), z: z + Math.floor(pz) }));
    if (!top || top.location.y > 300) return { ok: false, y: 0, why: 'unloaded' };
    if (!relaxed && (top.isLiquid || top.typeId.includes('ice'))) return { ok: false, y: 0, why: 'water' };
    let y = top.location.y;
    // stand on the ground, not on the tree tops
    for (let k = 0; k < 24; k++) {
      const b = safe(() => dim.getBlock({ x: top.location.x, y, z: top.location.z }));
      const id = b?.typeId ?? '';
      if (/leaves|log|vine|air|grass$|short_grass|tall_grass|fern|flower|bush|snow_layer|azalea|mangrove_roots/.test(id) || id === '') y--;
      else break;
    }
    hs.push(y);
  }
  const cy = relaxed ? [...hs].sort((a, b) => a - b)[2] : hs[0];
  if (Math.max(...hs) - Math.min(...hs) > (relaxed ? 40 : 10)) return { ok: false, y: cy, why: 'steep' };
  // anything a player built inside the footprint?
  for (let px = sx0; px <= sx1; px += 2) {
    for (let pz = sz0; pz <= sz1; pz += 2) {
      for (let dy = -1; dy <= 13; dy += 2) {
        const id = safe(() => dim.getBlock({ x: x + px, y: cy + dy, z: z + pz }))?.typeId ?? '';
        if (MADE.test(id)) return { ok: false, y: cy, why: 'built' };
      }
    }
  }
  return { ok: true, y: cy };
}

const building = new Set<string>();

/** The world's lowest block is -64: a site with rooms underneath is lifted onto a hill if it must be. */
function liftFor(info: SiteInfo, ground: number): number {
  return Math.max(0, -62 + info.below - ground);
}

function build(dim: Dimension, kind: SiteKind, x: number, ground: number, z: number, then?: (s: Site) => void, redo?: Site) {
  const key = `${kind}@${x},${z}`;
  if (building.has(key)) return;
  building.add(key);
  const info = siteInfo(kind);
  const lift = redo ? redo.lift ?? 0 : liftFor(info, ground);
  const y = redo ? redo.y : ground + lift;
  const site: Site = redo ?? { k: kind, x, y, z, done: false, ...(lift ? { lift } : {}) };
  if (!redo) db().sites.push(site);
  persist();
  system.runJob((function* () {
    const sink = new WorldStructSink(dim, { x, y, z });
    const [sx0, sz0, sx1, sz1] = surfaceOf(info);
    // clear the air space and lay a foundation under the surface
    for (let yy = 1; yy <= info.h; yy += 4) {
      sink.fill(sx0, yy, sz0, sx1, Math.min(info.h, yy + 3), sz1, 'minecraft:air');
      yield;
    }
    // on low ground the whole site stands on a grassy hill you can walk up
    for (let k = 1; k <= lift; k++) {
      sink.fill(sx0 - k, -k, sz0 - k, sx1 + k, -k, sz1 + k, 'minecraft:grass_block');
      if (k % 4 === 0) yield;
    }
    sink.fill(sx0, -3, sz0, sx1, -1, sz1, 'minecraft:stone');
    sink.fill(sx0, 0, sz0, sx1, 0, sz1, 'minecraft:grass_block');
    // over water: footings down to the bed so nothing floats
    for (const [px, pz] of [[sx0, sz0], [sx1 - 1, sz0], [sx0, sz1 - 1], [sx1 - 1, sz1 - 1]]) {
      const under = safe(() => dim.getBlock({ x: x + px, y: y - 4, z: z + pz }));
      if (under?.isLiquid || under?.isAir) sink.fill(px, -18, pz, px + 1, -4, pz + 1, 'minecraft:stone');
    }
    yield;
    // underground parts: a stone shell is made by the generator itself
    for (const _ of generateSite(kind, sink)) yield;
    const loot = stock(dim, site, info);
    site.done = true;
    persist();
    building.delete(key);
    console.warn(`[spidey] built ${kind} at ${x} ${y} ${z} (${sink.failures} failures, ${loot})`);
    then?.(site);
  })());
}

/** A site cut short by quitting the world is finished the next time somebody is close to it. */
function finishSites() {
  if (building.size) return;
  const dim = ow();
  for (const s of db().sites) {
    if (s.done !== false) continue;
    const info = siteInfo(s.k);
    if (!world.getAllPlayers().some((p) => p.dimension.id === dim.id && Math.hypot(p.location.x - s.x, p.location.z - s.z) < 120)) continue;
    if (!loaded(dim, s.x, s.z, s.x + info.w - 1, s.z + info.d - 1)) continue;
    build(dim, s.k, s.x, s.y, s.z, undefined, s);
    return;
  }
}

// ------------------------------------------------------------------ loot
const LOOT: Record<string, [string, number, number][]> = {
  stash: [
    ['spidey:suit_token', 4, 5], ['spidey:cure_kit', 2, 2], ['spidey:spider_dna', 3, 5], ['spidey:web_fluid', 8, 12],
    ['spidey:hormone_suppressant', 1, 1], ['spidey:wheat_cakes', 3, 5], ['minecraft:golden_apple', 1, 2],
    ['minecraft:iron_ingot', 4, 8],
  ],
  site: [
    ['spidey:suit_token', 2, 3], ['spidey:cure_kit', 1, 1], ['spidey:spider_dna', 1, 3], ['spidey:web_fluid', 4, 8],
    ['minecraft:iron_ingot', 3, 7], ['minecraft:gold_ingot', 1, 4], ['minecraft:cooked_beef', 4, 8],
    ['minecraft:ender_pearl', 1, 2], ['minecraft:redstone', 4, 10],
  ],
  tower: [
    ['spidey:goblin_tech', 2, 2], ['spidey:suit_token', 3, 4], ['spidey:cure_kit', 1, 2], ['minecraft:diamond', 1, 3],
    ['minecraft:golden_carrot', 4, 8], ['minecraft:emerald', 2, 5],
  ],
};

function rint(a: number, b: number) {
  return a + Math.floor(Math.random() * (b - a + 1));
}

function fillChest(dim: Dimension, at: Vector3, table: string): boolean {
  const inv = safe(() => dim.getBlock(at)?.getComponent('minecraft:inventory'))?.container;
  if (!inv) return false;
  let slot = 0;
  for (const [id, a, b] of LOOT[table] ?? LOOT.site) {
    const n = rint(a, b);
    if (n <= 0) continue;
    safe(() => inv.setItem(slot, new ItemStack(id, n)));
    slot += rint(1, 3);
    if (slot >= inv.size) break;
  }
  return true;
}

function stock(dim: Dimension, s: Site, info: SiteInfo): string {
  let chests = 0, packs = 0;
  for (const c of info.chests) if (fillChest(dim, { x: s.x + c.pos.x, y: s.y + c.pos.y, z: s.z + c.pos.z }, c.table)) chests++;
  for (const p of info.packs) {
    const at = { x: s.x + p.x, y: s.y + p.y, z: s.z + p.z };
    safe(() => dim.setBlockPermutation(at, BlockPermutation.resolve('minecraft:barrel', { facing_direction: 1 })));
    const inv = safe(() => dim.getBlock(at)?.getComponent('minecraft:inventory'))?.container;
    try {
      if (inv) {
        inv.setItem(4, new ItemStack('spidey:backpack', 1));
        packs++;
      }
    } catch {
      /* not loaded */
    }
  }
  return `chests ${chests}/${info.chests.length}, backpacks ${packs}/${info.packs.length}`;
}

// ------------------------------------------------------------------ natural spawning
const CELL = 288;
const WEIGHTS: [SiteKind, number][] = [
  ['apartment', 0.4], ['trainyard', 0.12], ['quarry', 0.12], ['powerstation', 0.12], ['sewerlab', 0.12], ['tower', 0.12],
];

function hash(x: number, z: number, s: number): number {
  let n = (x * 374761393 + z * 668265263 + s * 1442695041) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function cellPlan(cx: number, cz: number): { kind: SiteKind; x: number; z: number } | undefined {
  if (hash(cx, cz, 1) > 0.5) return undefined;
  let r = hash(cx, cz, 2);
  let kind: SiteKind = 'apartment';
  for (const [k, w] of WEIGHTS) {
    if (r < w) {
      kind = k;
      break;
    }
    r -= w;
  }
  const info = siteInfo(kind);
  const x = cx * CELL + 40 + Math.floor(hash(cx, cz, 3) * (CELL - 80 - info.w));
  const z = cz * CELL + 40 + Math.floor(hash(cx, cz, 4) * (CELL - 80 - info.d));
  return { kind, x, z };
}

function tooClose(x: number, z: number, minD: number): boolean {
  return db().sites.some((s) => Math.hypot(s.x - x, s.z - z) < minD);
}

function tryNatural(p: Player) {
  const dim = p.dimension;
  const cx0 = Math.floor(p.location.x / CELL), cz0 = Math.floor(p.location.z / CELL);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const cx = cx0 + dx, cz = cz0 + dz;
      const key = `${cx},${cz}`;
      if (db().skip.includes(key)) continue;
      const plan = cellPlan(cx, cz);
      if (!plan) {
        db().skip.push(key);
        continue;
      }
      const info = siteInfo(plan.kind);
      const c = { x: plan.x + info.w / 2, z: plan.z + info.d / 2 };
      const dist = Math.hypot(c.x - p.location.x, c.z - p.location.z);
      // close enough to be loaded, far enough that nobody is standing in it
      if (dist > 100 || dist < Math.max(info.w, info.d) / 2 + 14) continue;
      if (Math.hypot(plan.x, plan.z) < 96) {
        db().skip.push(key); // never right at world spawn
        continue;
      }
      if (db().sites.some((s) => s.x === plan.x && s.z === plan.z) || tooClose(plan.x, plan.z, 100)) {
        db().skip.push(key);
        continue;
      }
      if (!loaded(dim, plan.x, plan.z, plan.x + info.w - 1, plan.z + info.d - 1)) continue;
      const sv = survey(dim, plan.x, plan.z, info);
      db().skip.push(key);
      if (!sv.ok || nearHome(plan.x, plan.z)) {
        persist();
        continue;
      }
      build(dim, plan.kind, plan.x, sv.y, plan.z);
      return;
    }
  }
}

// ------------------------------------------------------------------ story sites on demand
interface Pending { kind: SiteKind; pid: string; tries: number; seen: number; cand?: { x: number; z: number; area: string; since: number } }
const pendingSites = new Map<SiteKind, Pending>();
const scanAgain = new Map<SiteKind, number>();
let areaN = 0;

/** The story needs a site of this kind: use one within 900 blocks, or build one 70-110 blocks ahead. */
export function ensureSite(p: Player, kind: SiteKind): Site | undefined {
  const have = nearestSite(p.location, kind, 900);
  if (have) return have;
  if (!pendingSites.has(kind) && system.currentTick >= (scanAgain.get(kind) ?? 0)) {
    pendingSites.set(kind, { kind, pid: p.id, tries: 0, seen: system.currentTick });
    tell(p, `§bSpider-OS:§f scanning for the ${SITE_NAMES[kind]}...`);
  }
  return undefined;
}

function tickPending() {
  const dim = ow();
  for (const pd of pendingSites.values()) {
    const p = world.getAllPlayers().find((x) => x.id === pd.pid && x.dimension.id === 'minecraft:overworld');
    if (!p) {
      // whoever asked left (or went to another dimension): free the slot for the next player
      if (system.currentTick - pd.seen > 600) {
        if (pd.cand) cmd(dim, `tickingarea remove ${pd.cand.area}`);
        pendingSites.delete(pd.kind);
      }
      continue;
    }
    pd.seen = system.currentTick;
    const info = siteInfo(pd.kind);
    if (!pd.cand) {
      if (pd.tries++ > 26) {
        // everything around is somebody's build: wait a minute before the next scan
        pendingSites.delete(pd.kind);
        scanAgain.set(pd.kind, system.currentTick + 1200);
        tell(p, `§7Spider-OS found no free ground for the ${SITE_NAMES[pd.kind]}. §fHead away from your builds: it scans again in a minute.`);
        continue;
      }
      const look = p.getViewDirection();
      const yaw = Math.atan2(look.z, look.x) + (Math.random() - 0.5) * 2.2;
      const r = 70 + Math.random() * (40 + pd.tries * 3);
      const x = Math.floor(p.location.x + Math.cos(yaw) * r - info.w / 2);
      const z = Math.floor(p.location.z + Math.sin(yaw) * r - info.d / 2);
      if (tooClose(x, z, 80) || nearHome(x, z)) continue;
      const area = `spidey_site_${areaN++ % 4}`;
      cmd(dim, `tickingarea remove ${area}`);
      cmd(dim, `tickingarea add ${x - 16} 64 ${z - 16} ${x + info.w + 15} 64 ${z + info.d + 15} ${area} true`);
      pd.cand = { x, z, area, since: system.currentTick };
      continue;
    }
    const c = pd.cand;
    const ready = loaded(dim, c.x, c.z, c.x + info.w - 1, c.z + info.d - 1);
    if (!ready && system.currentTick - c.since < 400) continue;
    // the first tries want dry, open land; after that water and slopes are fine too
    const sv = ready ? survey(dim, c.x, c.z, info, pd.tries > 9) : { ok: false, y: 0, why: 'unloaded' };
    if (!sv.ok) {
      cmd(dim, `tickingarea remove ${c.area}`);
      pd.cand = undefined;
      continue;
    }
    pendingSites.delete(pd.kind);
    build(dim, pd.kind, c.x, sv.y, c.z, (s) => {
      system.runTimeout(() => cmd(dim, `tickingarea remove ${c.area}`), 40);
      const c2 = siteCenter(s);
      for (const pl of world.getAllPlayers()) {
        if (pl.dimension.id !== 'minecraft:overworld') continue;
        tell(pl, `§bSpider-OS:§f found the §e${SITE_NAMES[s.k]}§f, ${Math.round(V.dist(pl.location, c2))} blocks ${dirWord(pl, c2)}. ` +
          '§7Follow the ➤ on the sidebar.');
      }
    });
  }
}

// ------------------------------------------------------------------ the story hook
/** Saga objectives that point at a site: the site kind and what reaching it reports. */
const OBJ_SITE: Record<string, SiteKind> = {
  site_apartment: 'apartment', cure_doc_ock: 'trainyard', cure_sandman: 'quarry', cure_electro: 'powerstation',
  cure_lizard: 'sewerlab', cure_goblin: 'tower',
};

export function siteForObjective(kind: string): SiteKind | undefined {
  return OBJ_SITE[kind];
}

/** Where the current objective wants you to go (the sidebar arrow). */
export function navTarget(p: Player, objKind: string | undefined): { name: string; at: Vector3 } | undefined {
  if (!objKind) return undefined;
  const k = OBJ_SITE[objKind];
  if (!k || p.dimension.id !== 'minecraft:overworld') return undefined;
  const s = nearestSite(p.location, k, 2000);
  if (!s) return undefined;
  return { name: SITE_NAMES[k], at: k === 'apartment' ? siteCenter(s) : siteArena(s) };
}

export function dirWord(p: Player, at: Vector3): string {
  const a = Math.atan2(at.z - p.location.z, at.x - p.location.x) * 180 / Math.PI;
  const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return names[((Math.round(a / 45) % 8) + 8) % 8];
}

type VillainSpawner = (p: Player, type: string, at: Vector3, site: string) => void;
let spawnVillain: VillainSpawner | undefined;
let currentObjKind: (p: Player) => string | undefined = () => undefined;

/** story.ts wires these in (avoids an import cycle). */
export function hookLandmarks(objKind: (p: Player) => string | undefined, spawner: VillainSpawner) {
  currentObjKind = objKind;
  spawnVillain = spawner;
}

const lastSpawn = new Map<string, number>();

function storyTick(p: Player) {
  const ok = currentObjKind(p);
  if (!ok) return;
  const k = OBJ_SITE[ok];
  if (!k || p.dimension.id !== 'minecraft:overworld') return;
  const s = nearestSite(p.location, k, 900) ?? ensureSite(p, k);
  if (!s) return;
  if (k === 'apartment') {
    if (V.dist(p.location, siteCenter(s)) < 18) progress(p, 'site_apartment' as Progress);
    return;
  }
  const arena = siteArena(s);
  if (V.dist(p.location, arena) > 34) return;
  const info = siteInfo(k);
  const there = safe(() => ow().getEntities({ type: info.villain, location: arena, maxDistance: 96 }), []) ?? [];
  if (there.length) return;
  const key = `${k}@${s.x},${s.z}`;
  if (system.currentTick - (lastSpawn.get(key) ?? -9999) < 200) return;
  lastSpawn.set(key, system.currentTick);
  spawnVillain?.(p, info.villain, arena, SITE_NAMES[k]);
}

// ------------------------------------------------------------------ backpacks
const PACK_LORE = [
  'A crumpled photo booth strip: two teenagers pulling faces, one wearing a lab badge.',
  'A notebook full of web-fluid formulas. Half are crossed out. One is circled three times.',
  'A camera with a cracked lens. The last photo is a blurry red-and-blue shape on a rooftop.',
  'A science fair ribbon, second place, and a note: "next year, first."',
  'A pizza delivery cap with a hole burned through the top.',
  'Mechanical web-shooter blueprints, drawn on the back of a library card.',
  'A tiny jar of homemade adhesive. It is still sticky after all these years.',
  'A ticket stub from a school dance, with "sorry I left early" written on the back.',
  'A spare mask, hand-stitched, with uneven eyes.',
  'A watch that is stuck at the moment two universes touched.',
];

export function openBackpack(p: Player) {
  if (!takeItem(p, 'spidey:backpack', 1)) return;
  const d = data(p);
  const n = (d.packs ?? 0) + 1;
  d.packs = n;
  save(p);
  psound(p, 'random.chestopen', 1, 1.2);
  particle(p.dimension, 'spidey:gold', p.location);
  giveReward(p, 'spidey:suit_token', 1 + (n % 3 === 0 ? 1 : 0));
  giveReward(p, pick(['spidey:spider_dna', 'spidey:web_fluid', 'spidey:wheat_cakes']), 2);
  addXp(p, 60, 'Backpack');
  title(p, `§6§lBACKPACK ${n}`, '§7Something from another life', 60);
  tell(p, `§6Backpack ${n}:§f ${PACK_LORE[(n - 1) % PACK_LORE.length]} §7(+Suit Token, +60 XP)`);
  progress(p, 'backpack' as Progress);
}

// ------------------------------------------------------------------ the tick
const lastNatural = new Map<string, number>();

export function tickLandmarks() {
  const t = system.currentTick;
  if (t % 20 === 0) safe(tickPending);
  if (t % 100 === 0) safe(finishSites);
  for (const p of world.getAllPlayers()) {
    if (p.dimension.id !== 'minecraft:overworld') continue;
    try {
      if (t % 20 === 0) storyTick(p);
      if (t - (lastNatural.get(p.id) ?? 0) >= 60 && data(p).settings.landmarks !== false) {
        lastNatural.set(p.id, t);
        if (!building.size) tryNatural(p);
      }
    } catch (e) {
      console.warn(`[spidey] landmarks: ${e}`);
    }
  }
}

/** Debug: build a site right in front of you (waits for the ground there to load). */
export function buildHere(p: Player, kind: SiteKind) {
  const info = siteInfo(kind);
  const look = p.getViewDirection();
  const x = Math.floor(p.location.x + look.x * (info.w / 2 + 8) - info.w / 2);
  const z = Math.floor(p.location.z + look.z * (info.d / 2 + 8) - info.d / 2);
  const dim = p.dimension;
  const area = `spidey_site_${areaN++ % 4}`;
  cmd(dim, `tickingarea remove ${area}`);
  cmd(dim, `tickingarea add ${x} 64 ${z} ${x + info.w - 1} 64 ${z + info.d - 1} ${area} true`);
  let tries = 0;
  const job = system.runInterval(() => {
    tries++;
    if (!loaded(dim, x, z, x + info.w - 1, z + info.d - 1) && tries < 30) return;
    system.clearRun(job);
    const sv = survey(dim, x, z, { ...info, surface: [Math.floor(info.w / 2), Math.floor(info.d / 2), Math.floor(info.w / 2), Math.floor(info.d / 2)] });
    if (sv.why === 'unloaded') {
      cmd(dim, `tickingarea remove ${area}`);
      tell(p, '§cThat ground never loaded. Try again.');
      return;
    }
    build(dim, kind, x, sv.y, z, () => {
      system.runTimeout(() => cmd(dim, `tickingarea remove ${area}`), 40);
      if (p.isValid) tell(p, `§aBuilt the ${SITE_NAMES[kind]}.`);
    });
    sound(dim, 'spidey.chapter', p.location, 1, 1);
  }, 10);
}

/** Debug: forget every site record (the blocks stay). */
export function clearSites() {
  store = { sites: [], skip: [] };
  persist();
}
