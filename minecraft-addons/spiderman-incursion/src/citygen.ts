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

function hash(x: number, y: number, s: number): number {
  let n = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function vnoise(x: number, z: number, scale: number, s: number): number {
  const fx = x / scale, fz = z / scale;
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const tx = fx - x0, tz = fz - z0;
  const sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
  const a = hash(x0, z0, s), b = hash(x0 + 1, z0, s), c = hash(x0, z0 + 1, s), d = hash(x0 + 1, z0 + 1, s);
  return (a * (1 - sx) + b * sx) * (1 - sz) + (c * (1 - sx) + d * sx) * sz;
}

class Rng {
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
  yield 0.8;

  // 5. void cracks: reality tearing through the streets ------------------------
  const cracks = [[[20, 40], [60, 52], [70, 30]], [[150, 20], [125, 60], [140, 100]], [[60, 150], [80, 125], [50, 110]]];
  for (const pts of cracks) voidCrack(sink, rng, pts);
  yield 0.86;

  // 6. floating debris lifted by the incursion -----------------------------------
  for (let k = 0; k < 14; k++) {
    const ang = rng.next() * Math.PI * 2;
    const r = 48 + rng.next() * 22;
    const cx = Math.round(80 + Math.cos(ang) * r), cz = Math.round(80 + Math.sin(ang) * r);
    const cy = rng.int(88, 104);
    floatingRock(sink, rng, cx, cy, cz, rng.int(3, 6));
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

function windowColumn(x: number, z: number, y: number, seed: number): string {
  const h = hash(x * 3 + z, y, seed);
  if (h > 0.93) return B.litWindow;
  if (h > 0.82) return B.blackGlass;
  if (h > 0.70) return B.air; // blown-out
  return seed % 2 ? B.glass : B.darkGlass;
}

function tower(sink: CitySink, rng: Rng, x0: number, z0: number, x1: number, z1: number, height: number, style: number) {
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
  // burning floors
  if (rng.chance(0.55)) {
    const fy = Math.floor(rng.int(3, Math.max(4, height - 6)) / 4) * 4 + 1;
    const fx = rng.int(x0 + 1, x1 - 1), fz = rng.int(z0 + 1, z1 - 1);
    sink.set(fx, fy, fz, B.netherrack);
    sink.set(fx, fy + 1, fz, B.fire);
    sink.set(fx + 1, fy, fz, B.magma);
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
    tower(sink, rng, a + inset, b + inset, c - inset, d - inset, h, rng.int(0, 5));
  }
}

function church(sink: CitySink, x0: number, z0: number, x1: number, z1: number, info: CityInfo) {
  // nave
  const nx0 = x0 + 4, nx1 = x0 + 24, nz0 = z0 + 6, nz1 = z1 - 6;
  sink.fill(nx0, 1, nz0, nx1, 12, nz1, B.stoneBrick);
  sink.fill(nx0 + 1, 1, nz0 + 1, nx1 - 1, 11, nz1 - 1, B.air);
  // stained glass windows
  for (let x = nx0 + 3; x < nx1 - 1; x += 4) {
    sink.fill(x, 4, nz0, x + 1, 9, nz0, x % 8 < 4 ? B.redGlass : B.blueGlass);
    sink.fill(x, 4, nz1, x + 1, 9, nz1, x % 8 < 4 ? B.yellowGlass : B.redGlass);
  }
  // pitched roof (stepped)
  for (let k = 0; k < 6; k++) sink.fill(nx0, 13 + k, nz0 + k, nx1, 13 + k, nz1 - k, B.roof);
  // door
  sink.fill(nx1, 1, Math.floor((nz0 + nz1) / 2) - 1, nx1, 5, Math.floor((nz0 + nz1) / 2) + 1, B.air);
  // bell tower at the west end
  const bx = info.bell.x, bz = info.bell.z;
  sink.fill(bx - 3, 1, bz - 3, bx + 3, 34, bz + 3, B.stoneBrick);
  sink.fill(bx - 2, 1, bz - 2, bx + 2, 34, bz + 2, B.air);
  sink.fill(bx - 3, 27, bz - 3, bx + 3, 30, bz + 3, B.air);
  for (const [cx, cz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) sink.fill(bx + cx, 27, bz + cz, bx + cx, 30, bz + cz, B.chiseled);
  sink.fill(bx - 3, 26, bz - 3, bx + 3, 26, bz + 3, B.stoneBrick);
  sink.set(bx, info.bell.y - 1, bz, B.stoneBrick);
  sink.set(bx, info.bell.y, bz, B.bell);
  for (let k = 0; k < 5; k++) sink.fill(bx - 3 + k, 35 + k, bz - 3 + k, bx + 3 - k, 35 + k, bz + 3 - k, B.roof);
  // inner staircase (stacked platforms to climb or crawl)
  for (let y = 4; y < 26; y += 4) sink.fill(bx - 2, y, bz - 2 + ((y / 4) % 2) * 3, bx + 2, y, bz - 1 + ((y / 4) % 2) * 3, B.stoneBrick);
  // altar where the echo rests
  const e = info.echoes[0].pos;
  sink.fill(Math.floor(e.x) - 1, 1, Math.floor(e.z) - 1, Math.floor(e.x) + 1, 1, Math.floor(e.z) + 1, B.chiseled);
  // damage
  blast(sink, nx0 + 14, 12, nz0, 4);
  blast(sink, nx1, 16, nz1 - 3, 3);
  sink.set(nx0 + 6, 1, nz0 + 4, B.mossy);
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

function car(sink: CitySink, rng: Rng, x: number, z: number, alongZ: boolean) {
  const col = rng.pick([B.yellow, B.yellow, B.red, B.blue, B.white, 'minecraft:black_concrete']);
  const [w, l] = [2, 4];
  const x1 = alongZ ? x + w - 1 : x + l - 1;
  const z1 = alongZ ? z + l - 1 : z + w - 1;
  const burnt = rng.chance(0.3);
  sink.fill(x, 1, z, x1, 1, z1, burnt ? B.coal : col);
  if (alongZ) sink.fill(x, 2, z + 1, x1, 2, z1 - 1, burnt ? B.coal : B.blackGlass);
  else sink.fill(x + 1, 2, z, x1 - 1, 2, z1, burnt ? B.coal : B.blackGlass);
  if (burnt && rng.chance(0.5)) {
    sink.set(x, 2, z, B.netherrack);
    sink.set(x, 3, z, B.fire);
  }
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
  if (rng.chance(0.25)) {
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
          } else if (hash(x + dx, z + dz, 8) > 0.35) {
            sink.set(x + dx, 0, z + dz, hash(x + dx, z + dz, 10) > 0.5 ? B.crying : B.obsidian);
          }
        }
      }
    }
  }
}

function floatingRock(sink: CitySink, rng: Rng, cx: number, cy: number, cz: number, r: number) {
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
