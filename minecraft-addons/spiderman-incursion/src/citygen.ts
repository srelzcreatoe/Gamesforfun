// Earth-96283: a ruined New York torn loose by the incursion.
// Pure, deterministic generator shared by the game (via fillBlocks) and the
// offline preview renderer. Coordinates are relative: x,z in [0, SIZE), y = 0
// is street level; the platform hangs below it into the void.

export const SIZE = 160;

export interface V3 { x: number; y: number; z: number }

export interface CitySink {
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): void;
  set(x: number, y: number, z: number, block: string): void;
}

export interface EchoSpot { id: number; pos: V3; title: string }

export interface CityInfo {
  size: number;
  arrival: V3;        // where travellers land
  arrivalYaw: number; // facing into the city
  exitRift: V3;       // rift back home
  arena: V3;          // construction-site arena centre (street level)
  arenaRadius: number;
  core: V3;           // incursion core hover point
  deadpool: V3;
  wolverine: V3;
  bell: V3;           // church bell (symbiote can be shaken off here too)
  planet: V3;         // the colliding Earth in the sky
  echoes: EchoSpot[];
  avenueX: number;
}

// Street grid: roads 8 wide at these offsets on both axes
const ROADS = [32, 72, 112];
const ROAD_W = 8;

export function cityInfo(): CityInfo {
  return {
    size: SIZE,
    arrival: { x: 6.5, y: 1, z: 75.5 },
    arrivalYaw: -90,
    exitRift: { x: 3.5, y: 1, z: 79.5 },
    arena: { x: 96, y: 1, z: 96 },
    arenaRadius: 15,
    core: { x: 96.5, y: 25, z: 96.5 },
    deadpool: { x: 90.5, y: 1, z: 96.5 },
    wolverine: { x: 102.5, y: 1, z: 96.5 },
    bell: { x: 8, y: 31, z: 96 },
    planet: { x: 80, y: 105, z: 152 },
    echoes: [
      { id: 0, pos: { x: 16.5, y: 2, z: 92.5 }, title: 'The Church' },
      { id: 1, pos: { x: 115.5, y: 16, z: 58.5 }, title: 'The Train' },
      { id: 2, pos: { x: 140.5, y: 2, z: 144.5 }, title: 'The House in Queens' },
    ],
    avenueX: 76,
  };
}

// --------------------------------------------------------------------------
// deterministic helpers

export function hash(x: number, y: number, s: number): number {
  let n = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

export function vnoise(x: number, z: number, scale: number, s: number): number {
  const fx = x / scale, fz = z / scale;
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const tx = fx - x0, tz = fz - z0;
  const sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
  const a = hash(x0, z0, s), b = hash(x0 + 1, z0, s), c = hash(x0, z0 + 1, s), d = hash(x0 + 1, z0 + 1, s);
  return (a * (1 - sx) + b * sx) * (1 - sz) + (c * (1 - sx) + d * sx) * sz;
}

export class Rng {
  constructor(private s: number) { }
  next(): number { this.s = (this.s * 16807) % 2147483647; return (this.s - 1) / 2147483646; }
  int(a: number, b: number): number { return a + Math.floor(this.next() * (b - a + 1)); }
  pick<T>(arr: T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p: number): boolean { return this.next() < p; }
}

const B = {
  air: 'minecraft:air',
  stone: 'minecraft:stone',
  deep: 'minecraft:cobbled_deepslate',
  deepslate: 'minecraft:deepslate',
  tuff: 'minecraft:tuff',
  black: 'minecraft:blackstone',
  dirt: 'minecraft:dirt',
  asphalt: 'minecraft:gray_concrete',
  asphaltCrack: 'minecraft:cobbled_deepslate',
  lane: 'minecraft:yellow_concrete',
  cross: 'minecraft:white_concrete',
  sidewalk: 'minecraft:smooth_stone',
  curb: 'minecraft:stone_bricks',
  brick: 'minecraft:brick_block',
  stoneBrick: 'minecraft:stone_bricks',
  cracked: 'minecraft:cracked_stone_bricks',
  mossy: 'minecraft:mossy_stone_bricks',
  chiseled: 'minecraft:chiseled_stone_bricks',
  concrete: 'minecraft:light_gray_concrete',
  white: 'minecraft:white_concrete',
  gray: 'minecraft:gray_concrete',
  andesite: 'minecraft:polished_andesite',
  sandstone: 'minecraft:cut_sandstone',
  glass: 'minecraft:light_blue_stained_glass',
  darkGlass: 'minecraft:gray_stained_glass',
  blackGlass: 'minecraft:black_stained_glass',
  litWindow: 'minecraft:shroomlight',
  seaLantern: 'minecraft:sea_lantern',
  iron: 'minecraft:iron_block',
  bars: 'minecraft:iron_bars',
  girder: 'minecraft:yellow_concrete',
  rubble: 'minecraft:cobblestone',
  gravel: 'minecraft:gravel',
  coal: 'minecraft:coal_block',
  magma: 'minecraft:magma',
  netherrack: 'minecraft:netherrack',
  fire: 'minecraft:fire',
  obsidian: 'minecraft:obsidian',
  crying: 'minecraft:crying_obsidian',
  rift: 'minecraft:magenta_stained_glass',
  redGlass: 'minecraft:red_stained_glass',
  blueGlass: 'minecraft:blue_stained_glass',
  yellowGlass: 'minecraft:yellow_stained_glass',
  bell: 'minecraft:bell',
  light: 'minecraft:light_block_15',
  red: 'minecraft:red_concrete',
  blue: 'minecraft:blue_concrete',
  yellow: 'minecraft:yellow_concrete',
  terracotta: 'minecraft:white_terracotta',
  roof: 'minecraft:deepslate_tiles',
  grass: 'minecraft:grass_block',
  deadLog: 'minecraft:stripped_dark_oak_log',
  deckSlab: 'minecraft:polished_deepslate',
  pillar: 'minecraft:polished_blackstone_bricks',
  lantern: 'minecraft:lantern',
  campfire: 'minecraft:campfire',
  soulCampfire: 'minecraft:soul_campfire',
  hay: 'minecraft:hay_block',
  amethyst: 'minecraft:amethyst_block',
  purpleGlass: 'minecraft:purple_stained_glass',
  ash: 'minecraft:gray_concrete_powder',
  blackConcrete: 'minecraft:black_concrete',
  basalt: 'minecraft:smooth_basalt',
};

// Block id list (for validation and the preview palette)
export const BLOCKS = B;

function isRoad(v: number): boolean {
  return ROADS.some((r) => v >= r && v < r + ROAD_W);
}

function lotBounds(i: number): [number, number] {
  const starts = [0, ROADS[0] + ROAD_W, ROADS[1] + ROAD_W, ROADS[2] + ROAD_W];
  const ends = [ROADS[0] - 1, ROADS[1] - 1, ROADS[2] - 1, SIZE - 1];
  return [starts[i], ends[i]];
}

// Platform outline: ragged edge, returns depth (0 = outside)
export function platformDepth(x: number, z: number): number {
  const edge = Math.min(x, z, SIZE - 1 - x, SIZE - 1 - z);
  const rag = vnoise(x, z, 9, 7) * 7 + vnoise(x, z, 3, 8) * 2.5;
  if (edge + 1 < rag * 0.9) return 0;
  const d = 3 + Math.floor(Math.min(edge, 60) / 3.2 + vnoise(x, z, 6, 9) * 6);
  return Math.min(d, 26);
}

// --------------------------------------------------------------------------

export function* generateCity(sink: CitySink): Generator<number, void, unknown> {
  const rng = new Rng(96283);
  const info = cityInfo();
  const solid = (x: number, z: number) => platformDepth(x, z) > 0;

  // 1. platform: torn bedrock of the city, tapering into the void --------------
  for (let x = 0; x < SIZE; x++) {
    for (let z = 0; z < SIZE; z++) {
      const d = platformDepth(x, z);
      if (!d) continue;
      // mixed rock underside
      const mat = hash(x, z, 3) > 0.7 ? B.deep : hash(x, z, 4) > 0.75 ? B.tuff : B.stone;
      sink.fill(x, -d, z, x, -2, z, mat);
      if (d > 10) sink.set(x, -d, z, B.black);
      sink.set(x, -1, z, B.dirt);
      // surface
      let top: string = B.sidewalk;
      const rx = isRoad(x), rz = isRoad(z);
      if (rx || rz) {
        top = B.asphalt;
        const lx = ROADS.find((r) => x >= r && x < r + ROAD_W);
        const lz = ROADS.find((r) => z >= r && z < r + ROAD_W);
        if (rx && !rz && lx !== undefined && x - lx === 3 && z % 6 < 3) top = B.lane;
        if (rz && !rx && lz !== undefined && z - lz === 3 && x % 6 < 3) top = B.lane;
        // crosswalk stripes near intersections
        if (rx && !rz && ROADS.some((r) => z === r - 2 || z === r + ROAD_W + 1) && x % 2 === 0) top = B.cross;
        if (rz && !rx && ROADS.some((r) => x === r - 2 || x === r + ROAD_W + 1) && z % 2 === 0) top = B.cross;
        if (hash(x, z, 11) > 0.93) top = B.asphaltCrack;
      } else if (ROADS.some((r) => x === r - 1 || x === r + ROAD_W || z === r - 1 || z === r + ROAD_W)) {
        top = B.curb;
      }
      sink.set(x, 0, z, top);
    }
    if (x % 8 === 7) yield 0.12 * (x / SIZE);
  }

  // 2. lots -------------------------------------------------------------------
  const special: Record<string, (x0: number, z0: number, x1: number, z1: number) => void> = {
    '0,2': (x0, z0, x1, z1) => church(sink, x0, z0, x1, z1, info),
    '2,2': (x0, z0, x1, z1) => arena(sink, rng, x0, z0, x1, z1),
    '3,3': (x0, z0, x1, z1) => queens(sink, rng, x0, z0, x1, z1),
    '1,3': (x0, z0, x1, z1) => park(sink, rng, x0, z0, x1, z1),
  };
  let done = 0;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const [x0, x1] = lotBounds(i);
      const [z0, z1] = lotBounds(j);
      const key = `${i},${j}`;
      if (special[key]) special[key](x0 + 1, z0 + 1, x1 - 1, z1 - 1);
      else downtownLot(sink, rng, x0 + 1, z0 + 1, x1 - 1, z1 - 1, i, j);
      done++;
      yield 0.12 + 0.55 * (done / 16);
    }
  }

  // 3. elevated train line along x = 112..119 -----------------------------------
  elevatedTrain(sink, rng);
  yield 0.72;

  // 4. street chaos: wrecked cars, rubble, fires ---------------------------------
  for (let k = 0; k < 34; k++) {
    const onX = rng.chance(0.5);
    const road = rng.pick(ROADS);
    const along = rng.int(4, SIZE - 8);
    const x = onX ? road + rng.int(1, 4) : along;
    const z = onX ? along : road + rng.int(1, 4);
    if (!solid(x, z) || !solid(x + 3, z + 3)) continue;
    car(sink, rng, x, z, onX);
  }
  for (let k = 0; k < 40; k++) {
    const x = rng.int(4, SIZE - 5), z = rng.int(4, SIZE - 5);
    if (!solid(x, z) || Math.hypot(x - info.arrival.x, z - info.arrival.z) < 8) continue;
    rubblePile(sink, rng, x, z, rng.int(2, 4));
  }
  // craters at intersections and along the avenues
  for (let k = 0; k < 9; k++) {
    const x = rng.pick(ROADS) + rng.int(1, 6), z = rng.int(10, SIZE - 10);
    const [cx, cz] = rng.chance(0.5) ? [x, z] : [z, x];
    if (!solid(cx, cz) || Math.hypot(cx - info.arrival.x, cz - info.arrival.z) < 14) continue;
    if (Math.hypot(cx - info.arena.x, cz - info.arena.z) < info.arenaRadius + 6) continue;
    crater(sink, cx, cz, rng.int(3, 5));
  }
  // ash drifts on the streets
  for (let x = 0; x < SIZE; x++) {
    for (let z = 0; z < SIZE; z++) {
      if (!(isRoad(x) || isRoad(z)) || !solid(x, z)) continue;
      if (vnoise(x, z, 7, 41) > 0.68 && hash(x, z, 42) > 0.35) sink.set(x, 0, z, B.ash);
    }
  }
  yield 0.8;

  // 5. void cracks: reality tearing through the streets ------------------------
  const cracks = [[[20, 40], [60, 52], [70, 30]], [[150, 20], [125, 60], [140, 100]], [[60, 150], [80, 125], [50, 110]]];
  for (const pts of cracks) voidCrack(sink, rng, pts);
  yield 0.86;

  // 6. floating debris lifted by the incursion -----------------------------------
  for (let k = 0; k < 20; k++) {
    const ang = rng.next() * Math.PI * 2;
    const r = 30 + rng.next() * 42;
    const cx = Math.round(80 + Math.cos(ang) * r), cz = Math.round(80 + Math.sin(ang) * r);
    const cy = k < 8 ? rng.int(55, 80) : rng.int(86, 106);
    floatingRock(sink, rng, cx, cy, cz, rng.int(2, 6));
  }
  // the other Earth's skyline breaking through the sky, hanging upside down
  for (let k = 0; k < 7; k++) {
    const ang = (k / 7) * Math.PI * 2 + rng.next() * 0.5;
    const r = 44 + rng.next() * 30;
    const cx = Math.round(80 + Math.cos(ang) * r), cz = Math.round(80 + Math.sin(ang) * r);
    invertedTower(sink, rng, cx, rng.int(122, 140), cz);
  }
  // cars and chunks of street hanging in the air, thickest around the core
  for (let k = 0; k < 16; k++) {
    const near = k < 9;
    const ang = rng.next() * Math.PI * 2;
    const r = near ? 6 + rng.next() * 18 : 20 + rng.next() * 50;
    const bx = near ? info.arena.x : 80, bz = near ? info.arena.z : 80;
    const x = Math.round(bx + Math.cos(ang) * r), z = Math.round(bz + Math.sin(ang) * r);
    if (x < 2 || z < 2 || x > SIZE - 6 || z > SIZE - 6) continue;
    floatingCar(sink, rng, x, rng.int(near ? 16 : 24, near ? 34 : 60), z);
  }
  for (let k = 0; k < 24; k++) {
    const ang = rng.next() * Math.PI * 2, r = 4 + rng.next() * 16;
    const x = Math.round(info.arena.x + Math.cos(ang) * r), z = Math.round(info.arena.z + Math.sin(ang) * r);
    const y = rng.int(12, 40);
    sink.fill(x, y, z, x + rng.int(0, 1), y + rng.int(0, 1), z + rng.int(0, 1), rng.pick([B.rubble, B.concrete, B.brick, B.asphalt, B.crying]));
  }
  // smoke columns over the skyline
  for (let k = 0; k < 14; k++) {
    const road = rng.pick(ROADS) + rng.pick([0, ROAD_W - 1]);
    const along = rng.int(6, SIZE - 7);
    const [x, z] = rng.chance(0.5) ? [road, along] : [along, road];
    if (!solid(x, z) || Math.hypot(x - info.arrival.x, z - info.arrival.z) < 12) continue;
    smokeFire(sink, x, 1, z);
  }
  yield 0.92;

  // 7. arrival: broken bridge stub on the west edge ------------------------------
  sink.fill(0, 0, 72, 12, 0, 80, B.stoneBrick);
  sink.fill(0, -3, 72, 12, -1, 80, B.stone);
  sink.fill(0, 1, 72, 12, 1, 72, B.bars);
  sink.fill(0, 1, 80, 12, 1, 80, B.bars);
  sink.fill(0, 1, 73, 0, 4, 73, B.stoneBrick);
  sink.fill(0, 1, 79, 0, 4, 79, B.stoneBrick);
  sink.set(0, 5, 73, B.lantern);
  sink.set(0, 5, 79, B.lantern);
  sink.fill(1, 1, 73, 12, 6, 79, B.air);
  sink.fill(1, 1, 72, 12, 1, 72, B.bars);
  sink.fill(1, 1, 80, 12, 1, 80, B.bars);

  // 8. lighting: invisible light blocks so the void-dark city stays readable ----
  for (let x = 2; x < SIZE; x += 7) {
    for (let z = 2; z < SIZE; z += 7) {
      if (!solid(x, z)) continue;
      if (isRoad(x) || isRoad(z)) sink.set(x, 3, z, B.light);
    }
  }
  yield 1;
}

// --------------------------------------------------------------------------
// building blocks

/** Shifts everything above `start` sideways by one block every `step` blocks: a leaning tower. */
class LeanSink implements CitySink {
  constructor(private s: CitySink, private start: number, private step: number, private dx: number, private dz: number) { }
  private off(y: number) {
    return y <= this.start ? 0 : Math.ceil((y - this.start) / this.step);
  }
  set(x: number, y: number, z: number, b: string) {
    const o = this.off(y);
    this.s.set(x + o * this.dx, y, z + o * this.dz, b);
  }
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: string) {
    const hi = Math.max(y0, y1);
    let y = Math.min(y0, y1);
    while (y <= hi) {
      const o = this.off(y);
      const end = Math.min(hi, this.start + o * this.step);
      this.s.fill(x0 + o * this.dx, y, z0 + o * this.dz, x1 + o * this.dx, end, z1 + o * this.dz, b);
      y = end + 1;
    }
  }
}

/** A fire you can see from across the city: campfire on hay sends a tall smoke column up. */
function smokeFire(sink: CitySink, x: number, y: number, z: number, soul = false) {
  sink.set(x, y, z, B.hay);
  sink.set(x, y + 1, z, soul ? B.soulCampfire : B.campfire);
}

/** The top of a tower that broke off and fell across the street, still in one piece. */
function fallenSection(sink: CitySink, x: number, z: number, from: number, len: number, w: number, dx: number, dz: number, wall: string, seed: number) {
  for (let k = 0; k <= len; k++) {
    const t = k / len;
    const yb = Math.max(1, Math.round(from * (1 - t) * (1 - t * 0.3)));
    const cx = x + dx * k, cz = z + dz * k;
    if (platformDepth(cx, cz) === 0 && yb <= 1) break;
    const [ax, az, bx, bz] = dx !== 0 ? [cx, z, cx, z + w - 1] : [x, cz, x + w - 1, cz];
    sink.fill(ax, yb, az, bx, yb + w - 1, bz, wall);
    if (k > 0 && k < len) sink.fill(dx !== 0 ? ax : ax + 1, yb + 1, dx !== 0 ? az + 1 : az, dx !== 0 ? bx : bx - 1, yb + w - 2, dx !== 0 ? bz - 1 : bz, B.air);
    if (k % 2 === 0 && k > 0 && k < len) {
      // window bands on both long faces
      const g = hash(k, seed, 3) > 0.5 ? B.darkGlass : B.air;
      if (dx !== 0) {
        sink.fill(cx, yb + 1, z, cx, yb + w - 2, z, g);
        sink.fill(cx, yb + 1, z + w - 1, cx, yb + w - 2, z + w - 1, g);
      } else {
        sink.fill(x, yb + 1, cz, x, yb + w - 2, cz, g);
        sink.fill(x + w - 1, yb + 1, cz, x + w - 1, yb + w - 2, cz, g);
      }
    }
    if (yb <= 2 && hash(k, seed, 8) > 0.6) {
      // crushed where it hit the street
      sink.fill(ax - dz, 1, az - dx, bx + dz, 1, bz + dx, B.rubble);
    }
  }
}

/** A blast crater dug into the street, glowing at the bottom. */
function crater(sink: CitySink, cx: number, cz: number, r: number) {
  for (let dx = -r - 1; dx <= r + 1; dx++) {
    for (let dz = -r - 1; dz <= r + 1; dz++) {
      const x = cx + dx, z = cz + dz;
      const d = Math.hypot(dx, dz);
      const pd = platformDepth(x, z);
      if (!pd) continue;
      if (d <= r) {
        const depth = Math.min(pd - 2, Math.floor(Math.sqrt(r * r - d * d) * 0.7));
        if (depth < 1) continue;
        sink.fill(x, -depth + 1, z, x, 3, z, B.air);
        const h = hash(x, z, 31);
        sink.set(x, -depth, z, h > 0.75 ? B.magma : h > 0.4 ? B.coal : B.basalt);
      } else if (d <= r + 1.2 && hash(x, z, 32) > 0.3) {
        sink.fill(x, 1, z, x, hash(x, z, 33) > 0.6 ? 2 : 1, z, hash(x, z, 34) > 0.5 ? B.rubble : B.coal);
      }
    }
  }
  sink.set(cx, 1, cz, B.air);
}

function windowColumn(x: number, z: number, y: number, seed: number): string {
  const h = hash(x * 3 + z, y, seed);
  if (h > 0.93) return B.litWindow;
  if (h > 0.82) return B.blackGlass;
  if (h > 0.70) return B.air; // blown-out
  return seed % 2 ? B.glass : B.darkGlass;
}

interface TowerFate { lean?: [number, number]; topple?: [number, number] }

export function tower(sink0: CitySink, rng: Rng, x0: number, z0: number, x1: number, z1: number, height0: number, style: number, fate: TowerFate = {}) {
  // a leaning tower: everything above a third of its height shifts sideways step by step
  const sink: CitySink = fate.lean ? new LeanSink(sink0, Math.floor(height0 * 0.35), 6, fate.lean[0], fate.lean[1]) : sink0;
  // a toppled tower: only the stump stands, the rest lies across the street
  const height = fate.topple ? Math.max(8, Math.floor(height0 * 0.45)) : height0;
  const wall = [B.concrete, B.white, B.andesite, B.sandstone, B.gray, B.brick][style % 6];
  const trim = [B.gray, B.andesite, B.stoneBrick, B.sandstone, B.concrete, B.stoneBrick][style % 6];
  const seed = 100 + style * 7 + x0;
  // jagged destroyed roofline: a slanted cut with noise
  const cut = (x: number, z: number) => {
    const slope = (x - x0) / Math.max(1, x1 - x0) * 0.35 + (z - z0) / Math.max(1, z1 - z0) * 0.2;
    return Math.floor(height * (1 - slope * (hash(x0, z0, 5) > 0.4 ? 1 : 0)) - vnoise(x, z, 3, seed) * 6);
  };
  // floors
  for (let y = 1; y <= height; y += 4) sink.fill(x0, y, z0, x1, y, z1, trim);
  // walls with window grid
  for (let x = x0; x <= x1; x++) {
    for (let z = z0; z <= z1; z++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      if (!edge) continue;
      const top = cut(x, z);
      // nothing hangs in the air above the broken roofline (the floors were laid full height)
      if (top < height) sink.fill(x, Math.max(1, top + 1), z, x, height + 1, z, B.air);
      if (top < 2) continue;
      const corner = (x === x0 || x === x1) && (z === z0 || z === z1);
      const pillar = corner || (x - x0) % 4 === 0 && (z === z0 || z === z1) || (z - z0) % 4 === 0 && (x === x0 || x === x1);
      if (pillar) { sink.fill(x, 1, z, x, top, z, wall); continue; }
      sink.fill(x, 1, z, x, top, z, wall);
      for (let y = 2; y < top; y += 4) {
        const w = windowColumn(x, z, y, seed);
        sink.fill(x, y, z, x, Math.min(y + 1, top), z, w);
      }
    }
  }
  // clear interior above the destroyed line so floors show
  for (let x = x0 + 1; x < x1; x++) {
    for (let z = z0 + 1; z < z1; z++) {
      const top = cut(x, z);
      if (top < height) sink.fill(x, Math.max(1, top), z, x, height, z, B.air);
    }
  }
  // blast holes
  const holes = rng.int(1, 3);
  for (let k = 0; k < holes; k++) {
    const hx = rng.pick([x0, x1, rng.int(x0, x1)]), hz = rng.pick([z0, z1, rng.int(z0, z1)]);
    const hy = rng.int(6, Math.max(7, height - 4));
    blast(sink, hx, hy, hz, rng.int(2, 4));
  }
  // burning floors (the smoke pours out of the windows and the broken top)
  if (rng.chance(0.55)) {
    const fy = Math.floor(rng.int(3, Math.max(4, height - 6)) / 4) * 4 + 1;
    const fx = rng.int(x0 + 1, x1 - 1), fz = rng.int(z0 + 1, z1 - 1);
    sink.set(fx, fy, fz, B.netherrack);
    sink.set(fx, fy + 1, fz, B.fire);
    sink.set(fx + 1, fy, fz, B.magma);
    if (x1 - x0 > 3 && z1 - z0 > 3) smokeFire(sink, Math.min(x1 - 1, fx + 1), fy + 1, fz);
  }
  if (fate.topple) {
    const [dx, dz] = fate.topple;
    const w = Math.max(4, Math.min(x1 - x0, z1 - z0, 9));
    const sx = dx > 0 ? x1 + 1 : dx < 0 ? x0 - 1 : x0 + Math.floor((x1 - x0 - w) / 2);
    const sz = dz > 0 ? z1 + 1 : dz < 0 ? z0 - 1 : z0 + Math.floor((z1 - z0 - w) / 2);
    const len = Math.min(height0 - height + 6, 34);
    fallenSection(sink0, sx, sz, height - 2, len, w, dx, dz, wall, x0 * 31 + z0);
    // the broken stump burns
    smokeFire(sink0, Math.floor((x0 + x1) / 2), Math.max(1, height - 3), Math.floor((z0 + z1) / 2));
    rubblePile(sink0, rng, sx + dx * 3 + (dx ? 0 : Math.floor(w / 2)), sz + dz * 3 + (dz ? 0 : Math.floor(w / 2)), 3);
  }
}

function brownstones(sink: CitySink, rng: Rng, x0: number, z0: number, x1: number, z1: number) {
  // row houses facing the street along x
  for (let x = x0; x + 6 <= x1; x += 7) {
    const h = rng.int(10, 17);
    const mat = rng.pick([B.brick, B.brick, B.terracotta, 'minecraft:granite', B.stoneBrick]);
    const depth = Math.min(z1 - z0, 14);
    tower(sink, rng, x, z0, x + 6, z0 + depth, h, mat === B.brick ? 5 : 2);
    // stoop
    sink.fill(x + 2, 1, z0 - 1, x + 4, 1, z0 - 1, B.stoneBrick);
  }
}

function downtownLot(sink: CitySink, rng: Rng, x0: number, z0: number, x1: number, z1: number, i: number, j: number) {
  const centrality = 1 - (Math.abs(i - 1.5) + Math.abs(j - 1.5)) / 3;
  const kind = hash(i, j, 21);
  if (kind < 0.25) {
    brownstones(sink, rng, x0, z0, x1, z1);
    return;
  }
  // 1-4 towers per lot
  const split = rng.chance(0.6);
  const parts: [number, number, number, number][] = split
    ? [[x0, z0, Math.floor((x0 + x1) / 2) - 1, z1], [Math.floor((x0 + x1) / 2) + 1, z0, x1, z1]]
    : [[x0, z0, x1, z1]];
  for (const [a, b, c, d] of parts) {
    const inset = rng.int(1, 3);
    const h = Math.floor(22 + centrality * 40 + rng.next() * 18);
    const roll = rng.next();
    const dir = rng.pick<[number, number]>([[1, 0], [-1, 0], [0, 1], [0, -1]]);
    const fate: TowerFate = h > 34 && roll < 0.22 ? { topple: dir } : h > 30 && roll < 0.42 ? { lean: dir } : {};
    tower(sink, rng, a + inset, b + inset, c - inset, d - inset, h, rng.int(0, 5), fate);
  }
}

/**
 * St. Mary's: a gothic church, half wrecked by the incursion. A long nave with flying buttresses and
 * tall pointed windows, a rose window over the arched portal, a bell tower with a spire (the bell the
 * symbiote hates is up there), columns and pews inside, the echo on the altar, and a graveyard.
 */
function church(sink: CitySink, x0: number, z0: number, x1: number, z1: number, info: CityInfo) {
  const W = B.stoneBrick, TRIM = B.chiseled, DARK = B.pillar;
  const nx0 = x0 + 6, nx1 = x0 + 27, nz0 = z0 + 9, nz1 = z0 + 23; // nave walls (x 6..27, z 89..103)
  const cz = Math.floor((nz0 + nz1) / 2);                         // 96: the axis
  const H = 14;
  // stone forecourt and steps
  sink.fill(x0 + 3, 0, z0 + 4, x1 - 1, 0, z1 - 4, B.sidewalk);
  sink.fill(nx1 + 1, 1, cz - 3, nx1 + 2, 1, cz + 3, B.stoneBrick);
  sink.fill(nx1 + 3, 0, cz - 3, nx1 + 3, 0, cz + 3, B.curb);
  // nave shell
  sink.fill(nx0, 1, nz0, nx1, H, nz1, W);
  sink.fill(nx0 + 1, 1, nz0 + 1, nx1 - 1, H, nz1 - 1, B.air);
  sink.fill(nx0 + 1, 0, nz0 + 1, nx1 - 1, 0, nz1 - 1, B.deckSlab);
  // a dark plinth and a cornice band
  sink.fill(nx0, 1, nz0, nx1, 1, nz0, DARK);
  sink.fill(nx0, 1, nz1, nx1, 1, nz1, DARK);
  sink.fill(nx0 - 1, H, nz0 - 1, nx1 + 1, H, nz0 - 1, TRIM);
  sink.fill(nx0 - 1, H, nz1 + 1, nx1 + 1, H, nz1 + 1, TRIM);
  // buttresses with flying arches and pinnacles, lancet windows between them
  for (let x = nx0 + 2; x <= nx1 - 2; x += 4) {
    for (const [wz, out] of [[nz0, -1], [nz1, 1]]) {
      // the pier against the wall and the free-standing buttress
      sink.fill(x, 1, wz + out, x, H - 2, wz + out, DARK);
      sink.fill(x, 1, wz + out * 3, x, H - 5, wz + out * 3, W);
      sink.set(x, H - 4, wz + out * 3, TRIM);
      sink.set(x, H - 3, wz + out * 3, B.lantern);
      // the flying arch: two steps up toward the wall
      sink.set(x, H - 5, wz + out * 2, W);
      sink.set(x, H - 4, wz + out * 2, W);
      sink.set(x, H - 3, wz + out, W);
    }
    // pointed windows (2 wide, 7 tall, narrowing to a point)
    const wx = x + 2;
    if (wx < nx1 - 1) {
      const glass = (wx / 4) % 3 < 1 ? B.redGlass : (wx / 4) % 3 < 2 ? B.blueGlass : B.yellowGlass;
      for (const wz of [nz0, nz1]) {
        sink.fill(wx - 1, 3, wz, wx, 9, wz, glass);
        sink.set(wx - 1, 9, wz, W);
        sink.set(wx, 10, wz, glass);
        sink.set(wx - 1, 2, wz, TRIM);
        sink.set(wx, 2, wz, TRIM);
      }
    }
  }
  // steep pitched roof of slate, ridge along the axis
  for (let k = 0; k <= 8; k++) {
    sink.fill(nx0, H + 1 + k, nz0 - 1 + k, nx1, H + 1 + k, nz0 - 1 + k, B.roof);
    sink.fill(nx0, H + 1 + k, nz1 + 1 - k, nx1, H + 1 + k, nz1 + 1 - k, B.roof);
    // gable ends filled in stone
    sink.fill(nx1, H + 1 + k, nz0 + k, nx1, H + 1 + k, nz1 - k, W);
  }
  sink.fill(nx0, H + 9, cz - 1, nx1, H + 9, cz + 1, B.roof);
  // east front: arched portal, rose window, two pinnacles
  sink.fill(nx1, 1, cz - 1, nx1, 5, cz + 1, B.air);
  sink.set(nx1, 6, cz, B.air);
  sink.fill(nx1 + 1, 1, cz - 2, nx1 + 1, 7, cz - 2, TRIM);
  sink.fill(nx1 + 1, 1, cz + 2, nx1 + 1, 7, cz + 2, TRIM);
  sink.set(nx1 + 1, 7, cz - 1, TRIM);
  sink.set(nx1 + 1, 7, cz + 1, TRIM);
  sink.set(nx1 + 1, 8, cz, TRIM);
  const ry = 12;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dz = -3; dz <= 3; dz++) {
      const r = Math.hypot(dy, dz);
      if (r > 3.4) continue;
      const ring = r > 2.5;
      const spoke = dy === 0 || dz === 0 || Math.abs(dy) === Math.abs(dz);
      sink.set(nx1, ry + dy, cz + dz, ring ? TRIM : r < 0.5 ? B.yellowGlass : spoke ? B.redGlass : B.blueGlass);
    }
  }
  for (const pz of [nz0, nz1]) {
    sink.fill(nx1 + 1, 1, pz, nx1 + 1, H + 4, pz, DARK);
    sink.set(nx1 + 1, H + 5, pz, TRIM);
    sink.set(nx1 + 1, H + 6, pz, B.bars);
  }
  // inside: two rows of columns with arches, pews, the chancel and the altar with the echo
  for (let x = nx0 + 3; x <= nx1 - 3; x += 4) {
    for (const z of [nz0 + 3, nz1 - 3]) {
      sink.fill(x, 1, z, x, H - 1, z, DARK);
      sink.set(x, H - 2, z + (z < cz ? -1 : 1), W);
      sink.set(x, H - 1, z + (z < cz ? -1 : 1), W);
    }
  }
  for (let x = nx0 + 9; x <= nx1 - 3; x += 2) {
    sink.fill(x, 1, nz0 + 5, x, 1, cz - 1, B.deadLog);
    sink.fill(x, 1, cz + 1, x, 1, nz1 - 5, B.deadLog);
  }
  // red carpet down the aisle
  sink.fill(nx0 + 4, 0, cz, nx1 - 1, 0, cz, B.red);
  // chancel: raised floor at the west end with candles (lanterns)
  sink.fill(nx0 + 1, 1, nz0 + 1, nx0 + 6, 1, nz1 - 1, B.chiseled);
  const e = info.echoes[0].pos;
  sink.fill(Math.floor(e.x) - 1, 1, Math.floor(e.z) - 1, Math.floor(e.x) + 1, 1, Math.floor(e.z) + 1, B.chiseled);
  sink.set(Math.floor(e.x) - 1, 2, Math.floor(e.z) - 1, B.lantern);
  sink.set(Math.floor(e.x) + 1, 2, Math.floor(e.z) + 1, B.lantern);
  for (const [lx, lz] of [[nx0 + 2, nz0 + 2], [nx0 + 2, nz1 - 2]]) sink.set(lx, 2, lz, B.lantern);
  // hanging lights down the nave
  for (let x = nx0 + 5; x <= nx1 - 3; x += 6) sink.set(x, H - 1, cz, B.lantern);
  // the bell tower at the west end, with belfry openings and a tall spire
  const bx = info.bell.x, bz = info.bell.z;
  sink.fill(bx - 3, 1, bz - 3, bx + 3, 34, bz + 3, W);
  sink.fill(bx - 2, 1, bz - 2, bx + 2, 34, bz + 2, B.air);
  for (const [cx, czz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) sink.fill(bx + cx, 1, bz + czz, bx + cx, 34, bz + czz, DARK);
  for (let y = 6; y < 26; y += 7) {
    sink.fill(bx - 3, y, bz - 3, bx + 3, y, bz + 3, TRIM);
    sink.fill(bx - 2, y, bz - 2, bx + 2, y, bz + 2, B.air);
  }
  // slit windows up the tower
  for (let y = 9; y < 25; y += 7) {
    sink.fill(bx, y, bz - 3, bx, y + 2, bz - 3, B.blueGlass);
    sink.fill(bx, y, bz + 3, bx, y + 2, bz + 3, B.blueGlass);
  }
  // belfry: pointed openings on all four sides
  sink.fill(bx - 2, 27, bz - 3, bx + 2, 30, bz - 3, B.air);
  sink.fill(bx - 2, 27, bz + 3, bx + 2, 30, bz + 3, B.air);
  sink.fill(bx - 3, 27, bz - 2, bx - 3, 30, bz + 2, B.air);
  sink.fill(bx + 3, 27, bz - 2, bx + 3, 30, bz + 2, B.air);
  for (const d of [-2, 2]) {
    sink.set(bx + d, 30, bz - 3, W);
    sink.set(bx + d, 30, bz + 3, W);
    sink.set(bx - 3, 30, bz + d, W);
    sink.set(bx + 3, 30, bz + d, W);
  }
  sink.fill(bx - 3, 26, bz - 3, bx + 3, 26, bz + 3, W);
  sink.set(bx, info.bell.y - 1, bz, W);
  sink.set(bx, info.bell.y, bz, B.bell);
  sink.fill(bx - 4, 34, bz - 4, bx + 4, 34, bz + 4, TRIM);
  // the spire, with pinnacles on the four corners
  for (let k = 0; k < 12; k++) {
    const r = 3 - Math.floor(k / 3);
    if (r < 0) break;
    sink.fill(bx - r, 35 + k, bz - r, bx + r, 35 + k, bz + r, B.roof);
  }
  sink.fill(bx, 47, bz, bx, 49, bz, B.bars);
  sink.set(bx, 50, bz, B.lantern);
  for (const [cx, czz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) {
    sink.fill(bx + cx, 35, bz + czz, bx + cx, 37, bz + czz, DARK);
    sink.set(bx + cx, 38, bz + czz, B.bars);
  }
  // climb the tower: stacked landings inside
  for (let y = 4; y < 26; y += 4) sink.fill(bx - 2, y, bz - 2 + ((y / 4) % 2) * 3, bx + 2, y, bz - 1 + ((y / 4) % 2) * 3, W);
  // the graveyard on the south side, behind an iron fence
  for (let x = x0 + 4; x <= x1 - 2; x++) sink.set(x, 1, z1 - 3, B.bars);
  for (let x = nx0 + 1; x <= nx1 - 1; x += 3) {
    for (const gz of [nz1 + 5, nz1 + 7]) {
      if (gz >= z1 - 3) continue;
      sink.set(x, 1, gz, hash(x, gz, 41) > 0.5 ? B.cracked : B.mossy);
      if (hash(x, gz, 42) > 0.4) sink.set(x, 2, gz, B.stoneBrick);
    }
  }
  sink.fill(x0 + 4, 1, z1 - 6, x0 + 4, 5, z1 - 6, B.deadLog);
  sink.set(x0 + 3, 5, z1 - 6, B.deadLog);
  sink.set(x0 + 5, 4, z1 - 6, B.deadLog);
  // the incursion's damage: a hole torn through the roof and the north wall, rubble, small fires
  blast(sink, nx0 + 15, H + 4, nz0 + 2, 4);
  blast(sink, nx1 - 4, 9, nz0, 3);
  sink.fill(nx0 + 13, 1, nz0 + 2, nx0 + 17, 1, nz0 + 4, B.rubble);
  sink.set(nx0 + 14, 2, nz0 + 3, B.cracked);
  sink.set(nx0 + 16, 2, nz0 + 3, B.rubble);
  smokeFire(sink, nx0 + 18, 1, nz0 - 4);
  sink.set(nx0 + 8, 1, nz0 + 2, B.mossy);
}

function arena(sink: CitySink, rng: Rng, x0: number, z0: number, x1: number, z1: number) {
  // construction site: a steel skeleton tower around an open pit, a fight
  // above a dead city
  sink.fill(x0, 0, z0, x1, 0, z1, B.gravel);
  sink.fill(x0 + 2, 0, z0 + 2, x1 - 2, 0, z1 - 2, B.gray);
  const cx = Math.floor((x0 + x1) / 2), cz = Math.floor((z0 + z1) / 2);
  // girder skeleton: columns every 6 blocks around the rim, beams every 6 up
  for (let x = x0 + 1; x <= x1 - 1; x += 6) {
    for (let z = z0 + 1; z <= z1 - 1; z += 6) {
      const rim = x <= x0 + 1 || x >= x1 - 6 || z <= z0 + 1 || z >= z1 - 6;
      if (!rim) continue;
      const h = 18 + (hash(x, z, 4) * 22 | 0);
      sink.fill(x, 1, z, x, h, z, B.girder);
      for (let y = 6; y <= h; y += 6) {
        if (x + 6 <= x1 - 1) sink.fill(x, y, z, x + 6, y, z, B.girder);
        if (z + 6 <= z1 - 1) sink.fill(x, y, z, x, y, z + 6, B.girder);
      }
    }
  }
  // scaffold platforms with iron bars rails
  for (const y of [6, 12, 18]) {
    sink.fill(x0 + 1, y, z0 + 1, x0 + 5, y, z1 - 1, B.iron);
    sink.fill(x1 - 5, y, z0 + 1, x1 - 1, y, z1 - 1, B.iron);
  }
  // crane-like beam over the centre
  sink.fill(x0 + 1, 30, cz, x1 - 1, 30, cz, B.girder);
  sink.fill(cx, 27, cz, cx, 29, cz, B.bars);
  // central plinth under the core
  sink.fill(cx - 2, 1, cz - 2, cx + 2, 1, cz + 2, B.obsidian);
  sink.fill(cx - 1, 2, cz - 1, cx + 1, 2, cz + 1, B.crying);
  // floodlights
  for (const [lx, lz] of [[x0 + 3, z0 + 3], [x1 - 3, z0 + 3], [x0 + 3, z1 - 3], [x1 - 3, z1 - 3]]) {
    sink.fill(lx, 1, lz, lx, 8, lz, B.bars);
    sink.set(lx, 9, lz, B.seaLantern);
  }
  for (let k = 0; k < 6; k++) rubblePile(sink, rng, rng.int(x0 + 4, x1 - 4), rng.int(z0 + 4, z1 - 4), 2);
}

function queens(sink: CitySink, rng: Rng, x0: number, z0: number, x1: number, z1: number) {
  // quiet residential corner, mostly intact: small houses with porches
  sink.fill(x0, 0, z0, x1, 0, z1, B.grass);
  const homes: [number, number][] = [[x0 + 2, z0 + 3], [x0 + 20, z0 + 3], [x0 + 2, z0 + 21], [x0 + 15, z0 + 21]];
  homes.forEach(([hx, hz], k) => {
    const w = 10, d = 9;
    const wall = k === 3 ? 'minecraft:birch_planks' : rng.pick([B.terracotta, 'minecraft:light_gray_terracotta', B.white]);
    sink.fill(hx, 1, hz, hx + w, 7, hz + d, wall);
    sink.fill(hx + 1, 1, hz + 1, hx + w - 1, 6, hz + d - 1, B.air);
    sink.fill(hx, 4, hz + 1, hx, 7, hz + d - 1, wall);
    for (let x = hx + 2; x < hx + w - 1; x += 3) {
      sink.fill(x, 2, hz + d, x, 3, hz + d, 'minecraft:glass');
      sink.fill(x, 5, hz + d, x, 6, hz + d, 'minecraft:glass');
    }
    // roof
    for (let r = 0; r < 4; r++) sink.fill(hx - 1, 8 + r, hz - 1 + r, hx + w + 1, 8 + r, hz + d + 1 - r, B.roof);
    // porch facing +z
    sink.fill(hx + 2, 1, hz + d + 1, hx + w - 2, 1, hz + d + 3, 'minecraft:spruce_planks');
    sink.fill(hx + 2, 2, hz + d + 3, hx + 2, 4, hz + d + 3, 'minecraft:spruce_fence');
    sink.fill(hx + w - 2, 2, hz + d + 3, hx + w - 2, 4, hz + d + 3, 'minecraft:spruce_fence');
    sink.fill(hx + 2, 5, hz + d + 1, hx + w - 2, 5, hz + d + 3, B.roof);
    sink.fill(hx + 4, 1, hz + d, hx + 5, 3, hz + d, B.air);
  });
  // one house hit by debris
  blast(sink, x0 + 25, 8, z0 + 6, 4);
  // a lone tree
  sink.fill(x0 + 30, 1, z0 + 30, x0 + 30, 6, z0 + 30, B.deadLog);
}

function park(sink: CitySink, rng: Rng, x0: number, z0: number, x1: number, z1: number) {
  sink.fill(x0, 0, z0, x1, 0, z1, B.grass);
  for (let k = 0; k < 9; k++) {
    const x = rng.int(x0 + 2, x1 - 2), z = rng.int(z0 + 2, z1 - 2);
    const h = rng.int(4, 8);
    sink.fill(x, 1, z, x, h, z, B.deadLog);
    sink.set(x + 1, h - 1, z, B.deadLog);
    sink.set(x, h - 2, z + 1, B.deadLog);
  }
  // crater with burning core
  blast(sink, Math.floor((x0 + x1) / 2), 0, Math.floor((z0 + z1) / 2), 5);
  sink.fill(Math.floor((x0 + x1) / 2) - 1, -2, Math.floor((z0 + z1) / 2) - 1, Math.floor((x0 + x1) / 2) + 1, -2, Math.floor((z0 + z1) / 2) + 1, B.magma);
}

function elevatedTrain(sink: CitySink, rng: Rng) {
  const x0 = ROADS[2], x1 = ROADS[2] + ROAD_W - 1;
  const deck = 14;
  for (let z = 2; z < SIZE - 2; z++) {
    if (platformDepth(x0 + 3, z) === 0) continue;
    // broken section in the middle of the line
    if (z > 62 && z < 74) continue;
    sink.fill(x0 + 1, deck, z, x1 - 1, deck, z, B.deckSlab);
    sink.set(x0 + 2, deck + 1, z, 'minecraft:rail');
    sink.set(x1 - 2, deck + 1, z, 'minecraft:rail');
    if (z % 10 === 0) {
      sink.fill(x0 + 1, 1, z, x0 + 1, deck - 1, z, B.pillar);
      sink.fill(x1 - 1, 1, z, x1 - 1, deck - 1, z, B.pillar);
      sink.fill(x0 + 1, deck - 1, z, x1 - 1, deck - 1, z, B.pillar);
    }
  }
  // derailed car dangling over the gap
  const cz = 52;
  sink.fill(x0 + 1, deck + 1, cz, x1 - 1, deck + 5, cz + 10, B.concrete);
  sink.fill(x0 + 2, deck + 2, cz + 1, x1 - 2, deck + 4, cz + 9, B.air);
  sink.fill(x0 + 1, deck + 3, cz + 1, x0 + 1, deck + 4, cz + 9, B.glass);
  sink.fill(x1 - 1, deck + 3, cz + 1, x1 - 1, deck + 4, cz + 9, B.glass);
  sink.fill(x0 + 1, deck + 2, cz, x1 - 1, deck + 2, cz + 10, B.red);
  // second car tipped into the gap
  sink.fill(x0 + 2, deck - 6, 64, x1 - 2, deck - 1, 70, B.concrete);
  sink.fill(x0 + 3, deck - 5, 65, x1 - 3, deck - 2, 69, B.air);
  sink.fill(x0 + 2, deck - 4, 64, x1 - 2, deck - 3, 64, B.glass);
}

export function car(sink: CitySink, rng: Rng, x: number, z: number, alongZ: boolean) {
  const col = rng.pick([B.yellow, B.yellow, B.red, B.blue, B.white, 'minecraft:black_concrete']);
  const [w, l] = [2, 4];
  const x1 = alongZ ? x + w - 1 : x + l - 1;
  const z1 = alongZ ? z + l - 1 : z + w - 1;
  const burnt = rng.chance(0.3);
  sink.fill(x, 1, z, x1, 1, z1, burnt ? B.coal : col);
  if (alongZ) sink.fill(x, 2, z + 1, x1, 2, z1 - 1, burnt ? B.coal : B.blackGlass);
  else sink.fill(x + 1, 2, z, x1 - 1, 2, z1, burnt ? B.coal : B.blackGlass);
  if (burnt && rng.chance(0.6)) {
    sink.set(x, 2, z, B.netherrack);
    sink.set(x, 3, z, B.fire);
    sink.set(x1, 2, z1, B.campfire);
  }
}

/** A car frozen in mid-air by the incursion's pull. */
function floatingCar(sink: CitySink, rng: Rng, x: number, y: number, z: number) {
  const col = rng.pick([B.yellow, B.red, B.blue, B.white, B.blackConcrete]);
  const alongZ = rng.chance(0.5);
  const x1 = alongZ ? x + 1 : x + 3, z1 = alongZ ? z + 3 : z + 1;
  sink.fill(x, y, z, x1, y, z1, col);
  if (alongZ) sink.fill(x, y + 1, z + 1, x1, y + 1, z1 - 1, B.blackGlass);
  else sink.fill(x + 1, y + 1, z, x1 - 1, y + 1, z1, B.blackGlass);
  // shards of street still clinging to it
  if (rng.chance(0.6)) sink.fill(x, y - 1, z, x, y - 1, z1, B.asphalt);
}

function rubblePile(sink: CitySink, rng: Rng, x: number, z: number, r: number) {
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const h = Math.floor(r - Math.hypot(dx, dz) + hash(x + dx, z + dz, 2) * 1.5);
      if (h <= 0) continue;
      const m = hash(x + dx, z + dz, 6) > 0.5 ? B.rubble : hash(x + dx, z + dz, 7) > 0.5 ? B.gravel : B.cracked;
      sink.fill(x + dx, 1, z + dz, x + dx, h, z + dz, m);
    }
  }
  if (rng.chance(0.3)) smokeFire(sink, x, r, z);
  else if (rng.chance(0.2)) {
    sink.set(x, r + 1, z, B.netherrack);
    sink.set(x, r + 2, z, B.fire);
  }
}

function blast(sink: CitySink, cx: number, cy: number, cz: number, r: number) {
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const rr = r * r - dx * dx - dz * dz;
      if (rr < 0) continue;
      const h = Math.floor(Math.sqrt(rr));
      sink.fill(cx + dx, Math.max(1, cy - h), cz + dz, cx + dx, cy + h, cz + dz, B.air);
      if (cy - h - 1 >= 1 && hash(cx + dx, cz + dz, 9) > 0.6) sink.set(cx + dx, cy - h - 1, cz + dz, B.coal);
    }
  }
}

function voidCrack(sink: CitySink, rng: Rng, pts: number[][]) {
  // crystal shards of the other reality jut out along the crack
  for (let s = 0; s < pts.length - 1; s++) {
    const [ax, az] = pts[s], [bx, bz] = pts[s + 1];
    for (let k = 0; k < 3; k++) {
      const t = rng.next();
      const x = Math.round(ax + (bx - ax) * t) + rng.int(-5, 5), z = Math.round(az + (bz - az) * t) + rng.int(-5, 5);
      if (!platformDepth(x, z) || isRoad(x) === false && isRoad(z) === false && rng.chance(0.5)) continue;
      const h = rng.int(3, 7);
      const lx = rng.int(-1, 1), lz = rng.int(-1, 1);
      for (let y = 1; y <= h; y++) {
        const o = Math.floor(y / 3);
        sink.set(x + lx * o, y, z + lz * o, y === h ? B.amethyst : B.rift);
        if (y < h - 1) sink.set(x + lx * o + 1, y, z + lz * o, B.rift);
      }
    }
  }
  for (let s = 0; s < pts.length - 1; s++) {
    const [ax, az] = pts[s], [bx, bz] = pts[s + 1];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const x = Math.round(ax + (bx - ax) * t + (hash(k, s, 3) - 0.5) * 2);
      const z = Math.round(az + (bz - az) * t + (hash(k, s, 4) - 0.5) * 2);
      const w = 1 + (hash(k, s, 5) > 0.6 ? 1 : 0);
      for (let dx = -w - 1; dx <= w + 1; dx++) {
        for (let dz = -w - 1; dz <= w + 1; dz++) {
          const d = platformDepth(x + dx, z + dz);
          if (!d) continue;
          if (Math.abs(dx) <= w && Math.abs(dz) <= w) {
            sink.fill(x + dx, -d - 1, z + dz, x + dx, 2, z + dz, B.air);
            if ((k + dx + dz) % 5 === 0) sink.set(x + dx, -2, z + dz, B.light);
          } else {
            // the chasm walls glow with the other universe
            const h = hash(x + dx, z + dz, 10);
            sink.fill(x + dx, -Math.min(d - 1, 5), z + dz, x + dx, -1, z + dz, h > 0.55 ? B.crying : h > 0.25 ? B.purpleGlass : B.obsidian);
            if (hash(x + dx, z + dz, 8) > 0.35) sink.set(x + dx, 0, z + dz, h > 0.5 ? B.crying : B.obsidian);
          }
        }
      }
    }
  }
}

export function floatingRock(sink: CitySink, rng: Rng, cx: number, cy: number, cz: number, r: number) {
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const rr = r - Math.hypot(dx, dz);
      if (rr <= 0) continue;
      const depth = Math.floor(rr * 1.6 + hash(cx + dx, cz + dz, 1) * 2);
      sink.fill(cx + dx, cy - depth, cz + dz, cx + dx, cy, cz + dz, hash(dx, dz, 2) > 0.8 ? B.crying : B.stone);
      sink.set(cx + dx, cy, cz + dz, B.sidewalk);
    }
  }
  if (rng.chance(0.5)) {
    // chunk of a building riding the rock
    const h = rng.int(3, 7);
    sink.fill(cx - 1, cy + 1, cz - 1, cx + 1, cy + h, cz + 1, rng.pick([B.brick, B.concrete, B.stoneBrick]));
    sink.fill(cx - 1, cy + 2, cz - 1, cx + 1, cy + h - 1, cz - 1, B.darkGlass);
  }
}

/**
 * A piece of the colliding Earth pushing through the sky: a slab of its street with a building
 * hanging from it upside down, windows lit, its tip broken off, and glowing cracks where the two
 * realities meet.
 */
function invertedTower(sink: CitySink, rng: Rng, cx: number, cy: number, cz: number) {
  const r = rng.int(5, 8);
  // the slab of the other street, its pavement facing down at us
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const edge = r - Math.hypot(dx, dz) + hash(cx + dx, cz + dz, 3) * 1.5;
      if (edge <= 0) continue;
      const top = Math.min(4, Math.floor(edge * 0.8) + 1);
      sink.fill(cx + dx, cy + 1, cz + dz, cx + dx, cy + top, cz + dz, hash(dx, dz, 11) > 0.82 ? B.crying : B.deepslate);
      sink.set(cx + dx, cy, cz + dz, Math.abs(dx) < 2 || Math.abs(dz) < 2 ? B.asphalt : B.sidewalk);
    }
  }
  // the building, hanging down
  const w = rng.int(2, 3);
  const h = rng.int(10, 22);
  const wall = rng.pick([B.concrete, B.brick, B.stoneBrick, B.andesite, B.white]);
  const glass = rng.pick([B.darkGlass, B.glass, B.blackGlass]);
  sink.fill(cx - w, cy - h, cz - w, cx + w, cy - 1, cz + w, wall);
  for (let y = cy - h + 1; y <= cy - 2; y++) {
    if ((cy - y) % 3 === 0) continue;
    const lit = hash(cx, y, 12) > 0.75 ? B.litWindow : glass;
    sink.fill(cx - w, y, cz - w + 1, cx - w, y, cz + w - 1, lit);
    sink.fill(cx + w, y, cz - w + 1, cx + w, y, cz + w - 1, glass);
    sink.fill(cx - w + 1, y, cz - w, cx + w - 1, y, cz - w, glass);
    sink.fill(cx - w + 1, y, cz + w, cx + w - 1, y, cz + w, hash(cz, y, 13) > 0.7 ? B.litWindow : glass);
  }
  // the broken tip: chunks bitten out of the bottom floors
  for (let dx = -w; dx <= w; dx++) {
    for (let dz = -w; dz <= w; dz++) {
      const bite = Math.floor(hash(cx + dx, cz + dz, 14) * 4);
      if (bite > 0) sink.fill(cx + dx, cy - h, cz + dz, cx + dx, cy - h + bite - 1, cz + dz, B.air);
    }
  }
  // glowing seams where it tears through
  for (let k = 0; k < 6; k++) {
    const a = rng.next() * Math.PI * 2;
    const x = Math.round(cx + Math.cos(a) * (r - 1)), z = Math.round(cz + Math.sin(a) * (r - 1));
    sink.set(x, cy, z, k % 2 ? B.amethyst : B.rift);
    sink.set(x, cy - 1, z, B.rift);
  }
}
