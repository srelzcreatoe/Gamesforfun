// World structures: Professor's lab + DBMon Centers + 8 themed gyms + the DBMon League (4 Elite halls + Champion hall).
// Sites are placed around the world spawn at fixed distances/angles and built lazily (fillBlocks over a few ticks)
// the first time a player comes near and the chunks are loaded. NPCs are (re)spawned by the same tick.
import { Dimension, Vector3, system, world, BlockVolume, Entity } from '@minecraft/server';
import LEAGUE from '../../data/league.json';
import NPC_IDS from '../../build/gen/npcs.json';
import { worldGet, worldSet } from './store';
import { overworld, onlinePlayers, dist2, errorLog, isValid } from './util';

export type SiteKind = 'lab' | 'center' | 'gym' | 'elite' | 'champion' | 'outpost';
export interface Site {
  id: string; kind: SiteKind; cx: number; cz: number;
  fx: number; fz: number;               // unit cardinal vector pointing out of the front door
  W: number; D: number; H: number; theme: string;
  gy?: number;                           // ground level once built
  built?: boolean;
  npcs: { id: string; role: string; name: string; at: [number, number, number]; wander?: boolean }[];
  index?: number;                        // gym / elite index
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
  const sp = world.getDefaultSpawnLocation();
  const S = { x: Math.round(sp.x), z: Math.round(sp.z) };
  if (saved && saved.length) {
    sites = saved;
    // worlds from before the story update get the Team Hollow Outpost added
    if (!sites.some((s) => s.id === 'outpost')) { sites.push(outpostSite(S)); worldSet(SITES_KEY, sites); }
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
  sites = list;
  worldSet(SITES_KEY, sites);
}

/** Team Hollow's camp (story chapter 8): far out between the frost and shade gyms. */
function outpostSite(S: { x: number; z: number }): Site {
  const c = polar(S, 1000, 222);
  return { id: 'outpost', kind: 'outpost', cx: c.x, cz: c.z, ...cardinalToward(c, S), W: 31, D: 31, H: 10, theme: 'shade', npcs: [] };
}
export function outpostLocal(lx: number, lz: number): Vector3 | undefined { const s = siteById('outpost'); return s ? spot(s, lx, 1, lz) : undefined; }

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
type Op = [number, number, number, number, number, number, string];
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
  if (building.has(s.id)) return;
  const gy = groundFor(dim, s);
  if (gy === undefined) return;
  s.gy = gy;
  building.add(s.id);
  const ops = s.kind === 'center' ? centerOps(s) : s.kind === 'lab' ? labOps(s) : s.kind === 'outpost' ? outpostOps(s) : gymOps(s);
  // the lab has a bigger plaza: clear above it too
  if (s.kind === 'lab') ops.unshift([-2, 1, -12, s.W + 1, 6, -5, 'minecraft:air'], [-2, -3, -12, s.W + 1, -1, -5, 'minecraft:stone_bricks']);
  let failed = 0;
  system.runJob((function* () {
    for (const [x0, y0, z0, x1, y1, z1, b] of ops) {
      try { dim.fillBlocks(new BlockVolume(local(s, x0, y0, z0), local(s, x1, y1, z1)), b, { ignoreChunkBoundErrors: true }); }
      catch (e) { if (failed++ < 3) errorLog(`build ${s.id} ${b}`, e); }
      yield;
    }
    s.built = true;
    building.delete(s.id);
    worldSet(SITES_KEY, sites);
    spawnSiteNpcs(dim, s);
    for (const p of onlinePlayers()) if (dist2(p.location, { x: s.cx, y: 0, z: s.cz }) < 96) p.sendMessage(`§7[DBMon] §f${siteTitle(s)}§7 appeared nearby!`);
  })());
}

export function siteTitle(s: Site): string {
  if (s.kind === 'lab') return "Professor Quill's Lab";
  if (s.kind === 'center') return 'DBMon Center';
  if (s.kind === 'gym') return LEAGUE.gyms[s.index ?? 0].gym;
  if (s.kind === 'elite') return `Elite Hall of ${LEAGUE.elite[s.index ?? 0].name}`;
  if (s.kind === 'outpost') return 'Team Hollow Outpost';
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
    if (exists.length) { for (const extra of exists.slice(1)) try { extra.remove(); } catch { /* */ } continue; }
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

let tickNo = 0;
/** Called every 40 ticks. */
export function worldTick() {
  tickNo++;
  if (!enabled || !sites.length) return;
  const dim = overworld();
  const players = onlinePlayers().filter((p) => p.dimension.id === 'minecraft:overworld');
  for (const s of sites) {
    const near = players.some((p) => dist2(p.location, { x: s.cx, y: 0, z: s.cz }) < 80);
    if (!near) continue;
    if (!s.built) { if (areaLoaded(dim, s)) buildSite(dim, s); continue; }
    if (tickNo % 3 === 0 && areaLoaded(dim, s)) spawnSiteNpcs(dim, s);
  }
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
  buildSite(overworld(), s);
  return true;
}
export { isValid };
