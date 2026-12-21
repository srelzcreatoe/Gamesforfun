// Overworld landmarks: Peter's apartment building and the five saga 5 battle sites.
// Pure, deterministic generators shared by the game (landmarks.ts) and the offline preview.
// Coordinates are relative to the structure's corner: x in [0, w), z in [0, d), y = 0 is the ground
// layer (the floor), buildings rise from y = 1. Blocks may carry states: 'minecraft:ladder[facing_direction=2]'.

export interface SV3 { x: number; y: number; z: number }

export interface StructSink {
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): void;
  set(x: number, y: number, z: number, block: string): void;
}

export type SiteKind = 'apartment' | 'trainyard' | 'quarry' | 'powerstation' | 'sewerlab' | 'tower';

export interface SiteInfo {
  kind: SiteKind;
  name: string;
  w: number;
  d: number;
  /** Height above ground to clear (and depth below for underground parts). */
  h: number;
  below: number;
  /** Where the villain appears and where the fight is centred. */
  arena: SV3;
  /** Loot chests: position and loot table. */
  chests: { pos: SV3; table: string }[];
  /** Barrels holding a backpack collectible. */
  packs: SV3[];
  /** The villain who waits here in saga 5 ('' for the apartment). */
  villain: string;
  /** Surface area cleared and given a foundation (x0, z0, x1, z1); the whole footprint if not set. */
  surface?: [number, number, number, number];
}

export const SITE_NAMES: Record<SiteKind, string> = {
  apartment: 'Parker Apartments', trainyard: 'Train Yard', quarry: 'Sand Quarry', powerstation: 'Power Station',
  sewerlab: 'Sewer Lab', tower: 'Osborn Tower',
};

const VILLAIN_OF: Record<SiteKind, string> = {
  apartment: '', trainyard: 'spidey:doc_ock', quarry: 'spidey:sandman', powerstation: 'spidey:electro',
  sewerlab: 'spidey:lizard', tower: 'spidey:goblin',
};

// --------------------------------------------------------------------------
// blocks
const A = 'minecraft:air';
const S = {
  brick: 'minecraft:brick_block',
  sbrick: 'minecraft:stone_bricks',
  mossy: 'minecraft:mossy_stone_bricks',
  cracked: 'minecraft:cracked_stone_bricks',
  chisel: 'minecraft:chiseled_stone_bricks',
  smooth: 'minecraft:smooth_stone',
  andesite: 'minecraft:polished_andesite',
  stone: 'minecraft:stone',
  dirt: 'minecraft:dirt',
  grass: 'minecraft:grass_block',
  gravel: 'minecraft:gravel',
  pane: 'minecraft:glass_pane',
  glass: 'minecraft:glass',
  bars: 'minecraft:iron_bars',
  iron: 'minecraft:iron_block',
  oak: 'minecraft:oak_planks',
  spruce: 'minecraft:spruce_planks',
  dark: 'minecraft:dark_oak_planks',
  fence: 'minecraft:spruce_fence',
  log: 'minecraft:stripped_spruce_log',
  oakLog: 'minecraft:oak_log',
  leaves: 'minecraft:oak_leaves[persistent_bit=true]',
  lantern: 'minecraft:lantern',
  hang: 'minecraft:lantern[hanging=true]',
  wallPost: 'minecraft:polished_blackstone_wall',
  black: 'minecraft:black_concrete',
  gray: 'minecraft:gray_concrete',
  lgray: 'minecraft:light_gray_concrete',
  white: 'minecraft:white_concrete',
  red: 'minecraft:red_concrete',
  blue: 'minecraft:blue_concrete',
  yellow: 'minecraft:yellow_concrete',
  orange: 'minecraft:orange_concrete',
  green: 'minecraft:green_concrete',
  lime: 'minecraft:lime_concrete',
  redWool: 'minecraft:red_wool',
  blueWool: 'minecraft:blue_wool',
  whiteWool: 'minecraft:white_wool',
  grayWool: 'minecraft:gray_wool',
  shelf: 'minecraft:bookshelf',
  table: 'minecraft:crafting_table',
  furnace: 'minecraft:furnace',
  cauldron: 'minecraft:cauldron',
  brewing: 'minecraft:brewing_stand',
  barrelUp: 'minecraft:barrel[facing_direction=1]',
  seaLantern: 'minecraft:sea_lantern',
  shroom: 'minecraft:shroomlight',
  froglight: 'minecraft:verdant_froglight',
  lamp: 'minecraft:redstone_lamp',
  quartz: 'minecraft:quartz_block',
  qpillar: 'minecraft:quartz_pillar',
  smoothQuartz: 'minecraft:smooth_quartz',
  cyanGlass: 'minecraft:cyan_stained_glass',
  lgrayGlass: 'minecraft:light_gray_stained_glass',
  limeGlass: 'minecraft:lime_stained_glass',
  greenGlass: 'minecraft:green_stained_glass',
  grayGlass: 'minecraft:gray_stained_glass',
  water: 'minecraft:water',
  sand: 'minecraft:sand',
  sandstone: 'minecraft:sandstone',
  smoothSand: 'minecraft:smooth_sandstone',
  cutSand: 'minecraft:cut_sandstone',
  chiselSand: 'minecraft:chiseled_sandstone',
  copper: 'minecraft:waxed_copper',
  oxCopper: 'minecraft:waxed_oxidized_copper',
  rod: 'minecraft:lightning_rod[facing_direction=1]',
  endRod: 'minecraft:end_rod[facing_direction=1]',
  slime: 'minecraft:slime',
  moss: 'minecraft:moss_block',
  mossyCobble: 'minecraft:mossy_cobblestone',
  cobble: 'minecraft:cobblestone',
  hay: 'minecraft:hay_block',
  terracotta: 'minecraft:orange_terracotta',
  railX: 'minecraft:rail[rail_direction=1]',
  coal: 'minecraft:coal_block',
  deepTiles: 'minecraft:deepslate_tiles',
  polDeep: 'minecraft:polished_deepslate',
  blackstoneBricks: 'minecraft:polished_blackstone_bricks',
  pot: 'minecraft:flower_pot',
};

function ladder(facing: number) {
  return `minecraft:ladder[facing_direction=${facing}]`;
}
function chest(dir: 'north' | 'south' | 'east' | 'west') {
  return `minecraft:chest["minecraft:cardinal_direction"=${dir}]`;
}
function stairs(id: string, dir: number, upside = false) {
  return `minecraft:${id}[weirdo_direction=${dir},upside_down_bit=${upside}]`;
}
function trapdoorFloor(id = 'iron_trapdoor') {
  return `minecraft:${id}[direction=0,open_bit=false,upside_down_bit=true]`;
}
function slab(id: string, top = false) {
  return `minecraft:${id}["minecraft:vertical_half"=${top ? 'top' : 'bottom'}]`;
}

/** Strips block states (for the preview renderer). */
export function baseId(b: string): string {
  const k = b.indexOf('[');
  return k < 0 ? b : b.slice(0, k);
}

class Rng {
  constructor(private s: number) { this.s = (Math.abs(s) % 2147483646) + 1; }
  next(): number { this.s = (this.s * 16807) % 2147483647; return (this.s - 1) / 2147483646; }
  int(a: number, b: number): number { return a + Math.floor(this.next() * (b - a + 1)); }
  pick<T>(arr: T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p: number): boolean { return this.next() < p; }
}

// shared bits ----------------------------------------------------------------
function box(s: StructSink, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, wall: string, inside = A) {
  s.fill(x0, y0, z0, x1, y1, z1, wall);
  if (x1 - x0 >= 2 && z1 - z0 >= 2 && y1 - y0 >= 2) s.fill(x0 + 1, y0 + 1, z0 + 1, x1 - 1, y1 - 1, z1 - 1, inside);
}

function streetLamp(s: StructSink, x: number, y: number, z: number, h = 4) {
  s.fill(x, y, z, x, y + h - 1, z, S.wallPost);
  s.set(x, y + h, z, S.blackstoneBricks);
  s.set(x, y + h - 1, z + 1, S.hang);
  s.set(x, y + h, z + 1, S.blackstoneBricks);
}

function tree(s: StructSink, x: number, y: number, z: number, h = 4, r = 2) {
  s.fill(x - r, y + h - 1, z - r, x + r, y + h, z + r, S.leaves);
  s.fill(x - 1, y + h + 1, z - 1, x + 1, y + h + 1, z + 1, S.leaves);
  s.set(x, y + h + 2, z, S.leaves);
  if (r >= 2) for (const [dx, dz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) s.set(x + dx, y + h, z + dz, A);
  s.fill(x, y, z, x, y + h, z, S.oakLog);
}

function parkedCar(s: StructSink, x: number, y: number, z: number, color: string, alongX = true) {
  const [lx, lz] = alongX ? [4, 1] : [1, 4];
  s.fill(x, y, z, x + lx, y, z + lz, color);
  s.fill(x + (alongX ? 1 : 0), y + 1, z + (alongX ? 0 : 1), x + lx - (alongX ? 1 : 0), y + 1, z + lz - (alongX ? 0 : 1), S.grayGlass);
  s.set(x, y, z, S.black);
  s.set(x + lx, y, z + lz, S.black);
  s.set(x + (alongX ? lx : 0), y, z + (alongX ? 0 : lz), S.black);
  s.set(x + (alongX ? 0 : lx), y, z + (alongX ? lz : 0), S.black);
}

// ============================================================================
// Parker Apartments: a five-storey Queens walk-up with a fire escape, a water tower and Peter's room.
const AP_W = 25, AP_D = 22;

function* apartment(s: StructSink): Generator<number, void, unknown> {
  // street, sidewalk and back alley
  s.fill(0, 0, 0, AP_W - 1, 0, AP_D - 1, S.smooth);
  s.fill(0, 0, 0, AP_W - 1, 0, 1, S.gray);
  s.fill(0, 0, 2, AP_W - 1, 0, 2, S.sbrick);
  for (let x = 2; x < AP_W - 2; x += 6) s.set(x, 0, 0, S.yellow);
  // the building: x 2..22, z 5..18
  const x0 = 2, x1 = 22, z0 = 5, z1 = 18;
  const FLOORS = 5, FH = 4;
  const top = FLOORS * FH;
  s.fill(x0, 1, z0, x1, top, z1, S.brick);
  s.fill(x0 + 1, 1, z0 + 1, x1 - 1, top, z1 - 1, A);
  // corner piers and floor bands in stone
  for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) s.fill(cx, 1, cz, cx, top, cz, S.sbrick);
  for (let f = 1; f <= FLOORS; f++) {
    const y = f * FH;
    s.fill(x0, y, z0, x1, y, z0, S.sbrick);
    s.fill(x0, y, z1, x1, y, z1, S.sbrick);
    s.fill(x0, y, z0, x0, y, z1, S.sbrick);
    s.fill(x1, y, z0, x1, y, z1, S.sbrick);
    // the floor slab of the storey above (oak inside)
    if (f < FLOORS) s.fill(x0 + 1, y, z0 + 1, x1 - 1, y, z1 - 1, S.oak);
  }
  // roof slab, parapet and cornice
  s.fill(x0, top + 1, z0, x1, top + 1, z1, S.sbrick);
  s.fill(x0 + 1, top + 1, z0 + 1, x1 - 1, top + 1, z1 - 1, S.polDeep);
  s.fill(x0, top + 2, z0, x1, top + 2, z1, S.brick);
  s.fill(x0 + 1, top + 2, z0 + 1, x1 - 1, top + 2, z1 - 1, A);
  s.fill(x0 - 1, top, z0 - 1, x1 + 1, top, z0 - 1, slab('stone_brick_slab', true));
  // ground floor lobby: stone, glass door front
  s.fill(x0 + 1, 0, z0 + 1, x1 - 1, 0, z1 - 1, S.andesite);
  s.fill(11, 1, z0, 13, 3, z0, A);
  s.fill(11, 1, z0, 11, 3, z0, S.pane);
  s.fill(13, 1, z0, 13, 3, z0, S.pane);
  s.fill(10, 4, z0 - 1, 14, 4, z0 - 1, slab('dark_oak_slab', false));
  s.set(12, 3, z0 - 1, S.hang);
  s.set(12, 0, z0 - 1, S.sbrick);
  // storefront windows on the ground floor
  for (const wx of [4, 7, 17, 20]) s.fill(wx - 1, 1, z0, wx + 1, 3, z0, S.pane);
  yield 0.15;
  // upper windows (front and back), two tall, with stone lintels and sills
  for (let f = 1; f < FLOORS; f++) {
    const y = f * FH + 1;
    for (let wx = x0 + 2; wx <= x1 - 2; wx += 3) {
      for (const wz of [z0, z1]) {
        s.fill(wx, y, wz, wx, y + 1, wz, S.pane);
        s.set(wx, y + 2, wz, S.sbrick);
      }
      s.set(wx, y - 1, z0 - 1, slab('stone_brick_slab', true));
    }
    for (let wz = z0 + 3; wz <= z1 - 3; wz += 4) {
      for (const wx of [x0, x1]) s.fill(wx, y, wz, wx, y + 1, wz, S.pane);
    }
  }
  yield 0.3;
  // stairwell: a ladder shaft at the back-left corner through every floor up to the roof
  for (let f = 1; f <= FLOORS; f++) s.set(x0 + 1, f * FH, z1 - 1, A);
  s.set(x0 + 1, top + 1, z1 - 1, trapdoorFloor('spruce_trapdoor'));
  s.fill(x0 + 1, 1, z1 - 1, x0 + 1, top, z1 - 1, ladder(2));
  // apartments: a wall down the middle and a corridor along the back on floors 1-4
  for (let f = 1; f < FLOORS; f++) {
    const y = f * FH + 1;
    s.fill(12, y, z0 + 1, 12, y + 2, z1 - 4, S.white);
    s.fill(x0 + 1, y, z1 - 4, x1 - 1, y + 2, z1 - 4, S.white);
    s.fill(6, y, z1 - 4, 7, y + 1, z1 - 4, A);
    s.fill(17, y, z1 - 4, 18, y + 1, z1 - 4, A);
    s.set(12, y + 2, z1 - 2, S.hang);
    // ceiling light in every flat
    s.set(7, y + 2, z0 + 4, S.hang);
    s.set(17, y + 2, z0 + 4, S.hang);
  }
  yield 0.45;
  // furnish the flats (kitchen, couch, beds) on floors 1, 2 and 4; Peter lives on floor 3, right side
  const flat = (f: number, left: boolean, k: number) => {
    const y = f * FH + 1;
    const ax = left ? x0 + 1 : 13, bx = left ? 11 : x1 - 1;
    // kitchen counter along the side wall
    s.fill(ax, y, z1 - 5, ax + 3, y, z1 - 5, S.dark);
    s.set(ax, y, z1 - 5, S.furnace);
    s.set(ax + 1, y, z1 - 5, S.cauldron);
    // couch
    s.fill(bx - 3, y, z0 + 1, bx - 1, y, z0 + 1, k % 2 ? S.grayWool : S.blueWool);
    // rug
    s.fill(ax + 3, y, z0 + 3, bx - 3, y, z0 + 5, k % 2 ? 'minecraft:red_carpet' : 'minecraft:light_gray_carpet');
    // a bed against the corridor wall
    s.set(bx - 1, y, z1 - 6, S.redWool.replace('red', k % 2 ? 'cyan' : 'brown'));
    s.set(bx - 2, y, z1 - 6, S.whiteWool);
    s.set(ax + 1, y, z0 + 1, S.pot);
  };
  for (const f of [1, 2, 4]) {
    flat(f, true, f);
    flat(f, false, f + 1);
  }
  // Peter's room (floor 3, right): bed, desk with a computer, bookshelves, posters and his stash
  {
    const y = 3 * FH + 1;
    flat(3, true, 3);
    s.fill(14, y, z0 + 1, 15, y, z0 + 1, S.redWool);
    s.set(16, y, z0 + 1, S.whiteWool);
    s.fill(13, y, z0 + 3, 17, y, z0 + 4, 'minecraft:blue_carpet');
    // desk: crafting table, a black "monitor" and a lamp
    s.fill(19, y, z0 + 1, 21, y, z0 + 1, S.dark);
    s.set(20, y + 1, z0 + 1, S.black);
    s.set(21, y + 1, z0 + 1, S.lantern);
    s.set(19, y + 1, z0 + 1, S.pot);
    s.fill(x1 - 1, y, z0 + 3, x1 - 1, y + 2, z0 + 6, S.shelf);
    // posters: red/blue squares on the wall
    s.set(14, y + 2, z0 + 1, S.red);
    s.set(15, y + 2, z0 + 1, S.blue);
    // Peter's window opens onto the fire escape
    s.fill(17, y, z0, 17, y + 1, z0, A);
    // the stash (in the closet) and a homemade-suit workbench
    s.fill(13, y, z1 - 6, 14, y + 2, z1 - 6, S.spruce);
    s.set(13, y, z1 - 5, chest('south'));
    s.set(x1 - 1, y, z1 - 5, S.table);
  }
  yield 0.6;
  // fire escape on the front: platforms at every floor, ladders between, railings
  const fx0 = 15, fx1 = 20, fz = z0 - 2;
  for (let f = 1; f < FLOORS; f++) {
    const y = f * FH;
    s.fill(fx0, y, fz, fx1, y, fz + 1, trapdoorFloor());
    s.fill(fx0, y + 1, fz, fx1, y + 1, fz, S.bars);
    s.set(fx0, y + 1, fz + 1, S.bars);
    s.set(fx1, y + 1, fz + 1, S.bars);
  }
  // ladders up through the platforms (placed after them so each passes through the grate above)
  for (let f = 1; f < FLOORS - 1; f++) s.fill(fx1 - 1, f * FH + 1, fz + 1, fx1 - 1, (f + 1) * FH, fz + 1, ladder(2));
  // drop ladder from the sidewalk to the first platform
  s.fill(fx0 + 1, 1, fz + 1, fx0 + 1, FH, fz + 1, ladder(2));
  yield 0.7;
  // rooftop: water tower on steel legs, vents, an antenna and a chair
  const tx = 7, tz = 12, ty = top + 2;
  for (const [lx, lz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) s.fill(tx + lx, ty, tz + lz, tx + lx, ty + 3, tz + lz, S.fence);
  s.fill(tx - 2, ty + 4, tz - 2, tx + 2, ty + 4, tz + 2, S.spruce);
  for (let y = ty + 5; y <= ty + 9; y++) {
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        const r = Math.hypot(dx, dz);
        if (r <= 3.2 && r > 2.2) s.set(tx + dx, y, tz + dz, y === ty + 7 ? S.log : S.spruce);
      }
    }
  }
  for (let k = 0; k < 3; k++) {
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        const r = Math.hypot(dx, dz);
        if (r <= 3.2 - k * 1.2) s.set(tx + dx, ty + 10 + k, tz + dz, k === 2 ? S.spruce : S.dark);
      }
    }
  }
  s.fill(17, ty, 9, 18, ty + 1, 10, S.iron);
  s.fill(20, ty, 15, 20, ty + 6, 15, S.bars);
  s.set(20, ty + 7, 15, S.endRod);
  s.set(15, ty, 15, S.barrelUp);
  s.set(16, ty, 16, stairs('dark_oak_stairs', 1));
  yield 0.85;
  // street furniture: lamps, trees in planters, a hydrant, trash cans and a parked car
  streetLamp(s, 1, 1, 3);
  streetLamp(s, AP_W - 1, 1, 3);
  for (const x of [6, 22]) {
    s.fill(x - 1, 0, 3, x + 1, 0, 3, S.grass);
    tree(s, x, 1, 3, 4, 1);
  }
  s.set(9, 1, 3, S.red);
  s.set(9, 2, 3, slab('red_sandstone_slab'));
  s.set(14, 1, 4, S.cauldron);
  s.set(10, 1, 4, S.cauldron);
  parkedCar(s, 13, 1, 0, S.yellow);
  // back alley: dumpster and the alley door
  s.fill(4, 1, z1 + 1, 6, 2, z1 + 2, S.green);
  s.fill(4, 3, z1 + 1, 6, 3, z1 + 2, slab('dark_oak_slab'));
  s.fill(15, 1, z1, 16, 2, z1, A);
  yield 1;
}

function apartmentInfo(): SiteInfo {
  return {
    kind: 'apartment', name: SITE_NAMES.apartment, w: AP_W, d: AP_D, h: 36, below: 0,
    arena: { x: 12, y: 1, z: 3 },
    chests: [
      { pos: { x: 13, y: 13, z: 13 }, table: 'stash' },
    ],
    packs: [{ x: 15, y: 22, z: 15 }],
    villain: '',
  };
}

// ============================================================================
// Train Yard (Doctor Octopus): three tracks, two subway cars, a derailed car, a platform and a signal hut.
const TY_W = 44, TY_D = 30;

function subwayCar(s: StructSink, x: number, y: number, z: number, len: number, wrecked = false) {
  // body
  box(s, x, y, z, x + len - 1, y + 3, z + 3, S.lgray);
  s.fill(x, y + 3, z, x + len - 1, y + 3, z + 3, S.iron);
  // stripe and windows
  s.fill(x, y + 1, z, x + len - 1, y + 1, z, S.red);
  s.fill(x, y + 1, z + 3, x + len - 1, y + 1, z + 3, S.red);
  for (let k = 2; k < len - 2; k += 3) {
    s.fill(x + k, y + 2, z, x + k + 1, y + 2, z, S.grayGlass);
    s.fill(x + k, y + 2, z + 3, x + k + 1, y + 2, z + 3, S.grayGlass);
  }
  // open doors and headlights
  s.fill(x + Math.floor(len / 2), y + 1, z, x + Math.floor(len / 2), y + 2, z, A);
  s.set(x, y + 1, z + 1, S.seaLantern);
  s.set(x, y + 1, z + 2, S.seaLantern);
  // wheels
  s.fill(x + 1, y - 1, z, x + 2, y - 1, z, S.black);
  s.fill(x + len - 3, y - 1, z, x + len - 2, y - 1, z, S.black);
  s.fill(x + 1, y - 1, z + 3, x + 2, y - 1, z + 3, S.black);
  s.fill(x + len - 3, y - 1, z + 3, x + len - 2, y - 1, z + 3, S.black);
  if (wrecked) {
    s.fill(x + len - 4, y + 2, z, x + len - 1, y + 3, z + 1, A);
    s.set(x + len - 2, y + 1, z, S.coal);
  }
}

function* trainyard(s: StructSink): Generator<number, void, unknown> {
  const r = new Rng(7);
  s.fill(0, 0, 0, TY_W - 1, 0, TY_D - 1, S.gravel);
  for (let x = 0; x < TY_W; x++) for (let z = 0; z < TY_D; z++) if (r.chance(0.12)) s.set(x, 0, z, S.andesite);
  // three tracks along x: sleepers (spruce) + rails
  for (const tz of [5, 12, 22]) {
    for (let x = 0; x < TY_W; x += 2) s.fill(x, 0, tz - 1, x, 0, tz + 1, S.spruce);
    s.fill(0, 1, tz, TY_W - 1, 1, tz, S.railX);
  }
  yield 0.2;
  // a two-car train on track 1, a car derailed across track 3
  subwayCar(s, 6, 2, 3, 13);
  subwayCar(s, 20, 2, 3, 13);
  s.fill(19, 2, 4, 19, 2, 5, S.black);
  // derailed: lying on its side (a low long box), rammed into a crate pile
  box(s, 24, 1, 19, 37, 4, 24, S.lgray);
  s.fill(24, 2, 19, 37, 2, 19, S.red);
  for (let k = 26; k < 36; k += 3) s.fill(k, 3, 24, k + 1, 3, 24, S.grayGlass);
  s.fill(24, 3, 19, 27, 4, 22, A);
  for (const [cx, cz] of [[38, 18], [39, 20], [38, 22], [40, 19]]) {
    s.fill(cx, 1, cz, cx + 1, 2, cz + 1, S.log);
  }
  s.fill(39, 3, 19, 39, 3, 20, S.log);
  yield 0.45;
  // platform with a canopy along the north side
  s.fill(2, 0, 8, TY_W - 3, 1, 9, S.smooth);
  s.fill(2, 1, 8, TY_W - 3, 1, 8, S.yellow);
  for (let x = 4; x < TY_W - 3; x += 6) {
    s.fill(x, 2, 9, x, 5, 9, S.blackstoneBricks);
  }
  s.fill(2, 6, 8, TY_W - 3, 6, 10, slab('blackstone_slab'));
  for (let x = 4; x < TY_W - 3; x += 6) s.set(x, 5, 8, S.hang);
  for (let x = 7; x < TY_W - 3; x += 12) s.set(x, 1, 10, stairs('stone_brick_stairs', 3));
  yield 0.6;
  // signal hut with the loot chest, signal posts, floodlights
  box(s, 2, 1, 15, 7, 5, 19, S.brick);
  s.fill(3, 5, 16, 6, 5, 18, S.dark);
  s.fill(2, 1, 17, 2, 2, 17, A);
  s.fill(4, 3, 15, 5, 3, 15, S.pane);
  s.fill(7, 3, 16, 7, 3, 18, S.pane);
  s.set(6, 1, 18, chest('west'));
  s.set(3, 1, 18, S.table);
  s.set(5, 4, 17, S.hang);
  for (const sx of [12, 32]) {
    s.fill(sx, 1, 15, sx, 5, 15, S.wallPost);
    s.set(sx, 6, 15, S.red);
    s.set(sx, 7, 15, S.lamp);
  }
  for (const [lx, lz] of [[1, 1], [TY_W - 2, 1], [1, TY_D - 2], [TY_W - 2, TY_D - 2]]) {
    s.fill(lx, 1, lz, lx, 7, lz, S.bars);
    s.fill(lx, 8, lz, lx, 8, lz, S.seaLantern);
  }
  // scattered barrels, tyres and a broken signal mast
  for (const [bx, bz] of [[30, 15], [31, 15], [30, 16], [14, 26], [15, 27]]) s.set(bx, 1, bz, S.barrelUp);
  s.set(10, 1, 27, S.coal);
  s.fill(40, 1, 6, 40, 1, 12, S.wallPost.replace('polished_blackstone_wall', 'cobblestone_wall'));
  yield 1;
}

function trainyardInfo(): SiteInfo {
  return {
    kind: 'trainyard', name: SITE_NAMES.trainyard, w: TY_W, d: TY_D, h: 14, below: 0,
    arena: { x: 22, y: 1, z: 16 },
    chests: [{ pos: { x: 6, y: 1, z: 18 }, table: 'site' }],
    packs: [{ x: 31, y: 1, z: 16 }],
    villain: VILLAIN_OF.trainyard,
  };
}

// ============================================================================
// Sand Quarry (Sandman): a stepped pit, sand dunes, a crane over the pit and a site office.
const QY_W = 40, QY_D = 40;

function* quarry(s: StructSink): Generator<number, void, unknown> {
  const r = new Rng(11);
  const cx = 20, cz = 20;
  s.fill(0, 0, 0, QY_W - 1, 0, QY_D - 1, S.sand);
  // terraces: each ring one block lower, 2 wide
  const dist = (x: number, z: number) => {
    const m = Math.max(Math.abs(x - cx), Math.abs(z - cz));
    return m * 0.6 + Math.hypot(x - cx, z - cz) * 0.4;
  };
  for (let k = 1; k <= 6; k++) {
    const rad = 18 - k * 2;
    for (let x = 0; x < QY_W; x++) {
      for (let z = 0; z < QY_D; z++) {
        const d = dist(x, z);
        if (d > rad) continue;
        s.fill(x, -k + 1, z, x, 0, z, A);
        s.set(x, -k, z, d > rad - 1 ? S.cutSand : k % 2 ? S.smoothSand : S.sandstone);
      }
    }
    yield k * 0.07;
  }
  // pit floor: sand with darker patches
  for (let x = cx - 6; x <= cx + 6; x++) {
    for (let z = cz - 6; z <= cz + 6; z++) s.set(x, -6, z, r.chance(0.2) ? S.terracotta : S.sand);
  }
  // dunes around the rim
  for (let n = 0; n < 9; n++) {
    const a = (n / 9) * Math.PI * 2;
    const dx = Math.round(cx + Math.cos(a) * 17), dz = Math.round(cz + Math.sin(a) * 17);
    const h = r.int(1, 2);
    for (let y = 1; y <= h; y++) {
      const rr = h - y + 1;
      s.fill(dx - rr, y, dz - rr, dx + rr, y, dz + rr, S.sand);
    }
  }
  yield 0.5;
  // the crane: a yellow lattice tower on the rim with a long jib over the pit
  const kx = 4, kz = 4;
  for (let y = 1; y <= 22; y++) {
    for (const [dx, dz] of [[0, 0], [2, 0], [0, 2], [2, 2]]) s.set(kx + dx, y, kz + dz, S.yellow);
    if (y % 3 === 0) {
      s.fill(kx, y, kz, kx + 2, y, kz, S.bars);
      s.fill(kx, y, kz + 2, kx + 2, y, kz + 2, S.bars);
    }
  }
  s.fill(kx - 1, 23, kz - 1, kx + 3, 24, kz + 3, S.yellow);
  s.fill(kx, 25, kz + 1, kx + 1, 25, kz + 1, S.orange);
  for (let k = 0; k < 18; k++) s.set(kx + 3 + k, 24, kz + 3 + k, S.yellow);
  for (let k = 0; k < 3; k++) s.set(kx - 1 - k, 24, kz - 1 - k, S.yellow);
  s.fill(0, 22, 0, 1, 23, 1, S.iron);
  // hanging hook and a sand bucket over the pit
  s.fill(21, 14, 21, 21, 23, 21, S.bars);
  s.fill(20, 11, 20, 22, 13, 22, S.iron);
  s.fill(21, 13, 21, 21, 13, 21, S.sand);
  yield 0.7;
  // site office: a portacabin with the loot chest
  box(s, 30, 1, 2, 37, 4, 6, S.white);
  s.fill(30, 4, 2, 37, 4, 6, S.gray);
  s.fill(33, 1, 2, 33, 2, 2, A);
  s.fill(35, 2, 2, 36, 2, 2, S.pane);
  s.set(36, 1, 5, chest('west'));
  s.set(31, 1, 5, S.table);
  s.set(34, 3, 4, S.hang);
  // stacked sand bags
  for (const [bx, bz] of [[3, 34], [4, 34], [3, 35], [36, 35]]) s.set(bx, 1, bz, S.hay);
  s.set(5, 1, 35, S.barrelUp);
  // floodlights
  for (const [lx, lz] of [[1, 18], [38, 18], [18, 38]]) {
    s.fill(lx, 1, lz, lx, 6, lz, S.wallPost);
    s.set(lx, 7, lz, S.seaLantern);
  }
  yield 1;
}

function quarryInfo(): SiteInfo {
  return {
    kind: 'quarry', name: SITE_NAMES.quarry, w: QY_W, d: QY_D, h: 28, below: 8,
    arena: { x: 20, y: -5, z: 20 },
    chests: [{ pos: { x: 36, y: 1, z: 5 }, table: 'site' }],
    packs: [{ x: 5, y: 1, z: 35 }],
    villain: VILLAIN_OF.quarry,
  };
}

// ============================================================================
// Power Station (Electro): fenced substation, transformers with copper coils, a tesla coil and pylons.
const PS_W = 38, PS_D = 32;

function transformer(s: StructSink, x: number, z: number) {
  s.fill(x, 1, z, x + 3, 3, z + 2, S.lgray);
  s.fill(x, 2, z - 1, x + 3, 2, z - 1, S.iron);
  for (let k = 0; k < 4; k++) s.set(x + k, 4, z + 1, k % 2 ? S.copper : S.oxCopper);
  s.set(x, 5, z + 1, S.rod);
  s.set(x + 3, 5, z + 1, S.rod);
  s.fill(x + 1, 1, z + 3, x + 2, 1, z + 3, S.yellow);
}

function pylon(s: StructSink, x: number, z: number, h: number) {
  for (let y = 1; y <= h; y++) {
    const w = y < h * 0.5 ? 1 : 0;
    for (const [dx, dz] of [[-w, -w], [w, -w], [-w, w], [w, w]]) s.set(x + dx, y, z + dz, S.bars);
  }
  s.fill(x - 3, h, z, x + 3, h, z, S.iron);
  s.set(x - 3, h - 1, z, S.endRod.replace('facing_direction=1', 'facing_direction=0'));
  s.set(x + 3, h - 1, z, S.endRod.replace('facing_direction=1', 'facing_direction=0'));
}

function* powerstation(s: StructSink): Generator<number, void, unknown> {
  s.fill(0, 0, 0, PS_W - 1, 0, PS_D - 1, S.gravel);
  s.fill(3, 0, 3, PS_W - 4, 0, PS_D - 4, S.lgray);
  // warning stripes around the pad
  for (let x = 3; x <= PS_W - 4; x++) {
    s.set(x, 0, 3, x % 2 ? S.yellow : S.black);
    s.set(x, 0, PS_D - 4, x % 2 ? S.yellow : S.black);
  }
  // fence with a gate
  for (let x = 1; x < PS_W - 1; x++) {
    s.fill(x, 1, 1, x, 3, 1, S.bars);
    s.fill(x, 1, PS_D - 2, x, 3, PS_D - 2, S.bars);
  }
  for (let z = 1; z < PS_D - 1; z++) {
    s.fill(1, 1, z, 1, 3, z, S.bars);
    s.fill(PS_W - 2, 1, z, PS_W - 2, 3, z, S.bars);
  }
  for (let x = 1; x < PS_W - 1; x += 6) s.fill(x, 1, 1, x, 4, 1, S.wallPost);
  s.fill(17, 1, 1, 20, 3, 1, A);
  yield 0.25;
  // transformers in two rows
  for (const tx of [6, 12, 24, 30]) {
    transformer(s, tx, 6);
    transformer(s, tx, 22);
  }
  yield 0.5;
  // the tesla coil in the middle: copper base, end-rod mast, glowing crown
  const cx = 19, cz = 15;
  s.fill(cx - 2, 1, cz - 2, cx + 2, 1, cz + 2, S.copper);
  s.fill(cx - 1, 2, cz - 1, cx + 1, 3, cz + 1, S.oxCopper);
  s.fill(cx, 4, cz, cx, 9, cz, S.iron);
  for (let y = 5; y <= 9; y += 2) {
    s.set(cx - 1, y, cz, S.copper);
    s.set(cx + 1, y, cz, S.copper);
    s.set(cx, y, cz - 1, S.copper);
    s.set(cx, y, cz + 1, S.copper);
  }
  s.fill(cx - 1, 10, cz - 1, cx + 1, 10, cz + 1, S.seaLantern);
  s.set(cx, 11, cz, S.rod);
  yield 0.65;
  // control building with the loot chest
  box(s, 26, 1, 12, 34, 6, 18, S.white);
  s.fill(26, 6, 12, 34, 6, 18, S.gray);
  s.fill(26, 1, 15, 26, 3, 15, A);
  for (let z = 13; z <= 17; z += 2) s.set(34, 3, z, S.pane);
  s.fill(28, 3, 12, 32, 3, 12, S.pane);
  s.fill(29, 1, 17, 32, 1, 17, S.lamp);
  s.fill(29, 2, 17, 32, 2, 17, S.grayGlass);
  s.set(33, 1, 13, chest('west'));
  s.set(30, 5, 15, S.hang);
  // pylons outside, sparking
  pylon(s, 4, 15, 14);
  pylon(s, 9, 28, 12);
  // floodlights and warning signs (yellow/black)
  for (const [lx, lz] of [[3, 3], [PS_W - 4, 3], [3, PS_D - 4], [PS_W - 4, PS_D - 4]]) {
    s.fill(lx, 1, lz, lx, 5, lz, S.wallPost);
    s.set(lx, 6, lz, S.seaLantern);
  }
  s.set(16, 2, 1, S.yellow);
  s.set(21, 2, 1, S.yellow);
  s.set(10, 1, 14, S.barrelUp);
  yield 1;
}

function powerInfo(): SiteInfo {
  return {
    kind: 'powerstation', name: SITE_NAMES.powerstation, w: PS_W, d: PS_D, h: 18, below: 0,
    arena: { x: 18, y: 1, z: 11 },
    chests: [{ pos: { x: 33, y: 1, z: 13 }, table: 'site' }],
    packs: [{ x: 10, y: 1, z: 14 }],
    villain: VILLAIN_OF.powerstation,
  };
}

// ============================================================================
// Sewer Lab (Lizard): a manhole kiosk on the street; a ladder down to a flooded tunnel lab with tanks.
const SL_W = 30, SL_D = 24, SL_DEPTH = 14;

function* sewerlab(s: StructSink): Generator<number, void, unknown> {
  const r = new Rng(23);
  // street level: a small paved square with the manhole kiosk (the rest of the ground is left alone)
  s.fill(1, 0, 1, 11, 0, 11, S.gray);
  s.fill(2, 0, 2, 10, 0, 10, S.smooth);
  streetLamp(s, 2, 1, 2, 4);
  s.fill(9, 1, 9, 10, 2, 10, S.green);
  s.set(10, 1, 2, S.cauldron);
  box(s, 4, 0, 4, 8, 5, 8, S.brick);
  s.fill(5, 5, 5, 7, 5, 7, S.sbrick);
  s.fill(6, 1, 4, 6, 3, 4, A);
  s.set(6, 4, 4, S.seaLantern);
  s.set(6, 4, 6, S.hang);
  const by = -SL_DEPTH;
  yield 0.2;
  // the lab: a stone-brick hall, x 2..27, z 3..20, 7 high
  const y0 = by - 1, y1 = by + 7;
  s.fill(1, y0, 2, SL_W - 2, y1, SL_D - 3, S.sbrick);
  s.fill(2, y0 + 1, 3, SL_W - 3, y1 - 1, SL_D - 4, A);
  for (let x = 1; x < SL_W - 1; x++) for (let z = 2; z < SL_D - 2; z++) {
    if (r.chance(0.18)) s.set(x, y0, z, S.mossy);
    if (r.chance(0.08)) s.set(x, y1, z, S.cracked);
  }
  // the shaft: from the kiosk floor down through the hall ceiling, a ladder all the way
  s.fill(5, y1, 5, 7, -1, 7, S.sbrick);
  s.fill(6, y0 + 1, 5, 6, y1 - 1, 5, S.sbrick);
  s.fill(6, y1, 6, 6, 0, 6, A);
  s.fill(6, y0 + 1, 6, 6, 0, 6, ladder(3));
  yield 0.45;
  // central water channel with walkways and bridges
  s.fill(2, y0, 11, SL_W - 3, y0, 13, S.sbrick);
  s.fill(2, y0 - 1, 11, SL_W - 3, y0 - 1, 13, S.sbrick);
  s.fill(2, y0, 11, SL_W - 3, y0, 13, S.water);
  for (const bx of [9, 20]) s.fill(bx, y0 + 1, 11, bx + 1, y0 + 1, 13, slab('stone_brick_slab'));
  // arches along the walls
  for (let x = 4; x < SL_W - 3; x += 5) {
    s.fill(x, y0 + 1, 3, x, y1 - 1, 3, S.chisel);
    s.fill(x, y0 + 1, SL_D - 4, x, y1 - 1, SL_D - 4, S.chisel);
    s.set(x, y1 - 1, 4, S.seaLantern);
    s.set(x, y1 - 1, SL_D - 5, S.seaLantern);
  }
  yield 0.6;
  // the lab: specimen tanks (green glass around slime), benches with brewing stands, a cage
  for (const tx of [14, 18, 22]) {
    s.fill(tx, y0 + 1, 16, tx + 1, y0 + 3, 17, S.greenGlass);
    s.fill(tx, y0 + 1, 16, tx, y0 + 2, 16, S.slime);
    s.fill(tx, y0 + 4, 16, tx + 1, y0 + 4, 17, S.iron);
    s.set(tx, y0, 16, S.froglight);
  }
  s.fill(12, y0 + 1, 5, 24, y0 + 1, 5, S.dark);
  for (let x = 13; x <= 23; x += 3) s.set(x, y0 + 2, 5, S.brewing);
  s.set(16, y0 + 2, 5, S.cauldron);
  s.fill(24, y0 + 1, 8, 26, y0 + 4, 9, S.bars);
  s.set(25, y0 + 1, 8, A);
  s.set(25, y0 + 1, 9, S.moss);
  s.set(3, y0 + 1, 18, chest('east'));
  s.set(3, y0 + 1, 16, S.table);
  s.set(26, y0 + 1, 18, S.barrelUp);
  // moss and goo
  for (let n = 0; n < 30; n++) {
    const x = r.int(2, SL_W - 3), z = r.int(3, SL_D - 4);
    if (z >= 11 && z <= 13) continue;
    s.set(x, y0, z, r.chance(0.5) ? S.moss : S.mossyCobble);
  }
  yield 1;
}

function sewerInfo(): SiteInfo {
  const y = -SL_DEPTH;
  return {
    kind: 'sewerlab', name: SITE_NAMES.sewerlab, w: SL_W, d: SL_D, h: 8, below: SL_DEPTH + 3, surface: [1, 1, 11, 11],
    arena: { x: 16, y: y, z: 8 },
    chests: [{ pos: { x: 3, y: y, z: 18 }, table: 'site' }],
    packs: [{ x: 26, y: y, z: 18 }],
    villain: VILLAIN_OF.sewerlab,
  };
}

// ============================================================================
// Osborn Tower (Green Goblin): a glass skyscraper with a lit crown, a helipad and a plaza with a fountain.
const OT_W = 36, OT_D = 38;

function* tower(s: StructSink): Generator<number, void, unknown> {
  // plaza
  s.fill(0, 0, 0, OT_W - 1, 0, OT_D - 1, S.andesite);
  for (let x = 0; x < OT_W; x += 4) for (let z = 0; z < OT_D; z += 4) s.set(x, 0, z, S.smoothQuartz);
  // fountain
  const fx = 18, fz = 10;
  for (let x = fx - 4; x <= fx + 4; x++) {
    for (let z = fz - 4; z <= fz + 4; z++) {
      const d = Math.hypot(x - fx, z - fz);
      if (d <= 4.4 && d > 3.4) s.set(x, 1, z, S.quartz);
      else if (d <= 3.4) s.set(x, 0, z, S.water);
    }
  }
  s.fill(fx, 1, fz, fx, 3, fz, S.qpillar);
  s.set(fx, 4, fz, S.seaLantern);
  // planters with trees
  for (const [tx, tz] of [[4, 4], [OT_W - 5, 4], [4, 15], [OT_W - 5, 15]]) {
    s.fill(tx - 1, 1, tz - 1, tx + 1, 1, tz + 1, S.smoothQuartz);
    s.set(tx, 1, tz, S.grass);
    tree(s, tx, 2, tz, 4);
  }
  for (const lx of [9, 27]) streetLamp(s, lx, 1, 2, 5);
  yield 0.15;
  // the tower: x 11..25, z 21..35, 44 high
  const x0 = 11, x1 = 25, z0 = 21, z1 = 35, H = 44;
  s.fill(x0, 1, z0, x1, H, z1, S.cyanGlass);
  s.fill(x0 + 1, 1, z0 + 1, x1 - 1, H, z1 - 1, A);
  for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) s.fill(cx, 1, cz, cx, H + 2, cz, S.qpillar);
  for (let k = x0 + 4; k <= x1 - 4; k += 4) {
    s.fill(k, 1, z0, k, H, z0, S.lgrayGlass);
    s.fill(k, 1, z1, k, H, z1, S.lgrayGlass);
  }
  for (let y = 4; y <= H; y += 4) {
    s.fill(x0, y, z0, x1, y, z1, S.smoothQuartz);
    if (y < H) s.fill(x0 + 1, y, z0 + 1, x1 - 1, y, z1 - 1, S.quartz);
    yield 0.15 + (y / H) * 0.5;
  }
  // lobby: big glass entrance, reception desk, the loot chest and a statue plinth
  s.fill(16, 1, z0, 20, 3, z0, A);
  s.fill(15, 1, z0 + 4, 21, 1, z0 + 4, S.smoothQuartz);
  s.set(18, 2, z0 + 4, S.lime);
  s.set(22, 1, z0 + 10, chest('west'));
  s.fill(13, 1, z0 + 11, 13, 3, z0 + 11, S.qpillar);
  s.set(13, 4, z0 + 11, S.green);
  for (let y = 3; y < H; y += 4) s.set(18, y, 28, S.hang);
  // ladder shaft up the back to the roof
  s.fill(x1 - 1, 1, z1, x1 - 1, H, z1, S.qpillar);
  for (let y = 4; y <= H; y += 4) s.set(x1 - 1, y, z1 - 1, A);
  s.fill(x1 - 1, 1, z1 - 1, x1 - 1, H, z1 - 1, ladder(2));
  yield 0.75;
  // crown: stepped green-lit top and a helipad
  s.fill(x0 - 1, H + 1, z0 - 1, x1 + 1, H + 1, z1 + 1, S.smoothQuartz);
  s.fill(x0, H + 2, z0, x1, H + 2, z1, S.limeGlass);
  s.fill(x0 + 1, H + 2, z0 + 1, x1 - 1, H + 2, z1 - 1, A);
  s.fill(x0 + 1, H + 1, z0 + 1, x1 - 1, H + 1, z1 - 1, S.gray);
  s.set(x1 - 1, H + 1, z1 - 1, trapdoorFloor('spruce_trapdoor'));
  // the H
  const hx = 18, hz = 28;
  s.fill(hx - 2, H + 1, hz - 3, hx - 2, H + 1, hz + 3, S.yellow);
  s.fill(hx + 2, H + 1, hz - 3, hx + 2, H + 1, hz + 3, S.yellow);
  s.fill(hx - 2, H + 1, hz, hx + 2, H + 1, hz, S.yellow);
  for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) s.set(cx, H + 3, cz, S.seaLantern);
  // green light strips up the corners (the tower's signature glow)
  for (let y = 6; y < H; y += 8) {
    for (const [cx, cz] of [[x0 - 1, z0], [x1 + 1, z0], [x0 - 1, z1], [x1 + 1, z1]]) s.set(cx, y, cz, S.froglight);
  }
  s.set(30, 1, 30, S.barrelUp);
  yield 1;
}

function towerInfo(): SiteInfo {
  return {
    kind: 'tower', name: SITE_NAMES.tower, w: OT_W, d: OT_D, h: 50, below: 0,
    arena: { x: 18, y: 1, z: 15 },
    chests: [{ pos: { x: 22, y: 1, z: 31 }, table: 'tower' }],
    packs: [{ x: 30, y: 1, z: 30 }],
    villain: VILLAIN_OF.tower,
  };
}

// ============================================================================
const GEN: Record<SiteKind, (s: StructSink) => Generator<number, void, unknown>> = {
  apartment, trainyard, quarry, powerstation, sewerlab, tower,
};
const INFO: Record<SiteKind, () => SiteInfo> = {
  apartment: apartmentInfo, trainyard: trainyardInfo, quarry: quarryInfo, powerstation: powerInfo,
  sewerlab: sewerInfo, tower: towerInfo,
};

export const SITE_KINDS: SiteKind[] = ['apartment', 'trainyard', 'quarry', 'powerstation', 'sewerlab', 'tower'];

export function siteInfo(kind: SiteKind): SiteInfo {
  return INFO[kind]();
}

export function generateSite(kind: SiteKind, s: StructSink): Generator<number, void, unknown> {
  return GEN[kind](s);
}
