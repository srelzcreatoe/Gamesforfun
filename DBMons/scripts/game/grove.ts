// Dreamroot Grove: DBMon's small custom biome (no experimental toggles needed).
// A few groves sit at fixed spots around world spawn. Each one is grown the first time a player comes near:
// the ground turns to Dreamroot Moss, pale Dreamroot trees with blossom canopies rise, Glowcaps and Dreamblooms
// sprout, and a crystal shrine marks the centre. Inside a grove players get a pastel haze, drifting petals and
// glowing motes, and wild DBMon there are mostly Lumen / Spirit / Leaf / Gale / Swarm types, rarer and more
// often shiny (see spawn.ts).
import { Dimension, Player, Vector3, BlockVolume, system, world } from '@minecraft/server';
import { worldGet, worldSet } from './store';
import { overworld, onlinePlayers, dist2, errorLog, psound } from './util';
import { allSites, surfaceY, structuresEnabled } from './world';
import { hudBanner } from './hud';

export interface Grove { id: string; cx: number; cz: number; r: number; seed: number; gy?: number; built?: boolean }

const KEY = 'dbm:groves';
/** [distance, angle in degrees] from world spawn; nudged around if a town or gym is in the way. */
const PLAN: [number, number][] = [[170, 125], [470, 230], [760, 25]];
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

export function initGroves() {
  const saved = worldGet<Grove[] | null>(KEY, null);
  if (saved && saved.length) { groves = saved; return; }
  const sp = world.getDefaultSpawnLocation();
  const S = { x: Math.round(sp.x), z: Math.round(sp.z) };
  const sites = allSites();
  groves = PLAN.map(([d, a], i) => {
    let c = polar(S, d, a);
    for (let k = 1; k <= 23 && sites.some((s) => dist2(flat(c.x, c.z), flat(s.cx, s.cz)) < 75); k++) c = polar(S, d, a + 15 * k);
    return { id: `grove_${i}`, cx: c.x, cz: c.z, r: 20, seed: (Math.abs(S.x * 31 + S.z * 17) + i * 977) % 100000 };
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

// ------------------------------------------------------------------------------- growing a grove
const SOIL = /grass_block|dirt|podzol|mycelium|moss_block|(^|:)sand$|red_sand|gravel|snow|clay|(^|:)mud$|(^|:)stone$|andesite$|diorite$|granite$|tuff$|terracotta$/;
const UNDER = /grass_block|dirt|podzol|mycelium|(^|:)sand$|red_sand|gravel|clay|(^|:)mud$/;
const growing = new Set<string>();

/** Edge radius at an angle: a wavy outline between ~65% and 100% of the grove radius. */
function edge(g: Grove, ang: number) {
  const w = 0.5 * Math.sin(ang * 3 + g.seed) + 0.5 * Math.sin(ang * 5 + g.seed * 1.7);
  return g.r * (0.82 + 0.18 * w);
}
function loadedAround(dim: Dimension, g: Grove) {
  const m = g.r + 4;
  try { return [[-m, -m], [m, -m], [-m, m], [m, m], [0, 0]].every(([dx, dz]) => dim.isChunkLoaded({ x: g.cx + dx, y: 64, z: g.cz + dz })); } catch { return false; }
}
function set(dim: Dimension, x: number, y: number, z: number, type: string, onlyAir = true) {
  try {
    const b = dim.getBlock({ x, y, z });
    if (!b || (onlyAir && !b.isAir)) return false;
    b.setType(type);
    return true;
  } catch { return false; }
}

function grow(dim: Dimension, g: Grove) {
  if (growing.has(g.id)) return;
  growing.add(g.id);
  const ground = new Map<number, number>();               // column key -> ground y
  const key = (dx: number, dz: number) => (dx + 64) * 256 + (dz + 64);
  // tree spots: evenly around the centre with some jitter
  const trees: { x: number; z: number; h: number }[] = [];
  const nTrees = 5 + Math.floor(hash(g.cx, g.cz, g.seed) * 2);
  for (let i = 0; i < nTrees; i++) {
    const a = (i / nTrees) * Math.PI * 2 + hash(i, 1, g.seed) * 0.8;
    const d = g.r * (0.38 + hash(i, 2, g.seed) * 0.26);
    trees.push({ x: Math.round(Math.cos(a) * d), z: Math.round(Math.sin(a) * d), h: 5 + Math.floor(hash(i, 3, g.seed) * 3) });
  }
  const nearTree = (dx: number, dz: number) => trees.some((t) => Math.abs(t.x - dx) <= 1 && Math.abs(t.z - dz) <= 1);
  system.runJob((function* () {
    try {
      // 1. ground: moss over natural soil, clear plants/trees above
      for (let dz = -g.r; dz <= g.r; dz++) {
        for (let dx = -g.r; dx <= g.r; dx++) {
          const d = Math.hypot(dx, dz);
          if (d > edge(g, Math.atan2(dz, dx))) continue;
          const x = g.cx + dx, z = g.cz + dz;
          const y = surfaceY(dim, x, z);
          if (y === undefined) continue;
          const b = dim.getBlock({ x, y, z });
          if (!b || b.isLiquid) continue;
          let top = y;
          try { top = dim.getTopmostBlock({ x, z })?.location.y ?? y; } catch { /* */ }
          if (top > y) dim.fillBlocks(new BlockVolume({ x, y: y + 1, z }, { x, y: Math.min(top, y + 24), z }), 'minecraft:air', { ignoreChunkBoundErrors: true });
          if (SOIL.test(b.typeId)) {
            b.setType('dbmon:grove_grass');
            for (let k = 1; k <= 3; k++) { const u = dim.getBlock({ x, y: y - k, z }); if (u && UNDER.test(u.typeId)) u.setType('dbmon:grove_soil'); else break; }
          }
          ground.set(key(dx, dz), y);
        }
        yield;
      }
      // 2. crystal shrine at the centre
      const cy: number[] = [];
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const y = ground.get(key(dx, dz)); if (y !== undefined) cy.push(y); }
      cy.sort((a, b) => a - b);
      const gy = cy.length ? cy[Math.floor(cy.length / 2)] : surfaceY(dim, g.cx, g.cz) ?? 64;
      g.gy = gy;
      for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
        const d = Math.hypot(dx, dz);
        if (d > 5.4) continue;
        const x = g.cx + dx, z = g.cz + dz;
        dim.fillBlocks(new BlockVolume({ x, y: gy + 1, z }, { x, y: gy + 7, z }), 'minecraft:air', { ignoreChunkBoundErrors: true });
        dim.fillBlocks(new BlockVolume({ x, y: gy - 3, z }, { x, y: gy - 1, z }), 'dbmon:grove_soil', { ignoreChunkBoundErrors: true, blockFilter: { includeTypes: ['minecraft:air', 'minecraft:water', 'minecraft:dirt', 'minecraft:grass_block', 'dbmon:grove_grass', 'minecraft:short_grass', 'minecraft:tall_grass'] } });
        dim.getBlock({ x, y: gy, z })?.setType(d <= 1.5 ? 'minecraft:amethyst_block' : d <= 3.5 ? 'minecraft:calcite' : d <= 4.5 ? 'minecraft:amethyst_block' : 'dbmon:grove_grass');
        ground.set(key(dx, dz), gy);
      }
      set(dim, g.cx, gy + 1, g.cz, 'minecraft:amethyst_block');
      set(dim, g.cx, gy + 2, g.cz, 'dbmon:dream_crystal');
      for (const [dx, dz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) set(dim, g.cx + dx, gy + 1, g.cz + dz, 'dbmon:dream_crystal');
      yield;
      // 3. dreamroot trees
      for (const t of trees) {
        const by = ground.get(key(t.x, t.z));
        if (by === undefined) continue;
        const x = g.cx + t.x, z = g.cz + t.z;
        if (dim.getBlock({ x, y: by, z })?.typeId !== 'dbmon:grove_grass') continue;
        for (let k = 1; k <= t.h; k++) set(dim, x, by + k, z, 'dbmon:grove_log', false);
        const top = by + t.h;
        for (let oy = -2; oy <= 3; oy++) {
          for (let oz = -3; oz <= 3; oz++) for (let ox = -3; ox <= 3; ox++) {
            const r = oy === 3 ? 1.3 : 3.2 - (oy < 0 ? 0.6 : 0) - hash(x + ox, z + oz, g.seed + oy) * 0.7;
            if (Math.hypot(ox, oy * 1.3, oz) > r) continue;
            set(dim, x + ox, top + oy, z + oz, 'dbmon:grove_leaves');
          }
          yield;
        }
        // hanging blossoms under the canopy rim
        for (let oz = -3; oz <= 3; oz++) for (let ox = -3; ox <= 3; ox++) {
          const d = Math.hypot(ox, oz);
          if (d < 2 || d > 3 || hash(x + ox, z + oz, g.seed + 9) > 0.3) continue;
          if (dim.getBlock({ x: x + ox, y: top - 2, z: z + oz })?.typeId === 'dbmon:grove_leaves') set(dim, x + ox, top - 3, z + oz, 'dbmon:grove_leaves');
        }
        // glowcaps at the roots
        for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (hash(x + ox, z + oz, g.seed + 4) < 0.5 && dim.getBlock({ x: x + ox, y: by, z: z + oz })?.typeId === 'dbmon:grove_grass') set(dim, x + ox, by + 1, z + oz, 'dbmon:glowcap');
        yield;
      }
      // 4. blooms, glowcaps and the odd crystal on the moss
      let n = 0;
      for (const [k, y] of ground) {
        const dx = Math.floor(k / 256) - 64, dz = (k % 256) - 64;
        if (Math.hypot(dx, dz) < 6 || nearTree(dx, dz)) continue;
        const x = g.cx + dx, z = g.cz + dz;
        const h = hash(x, z, g.seed);
        const type = h < 0.09 ? 'dbmon:grove_bloom' : h < 0.13 ? 'dbmon:glowcap' : h < 0.137 ? 'dbmon:dream_crystal' : '';
        if (!type || dim.getBlock({ x, y, z })?.typeId !== 'dbmon:grove_grass') continue;
        set(dim, x, y + 1, z, type);
        if (++n % 24 === 0) yield;
      }
      g.built = true;
      worldSet(KEY, groves);
      for (const p of onlinePlayers()) if (dist2(p.location, flat(g.cx, g.cz)) < 110) p.sendMessage('§d[DBMon] §fA §dDreamroot Grove§f blossomed nearby! Rare DBMon gather there.');
    } catch (e) { errorLog(`grove ${g.id}`, e); }
    growing.delete(g.id);
  })());
}

// ------------------------------------------------------------------------------- atmosphere
const inside = new Map<string, string>();               // player id -> grove id ('' = outside)
let pulse = 0;
function cmd(p: Player, c: string) { try { p.runCommand(c); } catch { /* not available */ } }

/** Called every ~1.5 s: grows nearby groves, handles fog/banner on enter/leave and spawns ambience. */
export function groveTick() {
  if (!groves.length) return;
  pulse++;
  const dim = overworld();
  const players = onlinePlayers();
  for (const g of groves) {
    if (g.built || !structuresEnabled()) continue;
    if (players.some((p) => p.dimension.id === 'minecraft:overworld' && dist2(p.location, flat(g.cx, g.cz)) < 72) && loadedAround(dim, g)) grow(dim, g);
  }
  for (const p of players) {
    const g = p.dimension.id === 'minecraft:overworld' ? groveAt(p.location, 3) : undefined;
    const now = g?.built ? g.id : '';
    const was = inside.get(p.id);
    if (was === undefined) cmd(p, `fog @s remove ${FOG_ID}`);        // fresh session: drop any stale fog
    if (now !== (was ?? '')) {
      if (now) {
        cmd(p, `fog @s push dbmon:grove_fog ${FOG_ID}`);
        hudBanner(p, '§d§lDreamroot Grove\n§7Rare DBMon gather here', 60);
        psound(p, 'chime.amethyst_block', 1, 0.8);
      } else if (was) cmd(p, `fog @s remove ${FOG_ID}`);
    }
    inside.set(p.id, now);
    if (!g || !now) continue;
    try {
      const at = p.location;
      p.dimension.spawnParticle('dbmon:grove_mote', at);
      if (pulse % 2 === 0) p.dimension.spawnParticle('dbmon:grove_petal', at);
      if (g.gy !== undefined && pulse % 2 === 1 && dist2(at, flat(g.cx, g.cz)) < 12) p.dimension.spawnParticle('dbmon:grove_shrine', { x: g.cx + 0.5, y: g.gy + 1.2, z: g.cz + 0.5 });
    } catch { /* chunk unloaded */ }
  }
}
export function groveForget(id: string) { inside.delete(id); }

/** Admin/testing: regrow a grove (or all of them). */
export function regrowGrove(id: string): boolean {
  const list = id === 'all' ? groves : groves.filter((g) => g.id === id);
  if (!list.length) return false;
  for (const g of list) { g.built = false; grow(overworld(), g); }
  return true;
}
