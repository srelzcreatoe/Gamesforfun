// Battleworld: a planet stitched together from the last pieces of dead universes, with Doom's citadel
// in the middle. Pure and deterministic, shared by the game and the preview renderer (like citygen.ts).
// Coordinates are relative: x, z in [0, SIZE), y = 1 is what you stand on.
//
//            north: the gamma jungle
//   west: a piece of Manhattan   [ citadel ]   east: the desert of the Time Pharaoh
//            south: the night domain            (south-east, behind the wall: the dead lands)

import { car, CitySink, floatingRock, hash, Rng, SIZE, tower, V3, vnoise } from './citygen';

export { SIZE };

export interface BattleInfo {
  arrival: V3; arrivalYaw: number; exitRift: V3;
  patrol: V3;                       // where the Thunder Guard stand, on the way in
  gamma: V3; time: V3; night: V3;   // the barons' arenas
  loom: V3; gate: V3; source: V3; throne: V3; court: V3; sun: V3; statue: V3;
  arenaRadius: number; courtRadius: number;
}

const CX = 80, CZ = 80;
const WALL = 22;      // half the citadel's width
const ARENA = 13;

export function battleInfo(): BattleInfo {
  return {
    arrival: { x: 14.5, y: 1, z: 80.5 }, arrivalYaw: -90, exitRift: { x: 10.5, y: 1, z: 85.5 },
    patrol: { x: 36.5, y: 1, z: 80.5 },
    gamma: { x: 80.5, y: 1, z: 28.5 }, time: { x: 132.5, y: 1, z: 80.5 }, night: { x: 80.5, y: 1, z: 132.5 },
    loom: { x: 80.5, y: 1, z: 148.5 }, gate: { x: CX - WALL + 0.5, y: 1, z: 80.5 },
    source: { x: 92.5, y: -10, z: 80.5 }, throne: { x: 97.5, y: 3, z: 80.5 }, court: { x: 82.5, y: 1, z: 80.5 },
    sun: { x: 80, y: 96, z: 80 }, statue: { x: 110, y: 1, z: 80 },
    arenaRadius: ARENA, courtRadius: 16,
  };
}

const P = {
  air: 'minecraft:air', light: 'minecraft:light_block_15',
  stone: 'minecraft:stone', deep: 'minecraft:deepslate', cobble: 'minecraft:cobbled_deepslate', black: 'minecraft:blackstone',
  basalt: 'minecraft:smooth_basalt', tuff: 'minecraft:tuff',
  // seams between the pieces
  crying: 'minecraft:crying_obsidian', obsidian: 'minecraft:obsidian', seam: 'minecraft:magenta_stained_glass', amethyst: 'minecraft:amethyst_block',
  // Manhattan
  asphalt: 'minecraft:gray_concrete', walk: 'minecraft:smooth_stone', lane: 'minecraft:yellow_concrete',
  // jungle
  grass: 'minecraft:grass_block', moss: 'minecraft:moss_block', podzol: 'minecraft:podzol', dirt: 'minecraft:dirt', mud: 'minecraft:mud',
  log: 'minecraft:jungle_log', leaf: 'minecraft:jungle_leaves', leaf2: 'minecraft:azalea_leaves', bone: 'minecraft:bone_block',
  lime: 'minecraft:lime_stained_glass', frog: 'minecraft:verdant_froglight', mossy: 'minecraft:mossy_stone_bricks', slime: 'minecraft:lime_concrete',
  // desert
  sand: 'minecraft:sand', sandstone: 'minecraft:sandstone', smooth: 'minecraft:smooth_sandstone', cut: 'minecraft:cut_sandstone',
  chis: 'minecraft:chiseled_sandstone', gold: 'minecraft:gold_block', lapis: 'minecraft:lapis_block', ochre: 'minecraft:ochre_froglight',
  terra: 'minecraft:orange_terracotta', red: 'minecraft:red_sandstone',
  // the night domain
  ink: 'minecraft:black_concrete', inkp: 'minecraft:black_concrete_powder', sculk: 'minecraft:sculk', violet: 'minecraft:purple_stained_glass',
  pearl: 'minecraft:pearlescent_froglight', blackGlass: 'minecraft:black_stained_glass', coal: 'minecraft:coal_block',
  // the citadel
  brick: 'minecraft:polished_blackstone_bricks', pol: 'minecraft:polished_blackstone', tile: 'minecraft:deepslate_tiles', dbrick: 'minecraft:deepslate_bricks',
  green: 'minecraft:green_concrete', dgreen: 'minecraft:dark_prismarine', emerald: 'minecraft:emerald_block', iron: 'minecraft:iron_block',
  gglass: 'minecraft:green_stained_glass', sea: 'minecraft:sea_lantern', gildedb: 'minecraft:gilded_blackstone', quartz: 'minecraft:quartz_block',
  lantern: 'minecraft:soul_lantern', gray: 'minecraft:light_gray_concrete',
  // the dead lands
  soul: 'minecraft:soul_sand', soils: 'minecraft:soul_soil', crimson: 'minecraft:crimson_nylium', soulfire: 'minecraft:soul_campfire',
  dead: 'minecraft:stripped_dark_oak_log', grave: 'minecraft:cobblestone_wall', shroom: 'minecraft:shroomlight', white: 'minecraft:white_concrete',
};
export const BATTLE_BLOCKS = P;

export type Domain = 'city' | 'gamma' | 'time' | 'night' | 'dead' | 'doom';

const rad = (x: number, z: number) => Math.hypot(x - CX, z - CZ);
/** 0 = east, 90 = south, 180 = west, -90 = north. */
const ang = (x: number, z: number) => Math.atan2(z - CZ, x - CX) * 180 / Math.PI;

export function domainAt(x: number, z: number): Domain {
  const r = rad(x, z);
  if (r < 34) return 'doom';
  // the borders wander a little: these pieces never belonged together
  const a = ang(x, z) + (vnoise(x, z, 11, 51) - 0.5) * 16;
  if (r > 57 && a > 22 && a < 68) return 'dead';
  if (a > -45 && a <= 45) return 'time';
  if (a > 45 && a <= 135) return 'night';
  if (a > -135 && a <= -45) return 'gamma';
  return 'city';
}

/** How far the rock hangs below a column (0 = nothing there). */
export function battleDepth(x: number, z: number): number {
  const r = rad(x, z);
  const edge = 73 + (vnoise(x, z, 13, 21) - 0.5) * 9 + (vnoise(x, z, 4, 22) - 0.5) * 4 - r;
  if (edge <= 0) return 0;
  return Math.min(34, 4 + Math.floor(edge * 0.62 + vnoise(x, z, 6, 23) * 7));
}

const flatSpots: [number, number, number][] = [[80, 28, 15], [132, 80, 15], [80, 132, 15], [80, 148, 5], [14, 80, 10], [36, 80, 9]];

/** The height of the ground: gentle everywhere, dead flat on the roads and in the arenas. */
export function battleHeight(x: number, z: number): number {
  const r = rad(x, z);
  if (r < 39) return 0;
  let near = 99;
  for (const [fx, fz, fr] of flatSpots) near = Math.min(near, Math.hypot(x - fx, z - fz) - fr);
  // the four roads out of the ring road
  if (Math.abs(x - CX) < 40 && r < 74) near = Math.min(near, Math.abs(x - CX) - 3);
  if (Math.abs(z - CZ) < 40) near = Math.min(near, Math.abs(z - CZ) - 3);
  if (near <= 0) return 0;
  const k = Math.min(1, near / 9) * Math.min(1, (r - 39) / 8);
  const dom = domainAt(x, z);
  const n = vnoise(x, z, 14, 31) * 0.7 + vnoise(x, z, 5, 32) * 0.3;
  const amp = dom === 'gamma' ? 9 : dom === 'time' ? 6 : dom === 'night' ? 7 : dom === 'dead' ? 4 : 0;
  return Math.floor(n * amp * k);
}

function isRoad(x: number, z: number): boolean {
  const r = rad(x, z);
  if (r >= 35 && r < 39) return true;
  return r >= 35 && (Math.abs(z - CZ) <= 2 && domainAt(x, z) !== 'city' || Math.abs(x - CX) <= 2);
}

function topBlock(x: number, z: number, dom: Domain): string {
  const n = hash(x, z, 41);
  if (dom === 'city') {
    const street = Math.abs(z - CZ) <= 4 || Math.abs(x - 36) <= 3;
    if (!street) return P.walk;
    if (Math.abs(z - CZ) === 0 && x % 6 < 3 && Math.abs(x - 36) > 3) return P.lane;
    return P.asphalt;
  }
  if (isRoad(x, z)) return n > 0.86 ? P.gildedb : n > 0.45 ? P.brick : P.pol;
  if (dom === 'gamma') return n > 0.7 ? P.moss : n > 0.62 ? P.podzol : P.grass;
  if (dom === 'time') return n > 0.93 ? P.smooth : P.sand;
  if (dom === 'night') return n > 0.72 ? P.sculk : n > 0.3 ? P.ink : P.basalt;
  if (dom === 'dead') return n > 0.6 ? P.soul : n > 0.2 ? P.soils : P.crimson;
  return n > 0.9 ? P.cobble : P.tile;
}

function rock(dom: Domain, n: number): string {
  if (dom === 'gamma') return n > 0.6 ? P.dirt : P.stone;
  if (dom === 'time') return n > 0.5 ? P.sandstone : P.red;
  if (dom === 'night') return n > 0.5 ? P.black : P.basalt;
  if (dom === 'dead') return n > 0.5 ? P.soils : P.black;
  if (dom === 'city') return n > 0.5 ? P.stone : P.tuff;
  return n > 0.5 ? P.deep : P.cobble;
}

export function* generateBattleworld(sink: CitySink): Generator<number, void, unknown> {
  const rng = new Rng(2015);
  // 1. the ground, piece by piece ------------------------------------------------
  for (let x = 0; x < SIZE; x++) {
    for (let z = 0; z < SIZE; z++) {
      const d = battleDepth(x, z);
      if (!d) continue;
      const dom = domainAt(x, z);
      const h = battleHeight(x, z);
      sink.fill(x, -d, z, x, -4, z, hash(x, z, 42) > 0.5 ? P.deep : P.stone);
      sink.fill(x, -3, z, x, h - 1, z, rock(dom, hash(x, z, 43)));
      // the seams: two worlds held together by nothing but his will
      const seam = [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([dx, dz]) => battleDepth(x + dx, z + dz) > 0 && domainAt(x + dx, z + dz) !== dom);
      if (seam && !isRoad(x, z)) {
        const n = hash(x, z, 44);
        sink.fill(x, h - 3, z, x, h - 1, z, P.sea);
        sink.set(x, h, z, n > 0.6 ? P.crying : n > 0.3 ? P.seam : P.obsidian);
        if (n > 0.93) sink.fill(x, h + 1, z, x, h + 1 + Math.floor(n * 40) % 4, z, P.amethyst);
      } else sink.set(x, h, z, topBlock(x, z, dom));
    }
    if (x % 8 === 7) yield 0.3 * (x / SIZE);
  }
  manhattan(sink, rng);
  yield 0.38;
  jungle(sink, rng);
  yield 0.5;
  desert(sink, rng);
  yield 0.6;
  nightDomain(sink, rng);
  yield 0.7;
  deadLands(sink, rng);
  yield 0.76;
  yield* citadel(sink);
  yield 0.9;
  statue(sink);
  yield 0.94;
  // the captive sun, and chunks of worlds that didn't make it
  ball(sink, 80, 96, 80, 7, (d) => (d > 6.2 ? P.shroom : P.ochre));
  for (const [x, y, z, r] of [[20, 54, 26, 5], [136, 40, 34, 6], [30, 46, 132, 5], [140, 52, 118, 4], [60, 60, 14, 4], [104, 66, 150, 5], [12, 56, 100, 4]]) {
    floatingRock(sink, rng, x, y, z, r);
  }
  yield 1;
}

function ball(sink: CitySink, cx: number, cy: number, cz: number, r: number, mat: (d: number) => string) {
  for (let dx = -r; dx <= r; dx++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dz = -r; dz <= r; dz++) {
        const d = Math.hypot(dx, dy, dz);
        if (d > r + 0.2 || d < r - 1.4) continue;
        sink.set(cx + dx, cy + dy, cz + dz, mat(d));
      }
    }
  }
}

function manhattan(sink: CitySink, rng: Rng) {
  const lots: [number, number, number, number, number, number][] = [
    [18, 60, 29, 72, 34, 0], [20, 90, 30, 101, 42, 5], [43, 52, 51, 63, 26, 2], [42, 97, 52, 108, 38, 1], [22, 108, 31, 118, 22, 5], [25, 44, 33, 54, 20, 3],
  ];
  for (const [x0, z0, x1, z1, h, style] of lots) {
    if (!battleDepth(x0, z0) || !battleDepth(x1, z1)) continue;
    // a tower that got here in one piece, more or less
    tower(sink, rng, x0, z0, x1, z1, h, style);
  }
  for (const [x, z, a] of [[24, 77, 0], [44, 83, 0], [34, 66, 1], [38, 92, 1], [52, 77, 0]] as const) car(sink, rng, x, z, !!a);
  for (const x of [20, 32, 46]) for (const z of [74, 87]) {
    sink.fill(x, 1, z, x, 5, z, P.iron);
    sink.set(x, 6, z, P.sea);
  }
}

function tree(sink: CitySink, x: number, z: number, h: number, r: number) {
  const y0 = battleHeight(x, z);
  sink.fill(x, y0 + 1, z, x + 1, y0 + h, z + 1, P.log);
  // buttress roots
  for (const [dx, dz] of [[-1, 0], [2, 1], [0, 2], [1, -1]]) sink.fill(x + dx, y0 + 1, z + dz, x + dx, y0 + 2 + (h % 2), z + dz, P.log);
  for (let layer = 0; layer < 3; layer++) {
    const y = y0 + h - 3 + layer * 2;
    const rr = r - layer * 1.4;
    for (let dx = -r; dx <= r + 1; dx++) for (let dz = -r; dz <= r + 1; dz++) {
      const d = Math.hypot(dx - 0.5, dz - 0.5) + hash(x + dx, z + dz, 60 + layer) * 1.3;
      if (d <= rr) sink.fill(x + dx, y, z + dz, x + dx, y + 1, z + dz, hash(x + dx, z + dz, 63) > 0.8 ? P.leaf2 : P.leaf);
    }
  }
}

function jungle(sink: CitySink, rng: Rng) {
  for (let k = 0; k < 46; k++) {
    const x = rng.int(28, 130), z = rng.int(8, 52);
    if (!battleDepth(x, z) || !battleDepth(x + 3, z + 3) || domainAt(x, z) !== 'gamma' || isRoad(x, z) || Math.abs(x - 80) < 6) continue;
    if (Math.hypot(x - 80, z - 28) < 19 || rad(x, z) < 42) continue;
    tree(sink, x, z, rng.int(11, 20), rng.int(4, 6));
  }
  // gamma pools, lit from below
  for (const [px, pz, r] of [[54, 34, 4], [104, 22, 4], [64, 14, 3], [100, 42, 3]]) {
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.hypot(dx, dz) > r || !battleDepth(px + dx, pz + dz)) continue;
      const h = battleHeight(px + dx, pz + dz);
      sink.set(px + dx, h, pz + dz, Math.hypot(dx, dz) > r - 1 ? P.mossy : P.lime);
      sink.set(px + dx, h - 1, pz + dz, P.frog);
    }
  }
  // the baron's ring: the ribs of something bigger than him
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.31;
    const bx = 80 + Math.cos(a) * 15, bz = 28 + Math.sin(a) * 15;
    for (let y = 1; y <= 11; y++) {
      const lean = (y / 11) ** 2 * 5;
      const x = Math.round(bx - Math.cos(a) * lean), z = Math.round(bz - Math.sin(a) * lean);
      sink.set(x, y, z, P.bone);
      if (y < 5) sink.set(Math.round(bx - Math.cos(a) * lean + Math.sin(a)), y, Math.round(bz - Math.sin(a) * lean - Math.cos(a)), P.bone);
    }
    sink.set(Math.round(bx + Math.cos(a) * 2), 1, Math.round(bz + Math.sin(a) * 2), P.frog);
  }
}

function desert(sink: CitySink, rng: Rng) {
  // a stepped pyramid with a golden cap, its door facing the arena
  const px = 146, pz = 80;
  for (let y = 1; y <= 11; y++) {
    const w = 12 - y;
    for (const [x0, z0, x1, z1] of [[px - w, pz - w, px + w, pz + w]]) {
      sink.fill(x0, y, z0, x1, y, z1, y === 11 ? P.gold : y % 4 === 0 ? P.cut : P.smooth);
    }
  }
  sink.fill(px - 11, 1, pz - 1, px - 6, 4, pz + 1, P.air);
  sink.fill(px - 6, 1, pz - 1, px - 6, 3, pz + 1, P.lapis);
  sink.set(px - 7, 3, pz, P.ochre);
  // obelisks around the arena
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.round(132 + Math.cos(a) * 16), z = Math.round(80 + Math.sin(a) * 16);
    if (!battleDepth(x, z) || x > 140) continue;
    const h = 8 + (i % 3) * 2;
    sink.fill(x, 1, z, x + 1, h, z + 1, P.cut);
    sink.fill(x, h - 3, z, x + 1, h - 3, z + 1, P.lapis);
    sink.fill(x, h + 1, z, x + 1, h + 1, z + 1, P.gold);
    sink.set(x, 1, z, P.ochre);
  }
  // half-buried columns and a clock ring standing in the sand
  for (let k = 0; k < 16; k++) {
    const x = rng.int(112, 148), z = rng.int(44, 112);
    if (!battleDepth(x, z) || domainAt(x, z) !== 'time' || Math.hypot(x - 132, z - 80) < 19 || rad(x, z) < 42) continue;
    const h = battleHeight(x, z);
    sink.fill(x, h + 1, z, x, h + rng.int(2, 7), z, rng.chance(0.5) ? P.chis : P.smooth);
  }
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const y = Math.round(8 + Math.sin(a) * 8), z = Math.round(58 + Math.cos(a) * 8);
    const h = battleHeight(128, 58);
    if (h + y < h) continue;
    sink.set(128, h + y, z, i % 4 === 0 ? P.gold : P.terra);
    sink.set(129, h + y, z, P.terra);
  }
}

function spike(sink: CitySink, x: number, z: number, h: number, lean: [number, number]) {
  const y0 = battleHeight(x, z);
  for (let y = 0; y <= h; y++) {
    const w = Math.max(0, Math.round((1 - y / h) * 2.4));
    const cx = Math.round(x + lean[0] * y), cz = Math.round(z + lean[1] * y);
    for (let dx = -w; dx <= w; dx++) for (let dz = -w; dz <= w; dz++) {
      if (Math.abs(dx) + Math.abs(dz) > w + 0.5) continue;
      const n = hash(cx + dx, cz + dz, y);
      sink.set(cx + dx, y0 + y, cz + dz, n > 0.9 ? P.violet : n > 0.6 ? P.blackGlass : n > 0.3 ? P.ink : P.coal);
    }
  }
}

function nightDomain(sink: CitySink, rng: Rng) {
  for (let k = 0; k < 34; k++) {
    const x = rng.int(34, 126), z = rng.int(110, 152);
    if (!battleDepth(x, z) || domainAt(x, z) !== 'night' || Math.abs(x - 80) < 6 || rad(x, z) < 43) continue;
    if (Math.hypot(x - 80, z - 132) < 18 || Math.hypot(x - 80, z - 148) < 8) continue;
    spike(sink, x, z, rng.int(5, 17), [rng.int(-3, 3) / 12, rng.int(-3, 3) / 12]);
    if (rng.chance(0.4)) sink.set(x + 3, battleHeight(x + 3, z) + 1, z, P.pearl);
  }
  // tendrils arching over the arena
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.52;
    for (let s = 0; s <= 26; s++) {
      const t = s / 26;
      const r = 16 - t * 13;
      const x = Math.round(80 + Math.cos(a + t * 0.9) * r), z = Math.round(132 + Math.sin(a + t * 0.9) * r);
      const y = Math.round(Math.sin(t * Math.PI * 0.62) * 13) + 1;
      sink.fill(x, y, z, x + 1, y + (t < 0.4 ? 1 : 0), z + 1, s % 7 === 3 ? P.violet : P.ink);
    }
  }
  sink.set(80, 13, 132, P.pearl);
  // the loom's platform
  for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) {
    const d = Math.hypot(dx, dz);
    if (d <= 4.3) sink.set(80 + dx, 0, 148 + dz, d > 3.4 ? P.crying : d > 2.4 ? P.violet : P.obsidian);
  }
  for (const [dx, dz] of [[-4, -2], [4, -2], [-4, 3], [4, 3]]) {
    sink.fill(80 + dx, 1, 148 + dz, 80 + dx, 4, 148 + dz, P.obsidian);
    sink.set(80 + dx, 5, 148 + dz, P.pearl);
  }
}

function deadLands(sink: CitySink, rng: Rng) {
  // the wall: nothing behind it is allowed out
  for (let a = 20; a <= 70; a += 0.35) {
    for (const r of [56, 57]) {
      const x = Math.round(CX + Math.cos(a * Math.PI / 180) * r), z = Math.round(CZ + Math.sin(a * Math.PI / 180) * r);
      if (!battleDepth(x, z)) continue;
      const h = battleHeight(x, z);
      sink.fill(x, h - 1, z, x, 15, z, hash(x, z, 71) > 0.8 ? P.cobble : P.dbrick);
      if (r === 57 && Math.floor(a / 1.4) % 2) sink.set(x, 16, z, P.dbrick);
      if (Math.floor(a) % 9 === 0 && r === 56) sink.set(x, 11, z, P.sea);
    }
  }
  for (let k = 0; k < 26; k++) {
    const x = rng.int(110, 148), z = rng.int(108, 146);
    if (!battleDepth(x, z) || domainAt(x, z) !== 'dead' || rad(x, z) < 60) continue;
    const h = battleHeight(x, z);
    if (k % 3 === 0) {
      // a dead tree
      const t = rng.int(4, 7);
      sink.fill(x, h + 1, z, x, h + t, z, P.dead);
      sink.set(x + 1, h + t - 1, z, P.dead);
      sink.set(x - 1, h + t, z, P.dead);
    } else if (k % 5 === 0) sink.set(x, h + 1, z, P.soulfire);
    else sink.fill(x, h + 1, z, x, h + rng.int(1, 2), z, P.grave);
  }
}

function* citadel(sink: CitySink): Generator<number, void, unknown> {
  const x0 = CX - WALL, x1 = CX + WALL, z0 = CZ - WALL, z1 = CZ + WALL;
  // the court's floor: black stone with a green rune ring
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      const r = Math.hypot(x - 82, z - 80);
      const spoke = r > 7 && r < 14 && [0, 1, 2, 3, 4, 5, 6, 7].some((i) => Math.abs(Math.atan2(z - 80, x - 82) - (i * Math.PI / 4 - Math.PI + 0.39)) < 0.5 / r);
      sink.set(x, 0, z, Math.abs(r - 14) < 0.6 || Math.abs(r - 6.5) < 0.6 ? P.emerald : spoke ? P.dgreen : (x + z) % 2 ? P.pol : P.tile);
    }
  }
  yield 0.8;
  // walls with a walkway, buttresses and lit slits
  for (let k = -WALL; k <= WALL; k++) {
    const but = Math.abs(k) % 6 === 0;
    for (const [x, z, ox, oz] of [[CX + k, z0, 0, -1], [CX + k, z1, 0, 1], [x0, CZ + k, -1, 0], [x1, CZ + k, 1, 0]]) {
      for (let w = 0; w < 3; w++) sink.fill(x - ox * w, 1, z - oz * w, x - ox * w, w === 1 ? 14 : 15, z - oz * w, w ? P.dbrick : P.brick);
      if (but) sink.fill(x + ox, 1, z + oz, x + ox, 17, z + oz, P.pol);
      if (but) sink.set(x + ox, 18, z + oz, P.lantern);
      if (!but && Math.abs(k) % 3 === 0) sink.fill(x, 6, z, x, 9, z, P.gglass);
      if (k % 2 === 0) sink.set(x, 16, z, P.pol);
    }
  }
  yield 0.83;
  // four corner towers with green spires
  for (const [tx, tz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
    for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > 4.4) continue;
      sink.fill(tx + dx, 1, tz + dz, tx + dx, 26, tz + dz, d > 3.3 ? P.brick : P.dbrick);
      if (d > 3.3 && (dx + dz) % 2 === 0) sink.set(tx + dx, 27, tz + dz, P.pol);
      const cone = Math.floor((4.4 - d) * 3.6);
      sink.fill(tx + dx, 27, tz + dz, tx + dx, 27 + cone, tz + dz, d < 1 ? P.emerald : P.dgreen);
    }
    for (const y of [9, 16, 22]) for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) sink.fill(tx + dx, y, tz + dz, tx + dx, y + 2, tz + dz, P.gglass);
    sink.fill(tx, 42, tz, tx, 48, tz, P.iron);
  }
  yield 0.86;
  // the gate (west): sealed with force until the loom is used
  for (let z = CZ - 4; z <= CZ + 4; z++) {
    const h = 11 - Math.floor(Math.abs(z - CZ) * 0.9);
    sink.fill(x0 - 1, 1, z, x0 + 2, h, z, P.air);
    sink.fill(x0 + 1, 1, z, x0 + 1, h, z, P.gglass);
    sink.fill(x0 - 1, h + 1, z, x0 + 2, h + 2, z, P.pol);
  }
  for (const z of [CZ - 6, CZ + 6]) {
    sink.fill(x0 - 3, 1, z - 1, x0 - 2, 12, z + 1, P.brick);
    sink.fill(x0 - 3, 13, z, x0 - 2, 14, z, P.emerald);
  }
  // the throne on its dais, a green banner of stone behind it
  for (let s = 0; s < 3; s++) sink.fill(93 + s * 2, 0, CZ - 6 + s, 99, s, CZ + 6 - s, s === 2 ? P.pol : P.brick);
  sink.fill(98, 3, CZ - 2, 99, 9, CZ + 2, P.pol);
  sink.fill(98, 4, CZ - 1, 98, 12, CZ + 1, P.dgreen);
  sink.fill(97, 3, CZ - 2, 97, 4, CZ - 2, P.iron);
  sink.fill(97, 3, CZ + 2, 97, 4, CZ + 2, P.iron);
  sink.set(98, 13, CZ, P.emerald);
  for (const z of [CZ - 12, CZ + 12]) for (const x of [66, 76, 88]) {
    sink.fill(x, 1, z, x + 1, 9, z + 1, P.brick);
    sink.fill(x, 10, z, x + 1, 10, z + 1, P.emerald);
    sink.set(x, 11, z, P.lantern);
  }
  // the crypt under the throne: a long stair down, and the room where he hides what holds it all up
  sink.fill(84, -11, CZ - 6, 98, -4, CZ + 6, P.dbrick);
  sink.fill(85, -10, CZ - 5, 97, -5, CZ + 5, P.air);
  for (let i = 0; i < 11; i++) {
    const x = 68 + i;
    sink.fill(x, -i - 1, CZ + 15, x, -i - 1, CZ + 17, P.pol);
    sink.fill(x, -i, CZ + 15, x, Math.min(3, 4 - i), CZ + 17, P.air);
    sink.fill(x, -i - 1, CZ + 14, x, 0, CZ + 14, P.dbrick);
    sink.fill(x, -i - 1, CZ + 18, x, 0, CZ + 18, P.dbrick);
  }
  sink.fill(79, -11, CZ + 14, 92, -6, CZ + 18, P.dbrick);
  sink.fill(79, -10, CZ + 15, 91, -7, CZ + 17, P.air);
  sink.fill(90, -10, CZ + 5, 91, -7, CZ + 15, P.air);
  sink.fill(89, -11, CZ + 6, 92, -11, CZ + 14, P.dbrick);
  sink.fill(89, -10, CZ + 7, 89, -6, CZ + 13, P.dbrick);
  sink.fill(92, -10, CZ + 7, 92, -6, CZ + 13, P.dbrick);
  sink.fill(90, -6, CZ + 7, 91, -6, CZ + 13, P.dbrick);
  for (const [x, z] of [[86, CZ - 4], [96, CZ - 4], [86, CZ + 4], [96, CZ + 4]]) {
    sink.fill(x, -10, z, x, -6, z, P.quartz);
    sink.set(x, -5, z, P.sea);
  }
  for (const [x, z] of [[82, CZ + 16], [88, CZ + 16], [91, CZ + 10]]) sink.set(x, -11, z, P.sea);
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if (Math.hypot(dx, dz) < 2.5) sink.set(92 + dx, -11, CZ + dz, Math.hypot(dx, dz) < 1.2 ? P.sea : P.gold);
  yield 0.89;
}

/** Forty blocks of himself, holding the world in one hand. He faces the road, so everyone arriving sees it. */
function statue(sink: CitySink) {
  const sx = 110, sz = 80;
  sink.fill(sx - 7, 1, sz - 8, sx + 6, 4, sz + 8, P.brick);
  sink.fill(sx - 7, 4, sz - 8, sx + 6, 4, sz + 8, P.pol);
  for (let y = 5; y <= 32; y++) {
    const t = (y - 5) / 27;
    // the robe: wide at the hem, in at the belt, out at the shoulders
    const wz = t < 0.55 ? 6.4 - t * 4.6 : 3.9 + (t - 0.55) * 5.6;
    const wx = t < 0.55 ? 5 - t * 3.4 : 3.1 + (t - 0.55) * 2;
    for (let dx = -7; dx <= 7; dx++) for (let dz = -8; dz <= 8; dz++) {
      const d = (dx / wx) ** 2 + (dz / wz) ** 2;
      if (d > 1 || d < 0.45) continue;
      const fold = Math.floor((Math.atan2(dz, dx) + 4) * 4) % 2;
      const front = dx < 0 && Math.abs(dz) < wz * 0.42;
      const belt = y === 19 || y === 20;
      sink.set(sx + dx, y, sz + dz, belt ? (front && Math.abs(dz) < 1 ? P.gold : P.pol) : front ? (y > 20 ? P.gray : fold ? P.green : P.dgreen) : fold ? P.dgreen : P.green);
    }
  }
  // the cloak's clasps
  for (const dz of [-4, 4]) sink.fill(sx - 4, 30, sz + dz - 1, sx - 3, 31, sz + dz, P.gold);
  // hood and mask
  for (let dx = -4; dx <= 4; dx++) for (let dy = 0; dy <= 9; dy++) for (let dz = -4; dz <= 4; dz++) {
    const d = Math.hypot(dx * 0.95, (dy - 4.4) * 0.82, dz);
    if (d > 4.3 || d < 2.4) continue;
    const mask = dx <= -2 && Math.abs(dz) <= 2 && dy >= 1 && dy <= 7;
    sink.set(sx + dx, 33 + dy, sz + dz, mask ? (dy === 7 ? P.gray : P.iron) : P.dgreen);
  }
  // the mask, row by row from the brow down: slit eyes, a nose ridge, a barred mouth
  const face = ['iiiii', 'igigi', 'cegec', 'iigii', 'gigig', 'icici', 'ggggg'];
  face.forEach((row, i) => [...row].forEach((c, k) => {
    sink.set(sx - 4, 40 - i, sz + k - 2, c === 'i' ? P.iron : c === 'g' ? P.gray : c === 'c' ? P.coal : P.emerald);
  }));
  // the hood's rim stands out around it and throws the face into shadow
  sink.fill(sx - 5, 41, sz - 2, sx - 4, 41, sz + 2, P.dgreen);
  for (const dz of [-3, 3]) sink.fill(sx - 5, 34, sz + dz, sx - 4, 40, sz + dz, P.dgreen);
  // one arm at his side, the other holding a world
  for (let i = 0; i <= 11; i++) {
    sink.fill(sx - 1, 30 - i, sz - 8 - (i < 3 ? 0 : 1), sx + 1, 30 - i, sz - 6 - (i < 3 ? 0 : 1), i > 8 ? P.gray : P.green);
    const x = sx - 1 - i;
    const y = i < 5 ? 28 - i : 23;
    sink.fill(x, y, sz + 6, x + 1, y + 2, sz + 8, i > 7 ? P.gray : P.green);
  }
  ball(sink, sx - 13, 29, sz + 7, 3, (d) => (d > 2.9 ? P.sea : P.emerald));
}

/** What the loom does to the gate: the force field is gone. */
export function gateBlocks(): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let z = CZ - 4; z <= CZ + 4; z++) {
    const h = 11 - Math.floor(Math.abs(z - CZ) * 0.9);
    for (let y = 1; y <= h; y++) out.push([CX - WALL + 1, y, z]);
  }
  return out;
}
export const GATE_BLOCK = P.gglass;
