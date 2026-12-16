// World structures: Professor's lab + DBMon Centers + 8 themed gyms + the DBMon League (4 Elite halls + Champion hall).
// Sites are placed around the world spawn at fixed distances/angles and built lazily (fillBlocks over a few ticks)
// the first time a player comes near and the chunks are loaded. NPCs are (re)spawned by the same tick.
import { Dimension, Vector3, system, world, BlockVolume, Entity, BlockPermutation, ItemStack, type Player } from '@minecraft/server';
import LEAGUE from '../../data/league.json';
import NPC_IDS from '../../build/gen/npcs.json';
import { worldGet, worldSet } from './store';
import { overworld, onlinePlayers, dist2, errorLog, isValid } from './util';

export type SiteKind = 'lab' | 'center' | 'gym' | 'elite' | 'champion' | 'outpost' | 'house' | 'mart';
export interface Site {
  id: string; kind: SiteKind; cx: number; cz: number;
  fx: number; fz: number;               // unit cardinal vector pointing out of the front door
  W: number; D: number; H: number; theme: string;
  gy?: number;                           // ground level once built
  built?: boolean;
  npcs: { id: string; role: string; name: string; at: [number, number, number]; wander?: boolean }[];
  index?: number;                        // gym / elite index
  skip?: boolean;                        // a house whose spot turned out unsuitable (water, slope...): never built
  fixGy?: number;                        // rebuild at this ground level (a flooded town building is lifted out of the water)
}

interface Theme { wall: string; trim: string; floor: string; accent: string; glass: string; roof: string }
const THEMES: Record<string, Theme> = {
  leaf: { wall: 'minecraft:mud_bricks', trim: 'minecraft:oak_log', floor: 'minecraft:moss_block', accent: 'minecraft:verdant_froglight', glass: 'minecraft:lime_stained_glass', roof: 'minecraft:green_concrete' },
  aqua: { wall: 'minecraft:prismarine_bricks', trim: 'minecraft:dark_prismarine', floor: 'minecraft:light_blue_concrete', accent: 'minecraft:sea_lantern', glass: 'minecraft:light_blue_stained_glass', roof: 'minecraft:blue_concrete' },
  volt: { wall: 'minecraft:gray_concrete', trim: 'minecraft:yellow_concrete', floor: 'minecraft:black_concrete', accent: 'minecraft:ochre_froglight', glass: 'minecraft:yellow_stained_glass', roof: 'minecraft:yellow_concrete' },
  brawl: { wall: 'minecraft:spruce_planks', trim: 'minecraft:red_concrete', floor: 'minecraft:oak_planks', accent: 'minecraft:glowstone', glass: 'minecraft:red_stained_glass', roof: 'minecraft:red_concrete' },
  toxic: { wall: 'minecraft:purpur_block', trim: 'minecraft:purple_concrete', floor: 'minecraft:magenta_terracotta', accent: 'minecraft:pearlescent_froglight', glass: 'minecraft:purple_stained_glass', roof: 'minecraft:purple_concrete' },
  frost: { wall: 'minecraft:packed_ice', trim: 'minecraft:blue_ice', floor: 'minecraft:snow', accent: 'minecraft:sea_lantern', glass: 'minecraft:white_stained_glass', roof: 'minecraft:white_concrete' },
  shade: { wall: 'minecraft:polished_blackstone_bricks', trim: 'minecraft:crying_obsidian', floor: 'minecraft:black_concrete', accent: 'minecraft:pearlescent_froglight', glass: 'minecraft:black_stained_glass', roof: 'minecraft:black_concrete' },
  terra: { wall: 'minecraft:cut_sandstone', trim: 'minecraft:orange_terracotta', floor: 'minecraft:smooth_sandstone', accent: 'minecraft:glowstone', glass: 'minecraft:orange_stained_glass', roof: 'minecraft:orange_terracotta' },
  metal: { wall: 'minecraft:light_gray_concrete', trim: 'minecraft:iron_block', floor: 'minecraft:smooth_stone', accent: 'minecraft:sea_lantern', glass: 'minecraft:light_gray_stained_glass', roof: 'minecraft:gray_concrete' },
  spirit: { wall: 'minecraft:white_concrete', trim: 'minecraft:pink_concrete', floor: 'minecraft:quartz_block', accent: 'minecraft:pearlescent_froglight', glass: 'minecraft:pink_stained_glass', roof: 'minecraft:pink_concrete' },
  gale: { wall: 'minecraft:white_terracotta', trim: 'minecraft:cyan_concrete', floor: 'minecraft:light_blue_terracotta', accent: 'minecraft:sea_lantern', glass: 'minecraft:cyan_stained_glass', roof: 'minecraft:cyan_concrete' },
  wyrm: { wall: 'minecraft:deepslate_tiles', trim: 'minecraft:gold_block', floor: 'minecraft:blue_concrete', accent: 'minecraft:shroomlight', glass: 'minecraft:blue_stained_glass', roof: 'minecraft:blue_concrete' },
  lumen: { wall: 'minecraft:smooth_quartz', trim: 'minecraft:gold_block', floor: 'minecraft:quartz_block', accent: 'minecraft:glowstone', glass: 'minecraft:yellow_stained_glass', roof: 'minecraft:white_concrete' },
  center: { wall: 'minecraft:white_concrete', trim: 'minecraft:red_concrete', floor: 'minecraft:smooth_stone', accent: 'minecraft:sea_lantern', glass: 'minecraft:glass', roof: 'minecraft:red_concrete' },
  mart: { wall: 'minecraft:white_concrete', trim: 'minecraft:blue_concrete', floor: 'minecraft:smooth_stone', accent: 'minecraft:sea_lantern', glass: 'minecraft:glass', roof: 'minecraft:blue_concrete' },
  lab: { wall: 'minecraft:white_concrete', trim: 'minecraft:light_blue_concrete', floor: 'minecraft:birch_planks', accent: 'minecraft:sea_lantern', glass: 'minecraft:glass', roof: 'minecraft:blue_concrete' },
};

export const NPC_SKIN = (id: string) => Math.max(0, (NPC_IDS as string[]).indexOf(id));

const SITES_KEY = 'dbm:sites';
let sites: Site[] = [];
let enabled = true;

function cardinalToward(from: { x: number; z: number }, to: { x: number; z: number }) {
  const dx = to.x - from.x, dz = to.z - from.z;
  if (Math.abs(dx) > Math.abs(dz)) return { fx: Math.sign(dx) || 1, fz: 0 };
  return { fx: 0, fz: Math.sign(dz) || 1 };
}
const polar = (o: { x: number; z: number }, d: number, angDeg: number) => {
  const a = (angDeg * Math.PI) / 180;
  return { x: Math.round(o.x + Math.sin(a) * d), z: Math.round(o.z - Math.cos(a) * d) };
};

function gymSite(id: string, kind: SiteKind, c: { x: number; z: number }, face: { x: number; z: number }, theme: string, npc: string, role: string, name: string, index: number, big = false): Site {
  const W = big ? 21 : 17, D = big ? 29 : 25;
  return { id, kind, cx: c.x, cz: c.z, ...cardinalToward(c, face), W, D, H: big ? 11 : 9, theme, index, npcs: [{ id: npc, role, name, at: [(W - 1) / 2, 2, D - 3] }] };
}
function centerSite(id: string, c: { x: number; z: number }, face: { x: number; z: number }): Site {
  return { id, kind: 'center', cx: c.x, cz: c.z, ...cardinalToward(c, face), W: 11, D: 11, H: 6, theme: 'center', npcs: [{ id: 'medic', role: 'medic', name: 'Medic Mira', at: [3, 1, 8] }, { id: 'clerk', role: 'clerk', name: 'Clerk Otto', at: [7, 1, 8] }] };
}

/** Compute (once per world) where everything goes, relative to world spawn. */
export function initSites() {
  const saved = worldGet<Site[] | null>(SITES_KEY, null);
  enabled = worldGet<boolean>('dbm:structures', true);
  decorDone = worldGet<boolean>(DECOR_KEY, false);
  const sp = world.getDefaultSpawnLocation();
  const S = { x: Math.round(sp.x), z: Math.round(sp.z) };
  if (saved && saved.length) {
    sites = saved;
    // worlds from before the story update get the Team Hollow Outpost added
    if (!sites.some((s) => s.id === 'outpost')) { sites.push(outpostSite(S)); saveSites(); }
    sites.push(...loadHouses());
    // worlds from before the town update get the little town around the lab
    if (!sites.some((s) => s.id.startsWith('th'))) { sites.push(...townHouses(S)); saveSites(); }
    // worlds from before the neighbourhood update get the Mart, three more cottages and the new streets
    if (!sites.some((s) => s.id === 'mart_0')) {
      sites.push(...townExtras(S));
      // town cottages skipped for being on wet ground are now built (lifted onto a foundation)
      for (const h of sites) if (h.id.startsWith('th') && h.skip) { h.skip = false; h.built = false; }
      saveSites();
      decorDone = false;
      worldSet(DECOR_KEY, false);
    }
    return;
  }
  const list: Site[] = [];
  const labC = { x: S.x + 14, z: S.z + 4 };
  list.push({ id: 'lab', kind: 'lab', cx: labC.x, cz: labC.z, ...cardinalToward(labC, S), W: 13, D: 11, H: 6, theme: 'lab', npcs: [
    { id: 'professor', role: 'professor', name: 'Professor Ada Quill', at: [6, 1, 7] },
    { id: 'town_0', role: 'townsfolk', name: 'Townsfolk Lily', at: [6, 1, -4], wander: true },
    { id: 'town_1', role: 'townsfolk', name: 'Townsfolk Bert', at: [2, 1, -6], wander: true },
  ] });
  list.push(centerSite('center_0', { x: S.x - 14, z: S.z + 4 }, S));
  LEAGUE.gyms.forEach((g, i) => {
    const c = polar(S, g.dist, g.angle);
    list.push(gymSite(`gym_${i}`, 'gym', c, S, g.type, g.npc, 'leader', g.leader, i));
    const toS = { x: S.x - c.x, z: S.z - c.z };
    const l = Math.hypot(toS.x, toS.z) || 1;
    const cc = { x: Math.round(c.x + (toS.x / l) * 26 + (toS.z / l) * 14), z: Math.round(c.z + (toS.z / l) * 26 - (toS.x / l) * 14) };
    list.push(centerSite(`center_${i + 1}`, cc, S));
  });
  // League: a plaza with a DBMon Center at the front, four Elite halls in an arc and the Champion hall at the back
  const L = polar(S, LEAGUE.leagueDist, LEAGUE.leagueAngle);
  const back = { x: L.x - S.x, z: L.z - S.z };
  const bl = Math.hypot(back.x, back.z) || 1;
  const bx = back.x / bl, bz = back.z / bl;      // away from spawn
  const rx = -bz, rz = bx;                       // to the right
  const at = (along: number, side: number) => ({ x: Math.round(L.x + bx * along + rx * side), z: Math.round(L.z + bz * along + rz * side) });
  list.push(centerSite('center_league', at(-30, 0), S));
  LEAGUE.elite.forEach((e, i) => {
    const pos = at([0, 22, 22, 0][i], [-48, -24, 24, 48][i]);
    list.push(gymSite(`elite_${i}`, 'elite', pos, at(-30, 0), e.type, e.npc, 'elite', e.name, i));
  });
  list.push(gymSite('champion', 'champion', at(46, 0), at(-30, 0), 'lumen', 'champion', 'champion', LEAGUE.champion.name, 0, true));
  list.push(outpostSite(S));
  list.push(...townHouses(S));
  list.push(...townExtras(S));
  sites = list;
  saveSites();
}

/** Team Hollow's camp (story chapter 8): far out between the frost and shade gyms. */
function outpostSite(S: { x: number; z: number }): Site {
  const c = polar(S, 1000, 222);
  return { id: 'outpost', kind: 'outpost', cx: c.x, cz: c.z, ...cardinalToward(c, S), W: 31, D: 31, H: 10, theme: 'shade', npcs: [] };
}
export function outpostLocal(lx: number, lz: number): Vector3 | undefined { const s = siteById('outpost'); return s ? spot(s, lx, 1, lz) : undefined; }

/** Sites are saved in two properties: the fixed ones, and houses in a compact list (there can be many). */
const HOUSES_KEY = 'dbm:houses';
type HouseRec = [string, number, number, number, number, number, number, number]; // id, cx, cz, fx, fz, variant, gy, flags (1 built, 2 skip)
function saveSites() {
  worldSet(SITES_KEY, sites.filter((s) => s.kind !== 'house'));
  const recs: HouseRec[] = sites.filter((s) => s.kind === 'house').slice(-700).map((s) => [s.id, s.cx, s.cz, s.fx, s.fz, HOUSE_VARIANTS.indexOf(s.theme), s.gy ?? -999, (s.built ? 1 : 0) | (s.skip ? 2 : 0)]);
  worldSet(HOUSES_KEY, recs);
}
function loadHouses(): Site[] {
  return worldGet<HouseRec[]>(HOUSES_KEY, []).map(([id, cx, cz, fx, fz, v, gy, fl]) => ({
    ...houseSite(id, { x: cx, z: cz }, HOUSE_VARIANTS[v] ?? 'oak'), fx, fz, gy: gy === -999 ? undefined : gy, built: !!(fl & 1), skip: !!(fl & 2),
  }));
}

export const allSites = () => sites;
export const siteById = (id: string) => sites.find((s) => s.id === id);
export function setStructures(on: boolean) { enabled = on; worldSet('dbm:structures', on); }
export const structuresEnabled = () => enabled;

/** Local (x along width, y up from floor, z depth from the front door) -> world. */
export function local(s: Site, lx: number, ly: number, lz: number): Vector3 {
  const dx = -s.fx, dz = -s.fz;         // depth direction (into the building)
  const rx = -dz, rz = dx;              // width direction
  const u = lx - (s.W - 1) / 2, w = lz - (s.D - 1) / 2;
  return { x: s.cx + u * rx + w * dx, y: (s.gy ?? 64) + ly, z: s.cz + u * rz + w * dz };
}
/** Center of the block at integer local coords (for placing entities). */
export function spot(s: Site, lx: number, ly: number, lz: number): Vector3 { const p = local(s, lx, ly, lz); return { x: p.x + 0.5, y: p.y, z: p.z + 0.5 }; }
export const frontOf = (s: Site) => spot(s, (s.W - 1) / 2, 1, -3);

export function gymLocation(i: number): Vector3 { const s = siteById(`gym_${i}`); return s ? frontOf(s) : { x: 0, y: 64, z: 0 }; }
export function leagueLocation(): Vector3 { const s = siteById('center_league'); return s ? frontOf(s) : { x: 0, y: 64, z: 0 }; }
/** World spawn with a usable height (the default spawn's Y is 32767 until a spawn point is set). */
function spawnPoint(): Vector3 { const sp = world.getDefaultSpawnLocation(); return { x: sp.x, y: sp.y > 320 ? 64 : sp.y, z: sp.z }; }
export function labLocation(): Vector3 { const s = siteById('lab'); return s ? frontOf(s) : spawnPoint(); }
/** A safe place to send a trainer home to: the ground in front of the lab (or at spawn). `high` = ground unknown,
 *  so it is a point up in the air and the caller should add slow falling. */
export function safeHome(): Vector3 & { high?: boolean } {
  const l = labLocation();
  const x = Math.floor(l.x), z = Math.floor(l.z);
  try {
    const t = overworld().getTopmostBlock({ x, z });
    if (t) return { x, y: t.location.y, z };
  } catch { /* chunk not loaded */ }
  return { x, y: 160, z, high: true };
}

/** Arena positions for a battle inside a gym-type site. */
export function arenaOf(s: Site) {
  const mid = (s.W - 1) / 2;
  return {
    player: spot(s, mid, 1, 4),
    myPos: spot(s, mid, 1, 8),
    foePos: spot(s, mid, 1, s.D - 9),
    npc: spot(s, mid, 2, s.D - 3),
  };
}

// ------------------------------------------------------------------------------- terrain probing
const NOT_GROUND = /(leaves|log|_wood|vine|short_grass|tall_grass|fern|flower|bush|snow_layer|mushroom|bamboo|sapling|cactus|sugar_cane|kelp|seagrass|coral|azalea|dripleaf|carpet|pumpkin|melon|dandelion|poppy|tulip|orchid|allium|bluet|daisy|cornflower|lily|rose|peony|lilac|torchflower|pitcher|web|hanging_roots|spore|glow_lichen|sweet_berry|pink_petals)/;
export function surfaceY(dim: Dimension, x: number, z: number): number | undefined {
  let b;
  try { b = dim.getTopmostBlock({ x, z }); } catch { return undefined; }
  if (!b) return undefined;
  let y = b.location.y;
  for (let i = 0; i < 40; i++) {
    const c = dim.getBlock({ x, y, z });
    if (!c) return undefined;
    if (c.isLiquid) return y;                          // build on the water surface (foundation goes down)
    if (!c.isAir && !NOT_GROUND.test(c.typeId)) return y;
    y--;
  }
  return y;
}

function areaLoaded(dim: Dimension, s: Site) {
  const pts = [local(s, -3, 0, -5), local(s, s.W + 2, 0, -5), local(s, -3, 0, s.D + 2), local(s, s.W + 2, 0, s.D + 2)];
  try { return pts.every((p) => dim.isChunkLoaded({ x: p.x, y: 64, z: p.z })); } catch { return false; }
}

/** Highest water surface on and around a site (a ring `m` blocks wide around its plaza), or undefined if dry. */
function waterTopNear(dim: Dimension, s: Site, m = 4): number | undefined {
  const z0 = s.kind === 'lab' ? -12 : -5;
  let top: number | undefined;
  for (let lx = -2 - m; lx <= s.W + 1 + m; lx++) for (let lz = z0 - m; lz <= s.D + 1 + m; lz++) {
    const p = local({ ...s, gy: 0 }, lx, 0, lz);
    const x = Math.floor(p.x), z = Math.floor(p.z);
    const y = surfaceY(dim, x, z);
    if (y === undefined) continue;
    try { const b = dim.getBlock({ x, y, z }); if (b?.isLiquid && b.typeId.includes('water')) top = Math.max(top ?? -999, y); } catch { /* unloaded */ }
  }
  return top;
}
/** Town sites stand on dry land: the floor goes at least one block above any water on or around them. */
const LIFTED: SiteKind[] = ['lab', 'center', 'mart', 'gym', 'elite', 'champion'];
const lifted = (s: Site) => LIFTED.includes(s.kind) || s.id.startsWith('th');

function groundFor(dim: Dimension, s: Site): number | undefined {
  const ys: number[] = [];
  for (const [lx, lz] of [[0, 0], [s.W - 1, 0], [0, s.D - 1], [s.W - 1, s.D - 1], [(s.W - 1) / 2, (s.D - 1) / 2], [(s.W - 1) / 2, -3], [0, (s.D - 1) / 2], [s.W - 1, (s.D - 1) / 2]]) {
    const p = local({ ...s, gy: 0 }, lx, 0, lz);
    const y = surfaceY(dim, Math.floor(p.x), Math.floor(p.z));
    if (y !== undefined) ys.push(y);
  }
  if (ys.length < 5) return undefined;
  ys.sort((a, b) => a - b);
  return Math.max(-50, Math.min(250, ys[Math.floor(ys.length / 2)]));
}

// ------------------------------------------------------------------------------- building
type Op = [number, number, number, number, number, number, string, (1 | undefined)?];
/** Fill only where there is air, water or a plant: foundations and banks never cut into real terrain. */
const SOFT = ['minecraft:air', 'minecraft:water', 'minecraft:flowing_water', 'minecraft:short_grass', 'minecraft:tall_grass', 'minecraft:fern', 'minecraft:large_fern',
  'minecraft:seagrass', 'minecraft:tall_seagrass', 'minecraft:kelp', 'minecraft:waterlily', 'minecraft:vine', 'minecraft:dead_bush', 'minecraft:snow_layer', 'minecraft:deadbush'];
function soft(ops: Op[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: string) { ops.push([x0, y0, z0, x1, y1, z1, b, 1]); }
/** A raised site sits on a stone foundation that goes down into the ground, with stepped grassy banks around it. */
function groundworks(s: Site): Op[] {
  const ops: Op[] = [];
  const z0 = s.kind === 'lab' ? -12 : -5, x0 = -2, x1 = s.W + 1, z1 = s.D + 1;
  soft(ops, x0, -14, z0, x1, -1, z1, s.kind === 'house' ? 'minecraft:dirt' : 'minecraft:stone_bricks');
  for (let r = 6; r >= 1; r--) {
    soft(ops, x0 - r, -14, z0 - r, x1 + r, -r - 1, z1 + r, 'minecraft:dirt');
    soft(ops, x0 - r, -r, z0 - r, x1 + r, -r, z1 + r, s.theme === 'desert' ? 'minecraft:sand' : 'minecraft:grass_block');
  }
  return ops;
}
function box(ops: Op[], x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: string) { ops.push([x0, y0, z0, x1, y1, z1, b]); }
function walls(ops: Op[], W: number, D: number, y0: number, y1: number, b: string) {
  box(ops, 0, y0, 0, W - 1, y1, 0, b); box(ops, 0, y0, D - 1, W - 1, y1, D - 1, b);
  box(ops, 0, y0, 0, 0, y1, D - 1, b); box(ops, W - 1, y0, 0, W - 1, y1, D - 1, b);
}

function commonShell(s: Site, t: Theme): Op[] {
  const { W, D, H } = s;
  const ops: Op[] = [];
  box(ops, -2, 1, -5, W + 1, H + 6, D + 1, 'minecraft:air');            // clear
  box(ops, -2, -6, -5, W + 1, -1, D + 1, 'minecraft:stone_bricks');     // foundation
  box(ops, -2, 0, -5, W + 1, 0, D + 1, 'minecraft:polished_andesite');  // plaza
  box(ops, -2, 0, -5, W + 1, 0, -5, 'minecraft:grass_block');
  box(ops, 0, 0, 0, W - 1, 0, D - 1, t.floor);                          // floor
  walls(ops, W, D, 1, H, t.wall);
  for (const [x, z] of [[0, 0], [W - 1, 0], [0, D - 1], [W - 1, D - 1]]) box(ops, x, 0, z, x, H + 1, z, t.trim); // corner pillars
  box(ops, 0, H, 0, W - 1, H, 0, t.trim); box(ops, 0, H, D - 1, W - 1, H, D - 1, t.trim);
  box(ops, 0, H, 0, 0, H, D - 1, t.trim); box(ops, W - 1, H, 0, W - 1, H, D - 1, t.trim);
  box(ops, 0, H + 1, 0, W - 1, H + 1, D - 1, t.roof);                   // roof
  box(ops, 1, H + 2, 1, W - 2, H + 2, D - 2, t.roof);
  box(ops, 3, H + 2, 3, W - 4, H + 2, D - 4, t.glass);                   // skylight
  // windows on the side walls
  for (let z = 3; z < D - 2; z += 4) { box(ops, 0, 3, z, 0, 4, z + 1, t.glass); box(ops, W - 1, 3, z, W - 1, 4, z + 1, t.glass); }
  // door + frame
  const mid = (W - 1) / 2;
  box(ops, mid - 2, 1, 0, mid + 2, 4, 0, t.trim);
  box(ops, mid - 1, 1, 0, mid + 1, 3, 0, 'minecraft:air');
  box(ops, mid - 1, 0, -4, mid + 1, 0, -1, t.trim);                     // path
  // ceiling lights
  for (let x = 2; x < W - 2; x += 4) for (let z = 2; z < D - 2; z += 4) box(ops, x, H, z, x, H, z, t.accent);
  return ops;
}

function gymOps(s: Site): Op[] {
  const t = THEMES[s.theme] ?? THEMES.metal;
  const ops = commonShell(s, t);
  const { W, D } = s;
  const mid = (W - 1) / 2;
  // arena outline
  box(ops, 3, 0, 6, W - 4, 0, 6, 'dbmon:league_tile'); box(ops, 3, 0, D - 7, W - 4, 0, D - 7, 'dbmon:league_tile');
  box(ops, 3, 0, 6, 3, 0, D - 7, 'dbmon:league_tile'); box(ops, W - 4, 0, 6, W - 4, 0, D - 7, 'dbmon:league_tile');
  box(ops, 4, 0, Math.floor(D / 2), W - 5, 0, Math.floor(D / 2), 'dbmon:league_tile');
  box(ops, mid - 1, 0, Math.floor(D / 2) - 1, mid + 1, 0, Math.floor(D / 2) + 1, t.accent);
  // leader dais
  box(ops, mid - 3, 1, D - 5, mid + 3, 1, D - 2, t.trim);
  box(ops, mid - 2, 1, D - 4, mid + 2, 1, D - 2, t.floor);
  // pillars with lights along the sides
  for (let z = 6; z < D - 4; z += 6) { box(ops, 1, 1, z, 1, s.H - 1, z, t.trim); box(ops, W - 2, 1, z, W - 2, s.H - 1, z, t.trim); box(ops, 1, 4, z, 1, 4, z, t.accent); box(ops, W - 2, 4, z, W - 2, 4, z, t.accent); }
  // lobby: healing station + emblem over the door
  box(ops, 1, 1, 2, 1, 1, 2, 'dbmon:healing_station');
  box(ops, W - 2, 1, 2, W - 2, 1, 2, 'dbmon:pc_terminal');
  box(ops, mid - 1, 6, -1, mid + 1, 7, -1, t.accent);
  box(ops, mid, 5, -1, mid, 8, -1, t.trim);
  // lanterns at the entrance
  box(ops, mid - 3, 1, -2, mid - 3, 2, -2, t.trim); box(ops, mid + 3, 1, -2, mid + 3, 2, -2, t.trim);
  box(ops, mid - 3, 3, -2, mid - 3, 3, -2, t.accent); box(ops, mid + 3, 3, -2, mid + 3, 3, -2, t.accent);
  if (s.kind === 'champion') {
    box(ops, mid - 4, 1, D - 6, mid + 4, 1, D - 6, 'minecraft:gold_block');
    box(ops, 2, 1, 6, 2, 3, 6, 'minecraft:gold_block'); box(ops, W - 3, 1, 6, W - 3, 3, 6, 'minecraft:gold_block');
  }
  return ops;
}

function centerOps(s: Site): Op[] {
  const t = THEMES.center;
  const ops = commonShell(s, t);
  const { W, D } = s;
  const mid = (W - 1) / 2;
  box(ops, 1, 2, 0, W - 2, 2, 0, t.trim);                                // red stripe
  box(ops, mid - 1, 1, 0, mid + 1, 3, 0, 'minecraft:air');
  box(ops, 1, 1, 7, W - 2, 1, 7, 'minecraft:smooth_quartz');              // counter
  box(ops, mid, 1, 7, mid, 1, 7, 'dbmon:healing_station');
  box(ops, 1, 1, 2, 1, 1, 2, 'dbmon:pc_terminal');
  box(ops, W - 2, 1, 2, W - 2, 1, 2, 'dbmon:pc_terminal');
  box(ops, 1, 1, 4, 2, 1, 5, 'minecraft:red_wool');                      // waiting couch
  box(ops, W - 3, 1, 4, W - 2, 1, 5, 'minecraft:red_wool');
  box(ops, 2, 0, 2, W - 3, 0, 5, 'minecraft:white_concrete');
  box(ops, mid - 1, s.H + 3, mid - 1, mid + 1, s.H + 3, mid + 1, 'minecraft:red_concrete'); // roof sign
  box(ops, mid, s.H + 4, mid, mid, s.H + 4, mid, 'minecraft:white_concrete');
  return ops;
}

function martOps(s: Site): Op[] {
  const t = THEMES.mart;
  const ops = commonShell(s, t);
  const { W, D } = s;
  const mid = (W - 1) / 2;
  box(ops, 1, 2, 0, W - 2, 2, 0, t.trim);                                // blue stripe
  box(ops, mid - 1, 1, 0, mid + 1, 3, 0, 'minecraft:air');
  box(ops, 1, 1, D - 3, W - 2, 1, D - 3, 'minecraft:smooth_quartz');      // counter
  box(ops, mid - 1, 2, D - 3, mid - 1, 2, D - 3, 'minecraft:flower_pot');
  for (const x of [1, W - 2]) { box(ops, x, 1, 2, x, 3, D - 5, 'minecraft:barrel'); }   // stocked shelves
  box(ops, 3, 1, 3, 3, 2, 5, 'minecraft:bookshelf'); box(ops, W - 4, 1, 3, W - 4, 2, 5, 'minecraft:bookshelf');
  box(ops, 2, 0, 1, W - 3, 0, D - 4, 'minecraft:light_blue_concrete');
  box(ops, mid - 1, s.H + 3, mid - 1, mid + 1, s.H + 3, mid + 1, 'minecraft:blue_concrete'); // roof sign
  box(ops, mid, s.H + 4, mid, mid, s.H + 4, mid, 'minecraft:white_concrete');
  return ops;
}

function labOps(s: Site): Op[] {
  const t = THEMES.lab;
  const ops = commonShell(s, t);
  const { W, D } = s;
  const mid = (W - 1) / 2;
  box(ops, 1, 1, D - 2, W - 2, 3, D - 2, 'minecraft:bookshelf');
  box(ops, mid - 2, 1, 5, mid + 2, 1, 5, 'minecraft:smooth_quartz');      // starter table
  box(ops, 1, 1, 8, 1, 1, 8, 'dbmon:healing_station');
  box(ops, W - 2, 1, 8, W - 2, 1, 8, 'dbmon:pc_terminal');
  box(ops, 1, 1, 3, 2, 1, 3, 'minecraft:light_blue_concrete');
  box(ops, W - 3, 1, 3, W - 2, 1, 3, 'minecraft:light_blue_concrete');
  // town plaza in front of the lab
  box(ops, -2, 0, -12, s.W + 1, 0, -5, 'minecraft:polished_andesite');
  box(ops, mid - 1, 0, -9, mid + 1, 0, -7, 'minecraft:sea_lantern');
  return ops;
}

function outpostOps(s: Site): Op[] {
  const { W, D } = s;
  const mid = (W - 1) / 2;
  const ops: Op[] = [];
  box(ops, -2, 1, -5, W + 1, 12, D + 1, 'minecraft:air');
  box(ops, -2, -4, -5, W + 1, -1, D + 1, 'minecraft:dirt');
  box(ops, -2, 0, -5, W + 1, 0, D + 1, 'minecraft:coarse_dirt');
  box(ops, 2, 0, 2, W - 3, 0, D - 3, 'minecraft:podzol');
  // perimeter fence with a gate gap, soul lanterns on posts
  walls(ops, W, D, 1, 1, 'minecraft:dark_oak_fence');
  box(ops, mid - 2, 1, 0, mid + 2, 1, 0, 'minecraft:air');
  for (let x = 0; x < W; x += 6) { box(ops, x, 2, 0, x, 2, 0, 'minecraft:soul_lantern'); box(ops, x, 2, D - 1, x, 2, D - 1, 'minecraft:soul_lantern'); }
  for (let z = 6; z < D; z += 6) { box(ops, 0, 2, z, 0, 2, z, 'minecraft:soul_lantern'); box(ops, W - 1, 2, z, W - 1, 2, z, 'minecraft:soul_lantern'); }
  // gate posts with purple banners of wool
  for (const x of [mid - 3, mid + 3]) { box(ops, x, 1, -1, x, 5, -1, 'minecraft:dark_oak_log'); box(ops, x, 3, -2, x, 5, -2, 'minecraft:purple_wool'); box(ops, x, 6, -1, x, 6, -1, 'minecraft:soul_lantern'); }
  box(ops, mid - 3, 6, -1, mid + 3, 6, -1, 'minecraft:dark_oak_planks');
  box(ops, mid - 1, 5, -1, mid + 1, 5, -1, 'minecraft:crying_obsidian');
  // paths
  box(ops, mid - 1, 0, -4, mid + 1, 0, D - 4, 'minecraft:polished_blackstone_bricks');
  box(ops, 3, 0, mid + 3, W - 4, 0, mid + 3, 'minecraft:polished_blackstone_bricks');
  // corner watchtowers
  for (const [x, z] of [[2, 2], [W - 3, 2], [2, D - 3], [W - 3, D - 3]]) {
    box(ops, x, 1, z, x, 5, z, 'minecraft:dark_oak_log');
    box(ops, x - 1, 6, z - 1, x + 1, 6, z + 1, 'minecraft:dark_oak_planks');
    box(ops, x, 7, z, x, 7, z, 'minecraft:soul_lantern');
  }
  // A-frame tents (purple/black canvas)
  const tent = (x0: number, z0: number) => {
    box(ops, x0, 1, z0, x0, 1, z0 + 5, 'minecraft:purple_wool'); box(ops, x0 + 4, 1, z0, x0 + 4, 1, z0 + 5, 'minecraft:purple_wool');
    box(ops, x0 + 1, 2, z0, x0 + 1, 2, z0 + 5, 'minecraft:purple_wool'); box(ops, x0 + 3, 2, z0, x0 + 3, 2, z0 + 5, 'minecraft:purple_wool');
    box(ops, x0 + 2, 3, z0, x0 + 2, 3, z0 + 5, 'minecraft:black_wool');
    box(ops, x0 + 1, 1, z0 + 5, x0 + 3, 1, z0 + 5, 'minecraft:black_wool');
    box(ops, x0 + 2, 2, z0 + 5, x0 + 2, 2, z0 + 5, 'minecraft:black_wool');
    box(ops, x0 + 1, 0, z0 + 1, x0 + 3, 0, z0 + 4, 'minecraft:purple_carpet');
  };
  tent(4, 5); tent(W - 9, 5); tent(4, D - 11); tent(W - 9, D - 11);
  // supply crates
  for (const [x, z] of [[10, 4], [11, 4], [10, 5], [W - 12, 4], [W - 11, D - 5], [9, D - 5]]) box(ops, x, 1, z, x, 1, z, 'minecraft:barrel');
  box(ops, 11, 2, 4, 11, 2, 4, 'minecraft:barrel');
  // the Dream Siphon: a dark tower with a crying-obsidian core and harvested crystals
  const tz = mid + 6;
  box(ops, mid - 3, 1, tz - 3, mid + 3, 1, tz + 3, 'minecraft:polished_blackstone_bricks');
  box(ops, mid - 2, 2, tz - 2, mid + 2, 2, tz + 2, 'minecraft:polished_blackstone');
  box(ops, mid - 1, 3, tz - 1, mid + 1, 7, tz + 1, 'minecraft:polished_blackstone');
  box(ops, mid, 3, tz, mid, 9, tz, 'minecraft:crying_obsidian');
  box(ops, mid - 1, 5, tz - 1, mid + 1, 5, tz + 1, 'minecraft:purple_stained_glass');
  box(ops, mid, 5, tz, mid, 5, tz, 'minecraft:crying_obsidian');
  box(ops, mid - 1, 8, tz - 1, mid + 1, 8, tz + 1, 'minecraft:amethyst_block');
  box(ops, mid, 10, tz, mid, 10, tz, 'minecraft:end_rod');
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { box(ops, mid + dx, 2, tz + dz, mid + dx, 2, tz + dz, 'minecraft:amethyst_block'); box(ops, mid + dx, 3, tz + dz, mid + dx, 3, tz + dz, 'dbmon:dream_crystal'); }
  box(ops, mid - 2, 1, tz - 4, mid + 2, 1, tz - 4, 'minecraft:polished_blackstone_stairs');
  return ops;
}

const building = new Set<string>();

function buildSite(dim: Dimension, s: Site) {
  if (building.has(s.id) || s.skip) return;
  if (s.kind === 'house') {
    const ok = houseSpotOk(dim, s);
    if (ok === undefined) return;                         // not loaded yet: try again later
    if (!ok) { s.skip = true; s.built = true; saveSites(); return; }
  }
  let gy = s.fixGy ?? groundFor(dim, s);
  if (gy === undefined) return;
  if (lifted(s)) {
    if (!areaLoaded(dim, s)) return;
    const wet = waterTopNear(dim, s, 8);
    if (wet !== undefined && wet >= gy) gy = Math.min(gy + 8, wet + 1);
  }
  s.gy = gy;
  delete s.fixGy;
  building.add(s.id);
  const ops = s.kind === 'center' ? centerOps(s) : s.kind === 'mart' ? martOps(s) : s.kind === 'lab' ? labOps(s) : s.kind === 'outpost' ? outpostOps(s) : s.kind === 'house' ? houseOps(s) : gymOps(s);
  if (lifted(s)) ops.unshift(...groundworks(s));
  // the lab has a bigger plaza: clear above it too
  if (s.kind === 'lab') ops.unshift([-2, 1, -12, s.W + 1, 6, -5, 'minecraft:air'], [-2, -3, -12, s.W + 1, -1, -5, 'minecraft:stone_bricks']);
  let failed = 0;
  system.runJob((function* () {
    for (const [x0, y0, z0, x1, y1, z1, b, sf] of ops) {
      try { dim.fillBlocks(new BlockVolume(local(s, x0, y0, z0), local(s, x1, y1, z1)), b.includes('[') || b.includes('|') ? perm(b, s) : b, sf ? { ignoreChunkBoundErrors: true, blockFilter: { includeTypes: SOFT } } : { ignoreChunkBoundErrors: true }); }
      catch (e) { if (failed++ < 3) errorLog(`build ${s.id} ${b}`, e); }
      yield;
    }
    s.built = true;
    building.delete(s.id);
    saveSites();
    if (s.kind === 'house') fillHouseChest(dim, s);
    // anyone standing in the footprint (a rebuilt, lifted building) is put back on top of the new floor
    for (const pl of onlinePlayers()) {
      const a = local({ ...s }, -2, 0, -12), b2 = local({ ...s }, s.W + 1, 0, s.D + 1);
      const l = pl.location;
      if (l.x >= Math.min(a.x, b2.x) && l.x <= Math.max(a.x, b2.x) + 1 && l.z >= Math.min(a.z, b2.z) && l.z <= Math.max(a.z, b2.z) + 1 && l.y < gy + 1 && l.y > gy - 12)
        try { pl.teleport({ x: l.x, y: gy + 1, z: l.z }); } catch { /* */ }
    }
    spawnSiteNpcs(dim, s);
    if (s.kind !== 'house') for (const p of onlinePlayers()) if (dist2(p.location, { x: s.cx, y: 0, z: s.cz }) < 96) p.sendMessage(`§7[DBMon] §f${siteTitle(s)}§7 appeared nearby!`);
  })());
}

export function siteTitle(s: Site): string {
  if (s.kind === 'lab') return "Professor Quill's Lab";
  if (s.kind === 'center') return 'DBMon Center';
  if (s.kind === 'mart') return 'DBMon Mart';
  if (s.kind === 'gym') return LEAGUE.gyms[s.index ?? 0].gym;
  if (s.kind === 'elite') return `Elite Hall of ${LEAGUE.elite[s.index ?? 0].name}`;
  if (s.kind === 'outpost') return 'Team Hollow Outpost';
  if (s.kind === 'house') return 'Cottage';
  return 'Champion Hall';
}

// ------------------------------------------------------------------------------- NPCs
export interface NpcInfo { id: string; role: string; site: string; name: string }
export function npcInfo(e: Entity): NpcInfo | undefined {
  try { const r = e.getDynamicProperty('dbm:npc'); return typeof r === 'string' ? JSON.parse(r) : undefined; } catch { return undefined; }
}

export function spawnNpc(dim: Dimension, at: Vector3, info: NpcInfo, face?: Vector3, wander = false): Entity | undefined {
  try {
    const e = dim.spawnEntity('dbmon:npc', at);
    e.setProperty('dbmon:skin', NPC_SKIN(info.id));
    e.nameTag = info.name;
    e.addTag('dbm_npc');
    e.addTag(`dbm_npcid:${info.site}:${info.id}`);
    e.setDynamicProperty('dbm:npc', JSON.stringify(info));
    e.triggerEvent(wander ? 'dbmon:wander' : 'dbmon:still');
    if (face) e.teleport(at, { facingLocation: face });
    return e;
  } catch (err) { errorLog('spawnNpc', err); return undefined; }
}

function spawnSiteNpcs(dim: Dimension, s: Site) {
  for (const n of s.npcs) {
    const at = spot(s, n.at[0], n.at[1], n.at[2]);
    const exists = dim.getEntities({ type: 'dbmon:npc', tags: [`dbm_npcid:${s.id}:${n.id}`], location: at, maxDistance: 48 });
    if (exists.length) {
      for (const extra of exists.slice(1)) try { extra.remove(); } catch { /* */ }
      if (!n.wander && dist2(exists[0].location, at) > 2.25) try { exists[0].teleport(at); } catch { /* */ }
      else if (exists[0].location.y < at.y - 0.5) try { exists[0].teleport({ ...exists[0].location, y: at.y }); } catch { /* */ }
      continue;
    }
    spawnNpc(dim, at, { id: n.id, role: n.role, site: s.id, name: n.name }, spot(s, (s.W - 1) / 2, 1, -2), n.wander);
  }
  if (s.kind === 'lab') {
    // three display capsules on the starter table
    const tbl = [spot(s, (s.W - 1) / 2 - 1, 2, 5), spot(s, (s.W - 1) / 2, 2, 5), spot(s, (s.W - 1) / 2 + 1, 2, 5)];
    if (!dim.getEntities({ type: 'dbmon:capsule_display', location: tbl[1], maxDistance: 3 }).length) {
      for (const p of tbl) try { const c = dim.spawnEntity('dbmon:capsule_display', p); c.addTag('dbm_lab_capsule'); } catch { /* */ }
    }
  }
}


// ------------------------------------------------------------------------------- houses & the town
// Cottages: a little town around the lab, plus houses dotted around the world as players explore. A house
// is only built on a spot that is dry (no ocean, river or lava anywhere on or around it), flat (no
// mountain edges or cliffs) and not inside a dense forest. Each has a working door, furniture, a resident
// and a chest of useful loot.
export const HOUSE_VARIANTS = ['oak', 'spruce', 'birch', 'desert', 'snowy'];
interface HouseStyle { wall: string; frame: string; base: string; floor: string; roofStair: string; roofBlock: string; door: string; window: string; flat?: boolean }
const HOUSE_STYLE: Record<string, HouseStyle> = {
  oak: { wall: 'minecraft:oak_planks', frame: 'minecraft:oak_log', base: 'minecraft:cobblestone', floor: 'minecraft:spruce_planks', roofStair: 'minecraft:dark_oak_stairs', roofBlock: 'minecraft:dark_oak_planks', door: 'minecraft:wooden_door', window: 'minecraft:glass_pane' },
  spruce: { wall: 'minecraft:spruce_planks', frame: 'minecraft:stripped_spruce_log', base: 'minecraft:stone_bricks', floor: 'minecraft:oak_planks', roofStair: 'minecraft:deepslate_tile_stairs', roofBlock: 'minecraft:deepslate_tiles', door: 'minecraft:spruce_door', window: 'minecraft:glass_pane' },
  birch: { wall: 'minecraft:birch_planks', frame: 'minecraft:birch_log', base: 'minecraft:mossy_cobblestone', floor: 'minecraft:oak_planks', roofStair: 'minecraft:brick_stairs', roofBlock: 'minecraft:brick_block', door: 'minecraft:birch_door', window: 'minecraft:glass_pane' },
  desert: { wall: 'minecraft:smooth_sandstone', frame: 'minecraft:cut_sandstone', base: 'minecraft:sandstone', floor: 'minecraft:orange_terracotta', roofStair: 'minecraft:smooth_sandstone_stairs', roofBlock: 'minecraft:cut_sandstone', door: 'minecraft:jungle_door', window: 'minecraft:glass_pane', flat: true },
  snowy: { wall: 'minecraft:spruce_planks', frame: 'minecraft:spruce_log', base: 'minecraft:cobblestone', floor: 'minecraft:spruce_planks', roofStair: 'minecraft:spruce_stairs', roofBlock: 'minecraft:spruce_planks', door: 'minecraft:spruce_door', window: 'minecraft:glass_pane' },
};
const RESIDENTS = ['Mae', 'Tobin', 'Greta', 'Arlo', 'Nell', 'Rowan', 'Ivy', 'Corwin', 'Dot', 'Hollis', 'Juniper', 'Basil', 'Wren', 'Edda', 'Fitz', 'Odette'];
const hashStr = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

function houseSite(id: string, c: { x: number; z: number }, variant: string, face?: { x: number; z: number }): Site {
  const h = hashStr(id);
  const dir = [[1, 0], [-1, 0], [0, 1], [0, -1]][h % 4];
  const f = face ? cardinalToward(c, face) : { fx: dir[0], fz: dir[1] };
  return { id, kind: 'house', cx: c.x, cz: c.z, ...f, W: 9, D: 8, H: 4, theme: variant,
    npcs: [{ id: `town_${h % 4}`, role: 'resident', name: `${RESIDENTS[(h >>> 3) % RESIDENTS.length]}`, at: [2, 1, 5] }] };
}

/** The little town: two short rows of cottages facing the street through spawn, between the lab and the Center. */
function townHouses(S: { x: number; z: number }): Site[] {
  const spots: [number, number][] = [[-12, -21], [3, -21], [18, -21], [-6, 29], [10, 29]];
  return spots.map(([dx, dz], i) => houseSite(`th${i}`, { x: S.x + dx, z: S.z + dz }, ['oak', 'birch', 'spruce', 'birch', 'oak'][i], { x: S.x + dx, z: S.z }));
}

/** The neighbourhood grows: a DBMon Mart on the south street and three more cottages at the ends of the streets. */
function townExtras(S: { x: number; z: number }): Site[] {
  const mc = { x: S.x - 24, z: S.z + 30 };
  const mart: Site = { id: 'mart_0', kind: 'mart', cx: mc.x, cz: mc.z, ...cardinalToward(mc, { x: mc.x, z: S.z }), W: 11, D: 9, H: 5, theme: 'mart',
    npcs: [{ id: 'clerk', role: 'clerk', name: 'Clerk Pia', at: [5, 1, 7] }] };
  const more: [number, number, string][] = [[26, 29, 'spruce'], [-27, -21, 'spruce'], [33, -21, 'birch']];
  return [mart, ...more.map(([dx, dz, v], i) => houseSite(`th${5 + i}`, { x: S.x + dx, z: S.z + dz }, v, { x: S.x + dx, z: S.z }))];
}

/** true = good spot, false = unsuitable, undefined = not loaded yet. Every column of the house and its yard is
 *  checked (dry, flat, not a forest), then a ring further out (no cliff, ravine or mountain side next to it).
 *  Columns inside another site (a neighbour's house in the town, the lab...) are ignored. */
function houseSpotOk(dim: Dimension, s: Site): boolean | undefined {
  if (!areaLoaded(dim, s)) return undefined;
  const others = sites.filter((o) => o !== s && !o.skip && Math.abs(o.cx - s.cx) < 60 && Math.abs(o.cz - s.cz) < 60);
  const inOther = (x: number, z: number) => others.some((o) => { const h = Math.max(o.W, o.D) / 2 + 2; return Math.abs(x - o.cx) <= h && Math.abs(z - o.cz) <= h; });
  const ys: number[] = [];
  let trees = 0, n = 0;
  for (let lx = -3; lx <= s.W + 2; lx++) for (let lz = -6; lz <= s.D + 2; lz++) {
    const p = local({ ...s, gy: 0 }, lx, 0, lz);
    const x = Math.floor(p.x), z = Math.floor(p.z);
    if (inOther(x, z)) continue;
    let top;
    try { top = dim.getTopmostBlock({ x, z }); } catch { return undefined; }
    if (!top) return undefined;
    const id = top.typeId;
    const town = s.id.startsWith('th');
    if (/lava/.test(id)) return false;
    if (!town && (top.isLiquid || /water|ice|kelp|seagrass|bubble/.test(id))) return false;
    if (/leaves|log/.test(id)) trees++;
    const y = surfaceY(dim, x, z);
    if (y === undefined) return undefined;
    // the ground itself must be dry, too (no shallow water under lily pads or plants)
    try { const g = dim.getBlock({ x, y, z }); if (!g) return undefined; if (!town && (g.isLiquid || g.typeId.includes('water'))) return false; } catch { return undefined; }
    ys.push(y); n++;
  }
  if (n < 40) return false;
  const spread = Math.max(...ys) - Math.min(...ys);
  if (spread > (s.id.startsWith('th') ? 6 : 2) || (!s.id.startsWith('th') && trees / n > 0.22)) return false;
  const med = [...ys].sort((a, b) => a - b)[Math.floor(ys.length / 2)];
  for (let lx = -9; lx <= s.W + 8; lx++) for (let lz = -12; lz <= s.D + 8; lz++) {
    if (lx >= -3 && lx <= s.W + 2 && lz >= -6 && lz <= s.D + 2) continue;    // inside: already checked
    const p = local({ ...s, gy: 0 }, lx, 0, lz);
    const x = Math.floor(p.x), z = Math.floor(p.z);
    if (inOther(x, z)) continue;
    let y;
    try { if (!dim.isChunkLoaded({ x, y: 64, z })) return undefined; y = surfaceY(dim, x, z); } catch { return undefined; }
    if (y === undefined) return undefined;
    if (Math.abs(y - med) > (s.id.startsWith('th') ? 9 : 5)) return false;
  }
  return true;
}

/** Block string with states, e.g. "minecraft:oak_stairs[dir=+x]": directions are local and turned to the site's facing. */
function perm(spec: string, s: Site): BlockPermutation | string {
  if (spec.includes('|')) {
    for (const alt of spec.split('|')) { const r = perm(alt, s); if (typeof r !== 'string') return r; try { return BlockPermutation.resolve(r); } catch { /* next */ } }
    return spec.split('|')[0];
  }
  const m = /^([^[]+)\[(.*)\]$/.exec(spec);
  if (!m) return spec;
  const id = m[1];
  const st: Record<string, string> = Object.fromEntries(m[2].split(',').map((kv) => kv.split('=') as [string, string]));
  // local axis -> world direction: +z local goes into the house (= -front), +x local is the width axis
  const dx = -s.fx, dz = -s.fz, rx = -dz, rz = dx;
  const world = (d: string): [number, number] => d === '+x' ? [rx, rz] : d === '-x' ? [-rx, -rz] : d === '+z' ? [dx, dz] : [-dx, -dz];
  const card = (v: [number, number]) => (v[0] > 0 ? 'east' : v[0] < 0 ? 'west' : v[1] > 0 ? 'south' : 'north');
  const tries: Record<string, string | number | boolean>[] = [];
  if (st.dir) {
    const c = card(world(st.dir));
    if (id.includes('stairs')) tries.push({ weirdo_direction: { east: 0, west: 1, south: 2, north: 3 }[c] as number, upside_down_bit: st.up === '1' });
    else if (id.includes('door')) {
      const upper = st.half === 'upper';
      tries.push({ 'minecraft:cardinal_direction': c, upper_block_bit: upper, open_bit: false, door_hinge_bit: false });
      tries.push({ direction: { east: 0, south: 1, west: 2, north: 3 }[c] as number, upper_block_bit: upper, open_bit: false, door_hinge_bit: false });
      tries.push({ upper_block_bit: upper });
    } else tries.push({ 'minecraft:cardinal_direction': c });
  }
  if (st.hanging) tries.push({ hanging: st.hanging === '1' });
  for (const t of tries) { try { return BlockPermutation.resolve(id, t); } catch { /* next */ } }
  try { return BlockPermutation.resolve(id); } catch { return id; }
}

function houseOps(s: Site): Op[] {
  const t = HOUSE_STYLE[s.theme] ?? HOUSE_STYLE.oak;
  const { W, D, H } = s;
  const mid = (W - 1) / 2;
  const ops: Op[] = [];
  box(ops, -2, 1, -5, W + 1, H + 7, D + 1, 'minecraft:air');                 // clear
  box(ops, -2, -4, -5, W + 1, -1, D + 1, 'minecraft:dirt');                   // solid ground under the yard
  box(ops, -2, 0, -5, W + 1, 0, D + 1, s.theme === 'desert' ? 'minecraft:sand' : 'minecraft:grass_block');
  box(ops, 0, -4, 0, W - 1, 0, D - 1, t.base);                                // foundation
  box(ops, 1, 0, 1, W - 2, 0, D - 2, t.floor);                                // floor
  walls(ops, W, D, 1, H, t.wall);
  box(ops, 0, 1, 0, W - 1, 1, D - 1, t.base);                                 // stone skirting course
  box(ops, 1, 1, 1, W - 2, 1, D - 2, 'minecraft:air');
  for (const [x, z] of [[0, 0], [W - 1, 0], [0, D - 1], [W - 1, D - 1]]) box(ops, x, 1, z, x, H, z, t.frame);
  box(ops, 0, H, 0, W - 1, H, 0, t.frame); box(ops, 0, H, D - 1, W - 1, H, D - 1, t.frame);
  // windows
  for (const z of [2, D - 3]) { box(ops, 0, 2, z, 0, 3, z, t.window); box(ops, W - 1, 2, z, W - 1, 3, z, t.window); }
  box(ops, 1, 2, 0, 2, 3, 0, t.window); box(ops, W - 3, 2, 0, W - 2, 3, 0, t.window);
  box(ops, mid - 1, 2, D - 1, mid + 1, 3, D - 1, t.window);
  // front door (both halves, facing out) with a step and lanterns
  box(ops, mid, 1, 0, mid, 1, 0, `${t.door}[dir=-z,half=lower]`);
  box(ops, mid, 2, 0, mid, 2, 0, `${t.door}[dir=-z,half=upper]`);
  box(ops, mid, 3, 0, mid, 3, 0, t.wall);
  box(ops, mid, 0, -1, mid, 0, -1, t.base);
  box(ops, mid, 0, -4, mid, 0, -2, s.theme === 'desert' ? 'minecraft:smooth_sandstone' : 'minecraft:coarse_dirt');   // path
  box(ops, mid - 2, 3, -1, mid - 2, 3, -1, 'minecraft:lantern'); box(ops, mid + 2, 3, -1, mid + 2, 3, -1, 'minecraft:lantern');
  box(ops, mid - 2, 2, -1, mid - 2, 2, -1, t.frame); box(ops, mid + 2, 2, -1, mid + 2, 2, -1, t.frame);
  box(ops, mid - 2, 1, -1, mid - 2, 1, -1, t.frame); box(ops, mid + 2, 1, -1, mid + 2, 1, -1, t.frame);
  // roof
  if (t.flat) {
    box(ops, -1, H + 1, -1, W, H + 1, D, t.roofBlock);
    box(ops, 0, H + 2, 0, W - 1, H + 2, 0, t.frame); box(ops, 0, H + 2, D - 1, W - 1, H + 2, D - 1, t.frame);
    box(ops, 0, H + 2, 0, 0, H + 2, D - 1, t.frame); box(ops, W - 1, H + 2, 0, W - 1, H + 2, D - 1, t.frame);
  } else {
    // gable roof along the depth: stairs climbing from both long sides to a ridge, gable walls in the ends
    for (let i = 0; ; i++) {
      const y = H + 1 + i;
      const xl = -1 + i, xr = W - i;
      if (xr - xl < 2) { if (xr >= xl) box(ops, xl, y, -1, xr, y, D, t.roofBlock); break; }
      box(ops, xl, y, -1, xl, y, D, `${t.roofStair}[dir=+x]`);
      box(ops, xr, y, -1, xr, y, D, `${t.roofStair}[dir=-x]`);
      if (i >= 1) {
        box(ops, xl, y - 1, -1, xl, y - 1, D, t.roofBlock); box(ops, xr, y - 1, -1, xr, y - 1, D, t.roofBlock);   // under the stairs: no gap at the eaves
        box(ops, xl + 1, y - 1, 0, xr - 1, y - 1, 0, t.wall); box(ops, xl + 1, y - 1, D - 1, xr - 1, y - 1, D - 1, t.wall);   // gable ends
      }
      if (xr - xl <= 3) { box(ops, xl + 1, y, -1, xr - 1, y, D, t.roofBlock); box(ops, xl + 1, y - 1, 0, xr - 1, y - 1, 0, t.wall); box(ops, xl + 1, y - 1, D - 1, xr - 1, y - 1, D - 1, t.wall); break; }
    }
    box(ops, mid, H + 2, 0, mid, H + 2, 0, t.window);                         // little gable window
  }
  // furniture: a table with two chairs, a bed corner, kitchen, shelves, a chest of loot and a hanging lantern
  box(ops, 1, 1, D - 2, 2, 1, D - 2, 'minecraft:red_wool');                    // bed-ish cot
  box(ops, 1, 1, D - 3, 1, 1, D - 3, 'minecraft:white_wool');
  box(ops, W - 2, 1, D - 2, W - 2, 1, D - 2, 'minecraft:crafting_table');
  box(ops, W - 3, 1, D - 2, W - 3, 1, D - 2, 'minecraft:furnace[dir=-z]');
  box(ops, W - 2, 1, 1, W - 2, 2, 1, 'minecraft:bookshelf');
  box(ops, W - 2, 1, 2, W - 2, 1, 2, 'minecraft:chest[dir=-x]');
  box(ops, 1, 1, 1, 1, 1, 1, 'minecraft:barrel');
  box(ops, 1, 2, 1, 1, 2, 1, 'minecraft:flower_pot');
  box(ops, 3, 1, 3, W - 4, 1, D - 3, s.theme === 'desert' ? 'minecraft:orange_carpet' : 'minecraft:red_carpet');   // rug
  box(ops, 3, 1, 4, 6, 1, 4, 'minecraft:air');                                // the table sits on the rug's middle row
  // chairs: the stair's tall back faces away from the table
  box(ops, 4, 1, 4, 4, 1, 4, 'minecraft:oak_stairs[dir=-x]'); box(ops, 5, 1, 4, 5, 1, 4, 'minecraft:oak_fence'); box(ops, 6, 1, 4, 6, 1, 4, 'minecraft:oak_stairs[dir=+x]');
  box(ops, 1, H, 4, W - 2, H, 4, t.frame);                                    // tie beam across the room
  box(ops, mid, H - 1, 4, mid, H - 1, 4, 'minecraft:lantern[hanging=1]');
  box(ops, 5, 2, 4, 5, 2, 4, 'minecraft:wooden_pressure_plate');             // table top
  // garden: flowers by the door (a snowy yard gets a blanket of snow and ferns, a desert one dry bushes)
  if (s.theme === 'snowy') {
    box(ops, -2, 1, -5, -1, 1, D + 1, 'minecraft:snow_layer'); box(ops, W, 1, -5, W + 1, 1, D + 1, 'minecraft:snow_layer');
    box(ops, 0, 1, -5, W - 1, 1, -1, 'minecraft:snow_layer'); box(ops, 0, 1, D, W - 1, 1, D + 1, 'minecraft:snow_layer');
    box(ops, mid, 1, -4, mid, 1, -1, 'minecraft:air');                       // keep the path clear
    box(ops, mid - 2, 1, -1, mid - 2, 1, -1, t.frame); box(ops, mid + 2, 1, -1, mid + 2, 1, -1, t.frame);
  }
  const plant = s.theme === 'desert' ? 'minecraft:dead_bush|minecraft:deadbush' : s.theme === 'snowy' ? 'minecraft:fern|minecraft:short_grass' : '';
  box(ops, 1, 1, -2, 2, 1, -2, plant || 'minecraft:poppy');
  box(ops, W - 3, 1, -2, W - 2, 1, -2, plant || 'minecraft:dandelion');
  return ops;
}

const HOUSE_LOOT: [string, number, number, number][] = [
  // item, weight, min, max
  ['dbmon:capsule', 10, 2, 5], ['dbmon:prime_capsule', 6, 1, 3], ['dbmon:apex_capsule', 2, 1, 2], ['dbmon:heal_capsule', 3, 1, 3],
  ['dbmon:tonic', 9, 1, 3], ['dbmon:super_tonic', 5, 1, 2], ['dbmon:cure_spray', 4, 1, 2], ['dbmon:revive_shard', 3, 1, 1],
  ['dbmon:rosy_berry', 7, 2, 5], ['dbmon:mint_berry', 5, 1, 3], ['dbmon:honey_berry', 3, 1, 2], ['dbmon:xp_candy', 2, 1, 1], ['dbmon:pp_drop', 2, 1, 1],
  ['minecraft:bread', 6, 2, 6], ['minecraft:iron_ingot', 4, 1, 4], ['minecraft:emerald', 3, 1, 3], ['minecraft:golden_apple', 1, 1, 1],
];
function fillHouseChest(dim: Dimension, s: Site) {
  try {
    const b = dim.getBlock(local(s, s.W - 2, 1, 2));
    const inv = b?.getComponent('minecraft:inventory');
    const c = inv?.container;
    if (!c) return;
    let h = hashStr(s.id) || 1;
    const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; h = (h ^ (h >>> 13)) >>> 0; return h / 4294967296; };
    const total = HOUSE_LOOT.reduce((a, l) => a + l[1], 0);
    const picks = 4 + Math.floor(rnd() * 3);
    for (let i = 0; i < picks; i++) {
      let r = rnd() * total;
      const l = HOUSE_LOOT.find((x) => (r -= x[1]) < 0) ?? HOUSE_LOOT[0];
      const n = l[2] + Math.floor(rnd() * (l[3] - l[2] + 1));
      try { c.setItem(Math.floor(rnd() * c.size), new ItemStack(l[0], n)); } catch { /* unknown item */ }
    }
  } catch (e) { errorLog('house loot', e); }
}

// procedural houses: one chance per 160-block cell, a few candidate spots per cell, checked once per session
const HCELL = 160;
const checkedCells = new Set<string>();
const badSpots = new Set<string>();
let houseBlock: (x: number, z: number) => boolean = () => false;
/** Lets other systems (groves) keep houses out of their area. */
export function setHouseBlocker(fn: (x: number, z: number) => boolean) { houseBlock = fn; }
/** Looks for cottage spots around a player. A full spot check reads a few hundred columns, so each scan does
 *  at most `budget` of them; the rest wait for the next scan (every 2 seconds). */
function houseScan(dim: Dimension, p: Player, budget = 1) {
  const sp = world.getDefaultSpawnLocation();
  const px = Math.floor(p.location.x / HCELL), pz = Math.floor(p.location.z / HCELL);
  for (let cx = px - 1; cx <= px + 1; cx++) for (let cz = pz - 1; cz <= pz + 1; cz++) {
    const key = `${cx}:${cz}`;
    if (checkedCells.has(key)) continue;
    const id = `hc${cx}_${cz}`;
    if (sites.some((s) => s.id === id)) { checkedCells.add(key); continue; }
    const h = hashStr(`${key}:${Math.round(sp.x)}:${Math.round(sp.z)}`);
    if (h % 100 >= 42) { checkedCells.add(key); continue; }                // ~2 in 5 cells get a house
    // candidate spots inside the cell (away from its edges)
    let decided = false, pending = false;
    for (let k = 0; k < 6 && !decided; k++) {
      if (badSpots.has(`${id}:${k}`)) continue;
      const hk = hashStr(`${id}:${k}`);
      const x = cx * HCELL + 24 + (hk % (HCELL - 48)), z = cz * HCELL + 24 + ((hk >>> 8) % (HCELL - 48));
      if (Math.hypot(x - sp.x, z - sp.z) < 140) { badSpots.add(`${id}:${k}`); continue; }      // the town is enough near spawn
      if (sites.some((s) => Math.abs(s.cx - x) < 56 && Math.abs(s.cz - z) < 56) || houseBlock(x, z)) { badSpots.add(`${id}:${k}`); continue; }
      if (dist2(p.location, { x, y: 0, z }) > 72) { pending = true; continue; }     // check when a player comes closer
      let variant = HOUSE_VARIANTS[hk % 3];
      try {
        const top = dim.getTopmostBlock({ x, z });
        if (top?.typeId.includes('sand')) variant = 'desert';
        else if (top?.typeId.includes('snow')) variant = 'snowy';
      } catch { pending = true; continue; }
      if (budget <= 0) { pending = true; break; }
      budget--;
      const s = houseSite(id, { x, z }, variant);
      const ok = houseSpotOk(dim, s);
      if (ok === undefined) { pending = true; continue; }
      if (!ok) { badSpots.add(`${id}:${k}`); continue; }
      sites.push(s);
      saveSites();
      decided = true;
    }
    if (decided || !pending) checkedCells.add(key);
  }
}

// town decoration: footpaths that follow the ground between the cottages, the lab and the Center, and lamp posts
const DECOR_KEY = 'dbm:townDecor';
let decorDone = false;
let decorBusy = false;
function resolveAny(ids: string[]): BlockPermutation | undefined {
  for (const id of ids) { try { return BlockPermutation.resolve(id); } catch { /* next */ } }
  return undefined;
}
const PAVEABLE = /grass_block|(^|:)dirt$|coarse_dirt|podzol|mycelium|(^|:)sand$|snow|grass_path|dirt_path/;
const PLANT = /short_grass|tall_grass|fern|flower|poppy|dandelion|tulip|daisy|bluet|orchid|allium|cornflower|lily_of|bush|snow_layer|pink_petals|leaf_litter|wildflowers/;
function townDecor(dim: Dimension, S: { x: number; z: number }) {
  decorBusy = true;
  const path = resolveAny(['minecraft:dirt_path', 'minecraft:grass_path', 'minecraft:gravel']);
  const gravel = resolveAny(['minecraft:gravel']);
  const air = resolveAny(['minecraft:air']);
  const town = sites.filter((h) => (h.id.startsWith('th') || h.id === 'mart_0') && !h.skip);
  const inBuilding = (x: number, z: number) => sites.some((o) => {
    if (Math.abs(o.cx - x) > 20 || Math.abs(o.cz - z) > 20) return false;
    const a = local({ ...o, gy: 0 }, -1, 0, -1), b = local({ ...o, gy: 0 }, o.W, 0, o.D);
    return x >= Math.min(a.x, b.x) && x <= Math.max(a.x, b.x) && z >= Math.min(a.z, b.z) && z <= Math.max(a.z, b.z);
  });
  const cols = new Map<string, [number, number]>();
  const strip = (x0: number, z0: number, x1: number, z1: number) => {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) cols.set(`${x},${z}`, [x, z]);
  };
  // two streets in front of the cottage rows, and a cross street through the plaza between the lab and the Center
  strip(S.x - 32, S.z - 11, S.x + 38, S.z - 10);
  strip(S.x - 30, S.z + 19, S.x + 32, S.z + 20);
  strip(S.x - 1, S.z - 10, S.x + 1, S.z + 19);
  // a ring path around the fountain in the middle of the cross street
  strip(S.x - 4, S.z - 8, S.x + 4, S.z - 2);
  // each cottage's front path joins its street
  for (const h of town) {
    const a = local({ ...h, gy: 0 }, (h.W - 1) / 2, 0, -4);
    const street = h.cz < S.z ? S.z - 10 : S.z + 19;
    strip(Math.floor(a.x), Math.floor(a.z), Math.floor(a.x), street);
  }
  const lamps: [number, number][] = [];
  for (let x = S.x - 28; x <= S.x + 34; x += 10) lamps.push([x, S.z - 8]);
  for (let x = S.x - 26; x <= S.x + 30; x += 10) lamps.push([x, S.z + 17]);
  const planks = resolveAny(['minecraft:spruce_planks']);
  system.runJob((function* () {
    let n = 0;
    for (const [x, z] of cols.values()) {
      if (inBuilding(x, z)) continue;
      try {
        const y = surfaceY(dim, x, z);
        if (y === undefined) continue;
        const b = dim.getBlock({ x, y, z });
        if (!b) continue;
        // shallow water on the way (a swamp, a pond): a plank boardwalk instead of a gap
        if (b.typeId === 'minecraft:water' && planks) { b.setPermutation(planks); continue; }
        if (!PAVEABLE.test(b.typeId)) continue;
        const above = dim.getBlock({ x, y: y + 1, z });
        if (above && PLANT.test(above.typeId) && air) above.setPermutation(air);
        const p = /sand/.test(b.typeId) ? gravel : path;
        if (p) b.setPermutation(p);
      } catch { /* unloaded */ }
      if (++n % 24 === 0) yield;
    }
    for (const [x, z] of lamps) {
      if (inBuilding(x, z) || cols.has(`${x},${z}`)) continue;
      try {
        const y = surfaceY(dim, x, z);
        if (y === undefined) continue;
        const g = dim.getBlock({ x, y, z });
        if (!g || !PAVEABLE.test(g.typeId)) continue;
        for (const [dy, id] of [[1, 'minecraft:oak_fence'], [2, 'minecraft:oak_fence'], [3, 'minecraft:lantern']] as [number, string][]) {
          const p = resolveAny([id]);
          const t = dim.getBlock({ x, y: y + dy, z });
          if (p && t && (t.isAir || PLANT.test(t.typeId))) t.setPermutation(p);
        }
      } catch { /* unloaded */ }
      yield;
    }
    fountain(dim, S.x, S.z - 5);
    yield;
    decorDone = true;
    decorBusy = false;
    worldSet(DECOR_KEY, true);
  })());
}

/** A small stone fountain in the town square (only on dry, flat ground). */
function fountain(dim: Dimension, cx: number, cz: number) {
  try {
    const ys: number[] = [];
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      const y = surfaceY(dim, cx + dx, cz + dz);
      const b = y === undefined ? undefined : dim.getBlock({ x: cx + dx, y, z: cz + dz });
      if (y === undefined || !b || b.isLiquid) return;
      ys.push(y);
    }
    if (Math.max(...ys) - Math.min(...ys) > 1) return;
    const y = Math.max(...ys);
    const put = (x: number, yy: number, z: number, id: string) => { const p = resolveAny([id]); const t = dim.getBlock({ x, y: yy, z }); if (p && t) t.setPermutation(p); };
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      const rim = Math.abs(dx) === 2 || Math.abs(dz) === 2;
      for (let yy = y - 1; yy <= y + 3; yy++) if (yy > y || !rim) put(cx + dx, yy, cz + dz, 'minecraft:air');
      if (rim) { put(cx + dx, y, cz + dz, 'minecraft:stone_bricks'); put(cx + dx, y + 1, cz + dz, 'minecraft:stone_brick_slab'); }
      else { put(cx + dx, y - 1, cz + dz, 'minecraft:stone_bricks'); if (dx || dz) put(cx + dx, y, cz + dz, 'minecraft:water'); }
    }
    put(cx, y, cz, 'minecraft:chiseled_stone_bricks'); put(cx, y + 1, cz, 'minecraft:stone_brick_wall'); put(cx, y + 2, cz, 'minecraft:sea_lantern');
  } catch { /* unloaded */ }
}

let tickNo = 0;
/** Called every 40 ticks. */
export function worldTick() {
  tickNo++;
  if (!enabled || !sites.length) return;
  const dim = overworld();
  const players = onlinePlayers().filter((p) => p.dimension.id === 'minecraft:overworld');
  for (const p of players) try { houseScan(dim, p); } catch (e) { errorLog('houses', e); }
  if (!decorDone && !decorBusy) {
    const sp = world.getDefaultSpawnLocation();
    const S = { x: Math.round(sp.x), z: Math.round(sp.z) };
    const town = sites.filter((h) => h.id.startsWith('th') || h.id === 'lab' || h.id === 'center_0');
    if (town.length && town.every((h) => h.built) && players.some((p) => dist2(p.location, { x: S.x, y: 0, z: S.z }) < 48)) {
      try { townDecor(dim, S); } catch (e) { decorBusy = false; errorLog('town decor', e); }
    }
  }
  for (const s of sites) {
    if (s.skip) continue;
    const near = players.some((p) => dist2(p.location, { x: s.cx, y: 0, z: s.cz }) < (s.kind === 'house' ? 64 : 80));
    if (!near) continue;
    if (!s.built) { if (areaLoaded(dim, s)) buildSite(dim, s); continue; }
    if (lifted(s) && !building.has(s.id) && areaLoaded(dim, s) && !floodChecked.has(s.id)) { floodChecked.add(s.id); if (floodRepair(dim, s)) continue; }
    if (tickNo % 3 === 0 && areaLoaded(dim, s)) spawnSiteNpcs(dim, s);
  }
}

/** A town building built before the water fix may stand in water: water on its floor, its plaza or just above. Then
 *  it is rebuilt one block above the water, on a foundation (the old one stays buried underneath). Checked once per
 *  session per building; true if a rebuild started. */
const floodChecked = new Set<string>();
function floodRepair(dim: Dimension, s: Site): boolean {
  if (s.gy === undefined) return false;
  const z0 = s.kind === 'lab' ? -12 : -5;
  let wet = -999;
  for (let lx = -2; lx <= s.W + 1; lx++) for (let lz = z0; lz <= s.D + 1; lz++) for (let ly = 0; ly <= 2; ly++) {
    const p = local(s, lx, ly, lz);
    try { const b = dim.getBlock(p); if (b && (b.isLiquid || b.typeId.includes('water')) && b.typeId.includes('water')) wet = Math.max(wet, p.y); } catch { return false; }
  }
  if (wet === -999) return false;
  const around = waterTopNear(dim, s, 3);
  s.fixGy = Math.min(s.gy + 8, Math.max(wet, around ?? -999) + 1);
  s.built = false;
  saveSites();
  buildSite(dim, s);
  return true;
}

/** Nearest site of a kind to a location (for respawn points / map). */
export function nearestSite(loc: Vector3, kind?: SiteKind): Site | undefined {
  let best: Site | undefined, bd = Infinity;
  for (const s of sites) { if (kind && s.kind !== kind) continue; const d = dist2(loc, { x: s.cx, y: 0, z: s.cz }); if (d < bd) { bd = d; best = s; } }
  return best;
}

/** Force-build a site immediately at its location (admin command). */
export function rebuildSite(id: string) {
  const s = siteById(id);
  if (!s) return false;
  s.built = false;
  s.skip = false;
  buildSite(overworld(), s);
  return true;
}
export { isValid };
