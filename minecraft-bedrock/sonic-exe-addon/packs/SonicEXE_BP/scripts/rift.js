// Their worlds, as real custom dimensions (Script API 2.8+):
//   sonicexe:exe_world        Sonic.exe's world: orange sky, dead palms, watching flowers
//   sonicexe:xoniezer_world   Xoniezer's world: gray sky, a bloodshot eye for a sun, tall dead
//                             trees, hanging bodies, and his castle
// Custom dimensions start as void, so terrain is generated here, chunk by chunk, around
// every player inside them. Rifts/gateways tear open in the Overworld and pull you in.
import { world, system, BlockVolume } from "@minecraft/server";
import { placeLootChest } from "./loot.js";
import { realmScare } from "./dread.js";
import {
  TV_ID, rand, randInt, pick, chance, now, safe, after, isValid, dist, flatDir, findGround, spotAround,
  sound, voice, say, title, actionBar, exeSays, exeWhispers, effect, clearEffect, fade, particle, shake,
  perm, setBlock, setMovement, playersIn, allPlayers, knock,
} from "./util.js";
import { config, worldState, saveWorld, pdata, savePlayer } from "./store.js";
import {
  startHunt, startWatch, spawnTentacles, spawnIllusions, endScenesFor, lock, unlock, resetPlayerControls, sceneFor,
} from "./exe.js";

export const REALMS = {
  exe: {
    id: "exe", dim: "sonicexe:exe_world", sky: "sonicexe:rift_sky", eye: null, fog: "sonicexe:rift_fog",
    music: "sonicexe.music.rift", portal: "sonicexe:rift_portal", spawn: { x: 0.5, z: 24.5 }, seed: 1666,
    welcome: ["§6WELCOME TO MY WORLD", "§8you shouldn't be here"], particle: "sonicexe:rift_embers",
  },
  x: {
    id: "x", dim: "sonicexe:xoniezer_world", sky: "sonicexe:x_sky", eye: "sonicexe:sky_eye", fog: "sonicexe:x_fog",
    music: "sonicexe.music.x_realm", portal: "sonicexe:x_gateway", spawn: { x: 0.5, z: 46.5 }, seed: 6669,
    welcome: ["§5WELCOME TO MY KINGDOM", "§8every dimension is mine"], particle: "sonicexe:ash",
  },
};
const FLOOR_Y = 40;
const GEN_RADIUS = 4; // chunks around each player
const PROP_TYPES = ["sonicexe:dead_palm", "sonicexe:eye_flower", "sonicexe:x_eye_flower", "sonicexe:corpse", "sonicexe:totem",
  "sonicexe:x_tree", "sonicexe:hanging_body", "sonicexe:flesh_tentacle"];

const portals = new Map(); // portal id -> { playerId, realm, until, nextPull, nextFx, nextHum, lights }
const sessions = new Map(); // player id -> session
const followers = new Map(); // player id -> { sky, eye }
const generated = new Set(); // "realm:cx:cz" known generated this run
const queued = new Set();
const queue = [];
let genRunning = false;

export function realmDim(realm) {
  return safe(() => world.getDimension(REALMS[realm].dim));
}

export function realmOf(entity) {
  const id = safe(() => entity.dimension.id, "");
  return Object.values(REALMS).find((r) => r.dim === id)?.id;
}

export function inSession(player) {
  return sessions.has(player.id);
}

/** Call from system.beforeEvents.startup. */
export function registerDimensions(registry) {
  for (const r of Object.values(REALMS)) {
    try {
      registry.registerCustomDimension(r.dim);
    } catch (e) {
      console.warn(`[Sonic.exe] could not register ${r.dim}: ${e}`);
    }
  }
}

// ================================================================ terrain
function hash2(x, z, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x, z, s) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, s), b = hash2(xi + 1, zi, s), c = hash2(xi, zi + 1, s), d = hash2(xi + 1, zi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, z, s) {
  return vnoise(x / 56, z / 56, s) * 0.55 + vnoise(x / 22, z / 22, s + 1) * 0.3 + vnoise(x / 9, z / 9, s + 2) * 0.15;
}

export function heightAt(realm, x, z) {
  const r = REALMS[realm];
  let h;
  if (realm === "exe") {
    h = 64 + (fbm(x, z, r.seed) - 0.5) * 18;
  } else {
    const ridge = 1 - Math.abs(vnoise(x / 70, z / 70, r.seed + 9) * 2 - 1);
    h = 64 + (fbm(x, z, r.seed) - 0.5) * 22 + ridge * ridge * 10;
  }
  const d = Math.hypot(x, z);
  if (d < 36) h = h + (66 - h) * Math.min(1, (36 - d) / 14); // flatten for the castle / altar
  return Math.round(h);
}

const PAL = {};
function palette(realm) {
  if (PAL[realm]) return PAL[realm];
  const common = {
    bedrock: perm("minecraft:bedrock"),
    air: perm("minecraft:air"),
    deadBush: perm("minecraft:deadbush", "minecraft:dead_bush"),
    deadGrass: perm("sonicexe:dead_grass"),
    blood: perm("sonicexe:blood_puddle"),
    splat: perm("sonicexe:blood_splatter"),
    bone: perm("minecraft:bone_block"),
    black: perm("minecraft:blackstone", "minecraft:obsidian"),
    basalt: perm("minecraft:basalt", "minecraft:blackstone"),
  };
  PAL[realm] = realm === "exe" ? {
    ...common,
    base: perm("minecraft:red_sandstone", "minecraft:sandstone", "minecraft:stone"),
    sub: perm("minecraft:coarse_dirt", ["minecraft:dirt", { dirt_type: "coarse" }], "minecraft:dirt"),
    tops: [
      [0.5, perm("minecraft:red_sand", ["minecraft:sand", { sand_type: "red" }], "minecraft:sand")],
      [0.7, perm("minecraft:sand")],
      [0.84, perm("minecraft:coarse_dirt", "minecraft:dirt")],
      [0.93, perm("minecraft:orange_terracotta", "minecraft:hardened_clay")],
      [1.01, perm("minecraft:podzol", "minecraft:dirt")],
    ],
  } : {
    ...common,
    base: perm("minecraft:deepslate", "minecraft:stone"),
    sub: perm("minecraft:dirt"),
    tops: [
      [0.24, perm("minecraft:podzol", "minecraft:dirt")],
      [0.46, perm("minecraft:coarse_dirt", "minecraft:dirt")],
      [0.6, perm("minecraft:gravel")],
      [0.74, perm("minecraft:soul_soil", "minecraft:soul_sand")],
      [0.86, perm("minecraft:mud", "minecraft:dirt")],
      [1.01, perm("minecraft:mycelium", "minecraft:podzol")],
    ],
    web: perm("minecraft:web", "minecraft:cobweb"),
    skull: perm("minecraft:skeleton_skull", "minecraft:skull"),
    sculk: perm("minecraft:sculk", "minecraft:soul_soil"),
  };
  return PAL[realm];
}

function fill(dim, x1, y1, z1, x2, y2, z2, p) {
  if (!p || y2 < y1) return;
  safe(() => dim.fillBlocks(new BlockVolume({ x: x1, y: y1, z: z1 }, { x: x2, y: y2, z: z2 }), p));
}

function isGenerated(realm, dim, cx, cz) {
  const key = `${realm}:${cx}:${cz}`;
  if (generated.has(key)) return true;
  const b = safe(() => dim.getBlock({ x: cx * 16, y: FLOOR_Y, z: cz * 16 }));
  if (b && b.typeId === "minecraft:bedrock") {
    generated.add(key);
    return true;
  }
  return false;
}

function* genChunk(realm, dim, cx, cz) {
  const x0 = cx * 16, z0 = cz * 16;
  if (!safe(() => dim.getBlock({ x: x0, y: FLOOR_Y, z: z0 }))) return false; // not loaded yet
  const P = palette(realm);
  const H = [];
  let minH = 999;
  for (let i = 0; i < 256; i++) {
    const h = heightAt(realm, x0 + (i & 15), z0 + (i >> 4));
    H.push(h);
    minH = Math.min(minH, h);
  }
  fill(dim, x0, FLOOR_Y, z0, x0 + 15, FLOOR_Y, z0 + 15, P.bedrock);
  fill(dim, x0, FLOOR_Y + 1, z0, x0 + 15, minH - 4, z0 + 15, P.base);
  yield;
  const seed = REALMS[realm].seed;
  for (let i = 0; i < 256; i++) {
    const x = x0 + (i & 15), z = z0 + (i >> 4), h = H[i];
    fill(dim, x, minH - 3, z, x, h - 4, z, P.base);
    fill(dim, x, h - 3, z, x, h - 1, z, P.sub);
    // big soft patches with slightly ragged edges, like vanilla biomes' surface blocks
    const n = vnoise(x / 15, z / 15, seed + 5) * 0.8 + vnoise(x / 4, z / 4, seed + 6) * 0.14 + hash2(x, z, seed) * 0.06;
    const top = P.tops.find(([t]) => n < t)[1];
    setBlock(dim, { x, y: h, z }, top);
    const roll = hash2(x, z, seed + 11);
    const deco = realm === "exe"
      ? (roll < 0.05 ? P.deadBush : roll < 0.13 ? P.deadGrass : roll < 0.155 ? P.blood : roll < 0.17 ? P.splat : null)
      : (roll < 0.04 ? P.deadBush : roll < 0.1 ? P.deadGrass : roll < 0.13 ? P.blood : roll < 0.145 ? P.splat
        : roll < 0.152 ? P.web : roll < 0.156 ? P.skull : roll < 0.162 ? P.bone : null);
    if (deco) setBlock(dim, { x, y: h + 1, z }, deco);
    if (realm === "x" && hash2(x, z, seed + 17) < 0.012) setBlock(dim, { x, y: h, z }, P.sculk);
    if ((i & 31) === 31) yield;
  }
  // spikes of black rock
  if (hash2(cx, cz, seed + 23) < (realm === "x" ? 0.35 : 0.2)) {
    const sx = x0 + 3 + Math.floor(hash2(cx, cz, seed + 24) * 10), sz = z0 + 3 + Math.floor(hash2(cx, cz, seed + 25) * 10);
    const base = heightAt(realm, sx, sz);
    const tall = 4 + Math.floor(hash2(cx, cz, seed + 26) * (realm === "x" ? 14 : 9));
    for (let y = 0; y < tall; y++) {
      const w = y < tall * 0.35 ? 1 : 0;
      fill(dim, sx - w, base + 1 + y, sz - w, sx + w, base + 1 + y, sz + w, hash2(sx + y, sz, seed + 27) < 0.2 ? P.basalt : P.black);
    }
  }
  yield;
  if (Math.hypot(x0 + 8, z0 + 8) > 40) spawnFeatures(realm, dim, cx, cz, H);
  generated.add(`${realm}:${cx}:${cz}`);
  return true;
}

function spawnFeatures(realm, dim, cx, cz, H) {
  const seed = REALMS[realm].seed;
  const at = (k) => {
    const lx = 2 + Math.floor(hash2(cx, cz, seed + 100 + k) * 12), lz = 2 + Math.floor(hash2(cx, cz, seed + 200 + k) * 12);
    return { x: cx * 16 + lx + 0.5, y: H[lz * 16 + lx] + 1, z: cz * 16 + lz + 0.5 };
  };
  const sp = REALMS[realm].spawn;
  const spawn = (type, k) => {
    const loc = at(k);
    if (Math.hypot(loc.x - sp.x, loc.z - sp.z) < 9) return undefined; // keep the arrival point clear
    const e = safe(() => dim.spawnEntity(type, loc));
    if (e) safe(() => e.teleport(loc, { rotation: { x: 0, y: hash2(cx, cz, seed + k) * 360 } }));
    return e;
  };
  const roll = (k) => hash2(cx, cz, seed + 300 + k);
  // a chest of god loot, with a body slumped next to it
  const cache = (k, w) => {
    const loc = at(k);
    if (Math.hypot(loc.x - sp.x, loc.z - sp.z) < 9) return;
    if (placeLootChest(dim, { x: Math.floor(loc.x), y: loc.y, z: Math.floor(loc.z) }, "cache", w)) {
      safe(() => dim.spawnEntity("sonicexe:corpse", { x: loc.x + 1, y: loc.y, z: loc.z }));
    }
  };
  if (realm === "exe") {
    if (roll(1) < 0.4) spawn("sonicexe:dead_palm", 1);
    if (roll(2) < 0.55) spawn("sonicexe:eye_flower", 2);
    if (roll(3) < 0.3) spawn("sonicexe:eye_flower", 3);
    if (roll(4) < 0.2) spawn("sonicexe:corpse", 4);
    if (roll(5) < 0.05) spawn("sonicexe:totem", 5);
    if (roll(9) < 0.06) cache(9, "exe");
  } else {
    if (roll(1) < 0.45) {
      const tree = spawn("sonicexe:x_tree", 1);
      if (tree && roll(6) < 0.45) {
        const l = tree.location;
        const body = safe(() => dim.spawnEntity("sonicexe:hanging_body", { x: l.x + 2.5, y: l.y + 9, z: l.z }));
        if (body) safe(() => body.teleport(body.location, { rotation: { x: 0, y: roll(7) * 360 } }));
      }
    }
    if (roll(2) < 0.2) spawn("sonicexe:dead_palm", 2);
    if (roll(3) < 0.55) spawn("sonicexe:x_eye_flower", 3);
    if (roll(4) < 0.25) spawn("sonicexe:x_eye_flower", 4);
    if (roll(5) < 0.18) spawn("sonicexe:corpse", 5);
    if (roll(8) < 0.12) spawn("sonicexe:flesh_tentacle", 8);
    if (roll(9) < 0.06) cache(9, "x");
  }
}

/** Queue every missing chunk around a position. */
function requestAround(realm, dim, loc, radius = GEN_RADIUS) {
  const pcx = Math.floor(loc.x / 16), pcz = Math.floor(loc.z / 16);
  const list = [];
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      const cx = pcx + dx, cz = pcz + dz;
      const key = `${realm}:${cx}:${cz}`;
      if (queued.has(key) || isGenerated(realm, dim, cx, cz)) continue;
      list.push({ realm, cx, cz, d: dx * dx + dz * dz, key });
    }
  }
  list.sort((a, b) => a.d - b.d);
  for (const j of list) {
    queued.add(j.key);
    queue.push(j);
  }
  if (!genRunning && queue.length) startGen();
}

function startGen() {
  genRunning = true;
  const job = function* () {
    while (queue.length) {
      const j = queue.shift();
      const dim = realmDim(j.realm);
      try {
        if (dim) yield* genChunk(j.realm, dim, j.cx, j.cz);
      } catch (e) {
        console.warn(`[Sonic.exe] terrain error: ${e}`);
      }
      queued.delete(j.key);
      yield;
    }
    genRunning = false;
  };
  const id = safe(() => system.runJob(job()));
  if (id === undefined) {
    const g = job();
    const iv = system.runInterval(() => {
      for (let i = 0; i < 8; i++) {
        if (g.next().done) return system.clearRun(iv);
      }
    }, 1);
  }
}

// ================================================================ structures
function* buildAltar(dim) {
  const P = palette("exe");
  const brick = perm("minecraft:polished_blackstone_bricks", "minecraft:nether_brick");
  const red = perm("minecraft:red_nether_brick", "minecraft:nether_brick");
  const h = 66;
  fill(dim, -4, h, -4, 4, h, 4, red);
  fill(dim, -3, h, -3, 3, h, 3, brick);
  for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) fill(dim, x, h + 1, z, x, h + 4, z, red);
  for (let i = 0; i < 12; i++) setBlock(dim, { x: randInt(-3, 3), y: h + 1, z: randInt(-3, 3) }, P.blood);
  yield;
  for (const [x, yaw] of [[-6, 90], [6, -90]]) {
    const e = safe(() => dim.spawnEntity("sonicexe:totem", { x: x + 0.5, y: h + 1, z: 0.5 }));
    if (e) safe(() => e.teleport(e.location, { rotation: { x: 0, y: yaw } }));
  }
  yield;
  // his offerings: four chests of god loot on the altar
  [[-3, 0], [3, 0], [0, -3], [0, 3]].forEach(([x, z], i) => placeLootChest(dim, { x, y: h + 1, z }, "god", "exe", i));
}

/** Xoniezer's castle: walls, towers, a gate, a throne, cages, hanging bodies, blood. */
function* buildCastle(dim) {
  const P = palette("x");
  const B = {
    wall: perm("minecraft:deepslate_bricks", "minecraft:stone_bricks"),
    crack: perm("minecraft:cracked_deepslate_bricks", "minecraft:cracked_stone_bricks", "minecraft:stone_bricks"),
    dark: perm("minecraft:polished_blackstone_bricks", "minecraft:nether_brick"),
    floor: perm("minecraft:polished_blackstone", "minecraft:blackstone"),
    cry: perm("minecraft:crying_obsidian", "minecraft:obsidian"),
    bars: perm("minecraft:iron_bars"),
    chain: perm("minecraft:chain", "minecraft:iron_chain"),
    lantern: perm(["minecraft:soul_lantern", { hanging: true }], "minecraft:soul_lantern"),
    carpet: perm("minecraft:red_carpet", ["minecraft:carpet", { color: "red" }]),
    air: P.air,
  };
  const g = 66; // ground level inside the flattened area
  const X1 = -15, X2 = 15, Z1 = -24, Z2 = -4, TOP = g + 14;
  // foundation + floor
  fill(dim, X1 - 3, g - 3, Z1 - 3, X2 + 3, g, Z2 + 3, B.dark);
  fill(dim, X1, g, Z1, X2, g, Z2, B.floor);
  yield;
  // walls (hollow box), then knock the inside out
  fill(dim, X1, g + 1, Z1, X2, TOP, Z1, B.wall);
  fill(dim, X1, g + 1, Z2, X2, TOP, Z2, B.wall);
  fill(dim, X1, g + 1, Z1, X1, TOP, Z2, B.wall);
  fill(dim, X2, g + 1, Z1, X2, TOP, Z2, B.wall);
  yield;
  for (let i = 0; i < 60; i++) {
    const side = randInt(0, 3);
    const y = randInt(g + 1, TOP);
    const loc = side === 0 ? { x: randInt(X1, X2), y, z: Z1 } : side === 1 ? { x: randInt(X1, X2), y, z: Z2 }
      : side === 2 ? { x: X1, y, z: randInt(Z1, Z2) } : { x: X2, y, z: randInt(Z1, Z2) };
    setBlock(dim, loc, chance(0.7) ? B.crack : B.cry);
  }
  // crenellations
  for (let x = X1; x <= X2; x += 2) {
    setBlock(dim, { x, y: TOP + 1, z: Z1 }, B.dark);
    setBlock(dim, { x, y: TOP + 1, z: Z2 }, B.dark);
  }
  for (let z = Z1; z <= Z2; z += 2) {
    setBlock(dim, { x: X1, y: TOP + 1, z }, B.dark);
    setBlock(dim, { x: X2, y: TOP + 1, z }, B.dark);
  }
  yield;
  // towers with black spires
  for (const [tx, tz] of [[X1, Z1], [X2, Z1], [X1, Z2], [X2, Z2]]) {
    fill(dim, tx - 3, g + 1, tz - 3, tx + 3, TOP + 8, tz + 3, B.dark);
    fill(dim, tx - 2, g + 1, tz - 2, tx + 2, TOP + 7, tz + 2, B.air);
    for (let k = 0; k < 7; k++) fill(dim, tx - 3 + Math.ceil(k / 2), TOP + 9 + k, tz - 3 + Math.ceil(k / 2), tx + 3 - Math.ceil(k / 2), TOP + 9 + k, tz + 3 - Math.ceil(k / 2), B.dark);
    yield;
  }
  // gate in the south wall with a half-raised portcullis
  fill(dim, -2, g + 1, Z2, 2, g + 7, Z2, B.air);
  fill(dim, -2, g + 5, Z2, 2, g + 7, Z2, B.bars);
  // carpet to the throne, throne of crying obsidian
  fill(dim, -1, g + 1, Z1 + 3, 1, g + 1, Z2 - 1, B.carpet);
  fill(dim, -3, g + 1, Z1 + 1, 3, g + 1, Z1 + 3, B.floor);
  fill(dim, -1, g + 2, Z1 + 1, 1, g + 2, Z1 + 2, B.dark);
  fill(dim, -1, g + 3, Z1 + 1, 1, g + 6, Z1 + 1, B.cry);
  yield;
  // cages with bones and skulls
  for (const cx of [-11, -6, 6, 11]) {
    const cz = Z1 + 6;
    fill(dim, cx - 1, g + 1, cz - 1, cx + 1, g + 4, cz + 1, B.bars);
    fill(dim, cx, g + 1, cz, cx, g + 3, cz, B.air);
    setBlock(dim, { x: cx, y: g + 1, z: cz }, P.bone);
    setBlock(dim, { x: cx, y: g + 2, z: cz }, P.skull);
  }
  // chains and soul lanterns from the walls, cobwebs in corners, blood everywhere
  for (const x of [-12, -8, -4, 4, 8, 12]) {
    fill(dim, x, TOP - 4, Z1 + 1, x, TOP, Z1 + 1, B.chain);
    setBlock(dim, { x, y: TOP - 5, z: Z1 + 1 }, B.lantern);
  }
  for (let i = 0; i < 40; i++) setBlock(dim, { x: randInt(X1 + 1, X2 - 1), y: g + 1, z: randInt(Z1 + 1, Z2 - 1) }, chance(0.6) ? P.blood : P.splat);
  for (let i = 0; i < 18; i++) setBlock(dim, { x: chance(0.5) ? X1 + 1 : X2 - 1, y: randInt(g + 2, TOP - 1), z: randInt(Z1 + 1, Z2 - 1) }, P.web);
  yield;
  for (const [x, z] of [[-9, -10], [9, -10], [-5, -16], [5, -16], [0, -9]]) {
    const e = safe(() => dim.spawnEntity("sonicexe:hanging_body", { x: x + 0.5, y: g + 6, z: z + 0.5 }));
    if (e) safe(() => e.teleport(e.location, { rotation: { x: 0, y: randInt(0, 359) } }));
  }
  for (const [x, z] of [[-3, -4.5], [3, -4.5]]) {
    const f = safe(() => dim.spawnEntity("sonicexe:x_eye_flower", { x: x + 0.5, y: g + 1, z: z + 2.5 }));
    if (f) safe(() => f.teleport(f.location, { rotation: { x: 0, y: 0 } }));
  }
  yield;
  // his treasury: four chests of god loot on the throne dais
  [[-3, Z1 + 1], [3, Z1 + 1], [-3, Z1 + 3], [3, Z1 + 3]].forEach(([x, z], i) => placeLootChest(dim, { x, y: g + 2, z }, "god", "x", i));
}

// worldState().structures[realm]: 1 = being built, 2 = finished
const building = new Set();
function structureReady(realm) {
  return worldState().structures?.[realm] === 2;
}

/** Worlds whose altar / castle were built before the god loot existed get their chests once. */
function ensureLoot(realm) {
  const ws = worldState();
  ws.loot = ws.loot ?? {};
  if (ws.loot[realm]) return;
  const dim = realmDim(realm);
  if (!dim || !safe(() => dim.getBlock({ x: 0, y: FLOOR_Y, z: -21 }))) return;
  ws.loot[realm] = true;
  saveWorld();
  if (realm === "x") [[-3, -23], [3, -23], [-3, -21], [3, -21]].forEach(([x, z], i) => placeLootChest(dim, { x, y: 68, z }, "god", "x", i));
  else [[-3, 0], [3, 0], [0, -3], [0, 3]].forEach(([x, z], i) => placeLootChest(dim, { x, y: 67, z }, "god", "exe", i));
}

function ensureStructure(realm) {
  const ws = worldState();
  ws.structures = ws.structures ?? {};
  if (ws.structures[realm] === 2) return ensureLoot(realm);
  if (building.has(realm)) return;
  const dim = realmDim(realm);
  if (!dim || !safe(() => dim.getBlock({ x: 0, y: FLOOR_Y, z: 0 }))) return; // not loaded yet
  // The castle sits north of the spawn: make sure its ground exists before building on it.
  requestAround(realm, dim, { x: 0, z: -14 }, 2);
  for (let cx = -2; cx <= 1; cx++) for (let cz = -3; cz <= 1; cz++) if (!isGenerated(realm, dim, cx, cz)) return;
  building.add(realm);
  ws.structures[realm] = 1;
  saveWorld();
  const job = function* () {
    try {
      yield* (realm === "x" ? buildCastle(dim) : buildAltar(dim));
      worldState().structures[realm] = 2;
      worldState().loot = { ...(worldState().loot ?? {}), [realm]: true };
      saveWorld();
    } catch (e) {
      console.warn(`[Sonic.exe] structure error: ${e}`);
    }
    building.delete(realm);
  };
  if (!safe(() => (system.runJob(job()), true), false)) building.delete(realm);
}

// ================================================================ portals
export function openRiftNear(player, realm = "exe") {
  if (inSession(player) || pdata(player).inRift || realmOf(player)) return false;
  if (!realmDim(realm)) return false;
  const spot = spotAround(player, 7, 0, 35) ?? spotAround(player, 6, 180, 180);
  if (!spot) return false;
  const e = safe(() => player.dimension.spawnEntity(REALMS[realm].portal, { x: spot.x, y: spot.y + 0.2, z: spot.z }));
  if (!e) return false;
  const lights = lightUp(player.dimension, spot);
  portals.set(e.id, { playerId: player.id, realm, until: now() + 20 * 45, nextPull: now() + 20, nextFx: now(), nextHum: now() + 40, lights });
  // it tears open: a flash, the ground shakes, thunder
  particle(player.dimension, "sonicexe:rift_flash", spot);
  particle(player.dimension, realm === "x" ? "sonicexe:gate_spray" : "sonicexe:rift_sparks", spot);
  for (const p of playersIn(player.dimension, spot, 32)) {
    const near = dist(p.location, spot) < 14;
    sound(p, realm === "x" ? "sonicexe.fx.x_gateway" : "sonicexe.fx.rift_open", 1, 1, spot);
    sound(p, "ambient.weather.thunder", 0.6, 0.8);
    title(p, " ", realm === "x" ? "§5something opened its mouth..." : "§8something tore open...", 50);
    shake(p, near ? 0.55 : 0.25, 1.4);
    if (near) {
      if (realm === "x") fade(p, 0.45, 0.05, 0.7, 0.04, 0.12, 0.7);
      else fade(p, 1.0, 0.55, 0.2, 0.04, 0.12, 0.7);
    }
  }
  if (realm === "x") xLine(player, "Come, mortal. Paradise awaits.");
  else exeWhispers(player, "Come. My world. Your grave.");
  return true;
}

// ---------------------------------------------------------------- real light around open portals
const LIGHT = () => perm("minecraft:light_block_15", ["minecraft:light_block", { block_light_level: 15 }]);

function lightUp(dim, spot) {
  const out = [];
  const pm = LIGHT();
  if (!pm) return out;
  for (const dy of [1, 3]) {
    const loc = { x: Math.floor(spot.x), y: Math.floor(spot.y) + dy, z: Math.floor(spot.z) };
    const b = safe(() => dim.getBlock(loc));
    if (b && b.isAir && setBlock(dim, loc, pm)) out.push({ dim: dim.id, ...loc });
  }
  if (out.length) {
    const ws = worldState();
    ws.portalLights = [...(ws.portalLights ?? []), ...out];
    saveWorld();
  }
  return out;
}

function lightsOff(list) {
  const air = perm("minecraft:air");
  for (const l of list ?? []) {
    const dim = safe(() => world.getDimension(l.dim));
    const b = dim && safe(() => dim.getBlock(l));
    if (b && /light_block/.test(b.typeId)) setBlock(dim, l, air);
  }
  const ws = worldState();
  if (ws.portalLights?.length) {
    const keys = new Set((list ?? []).map((l) => `${l.dim}|${l.x}|${l.y}|${l.z}`));
    ws.portalLights = ws.portalLights.filter((l) => !keys.has(`${l.dim}|${l.x}|${l.y}|${l.z}`));
    saveWorld();
  }
}

/** Lights left behind by portals that were open when the world closed. */
export function cleanPortalLights() {
  const list = worldState().portalLights;
  if (list?.length) lightsOff([...list]);
}

function closePortal(id, pt, e, implode = true) {
  portals.delete(id);
  lightsOff(pt.lights);
  if (isValid(e)) {
    if (implode) {
      particle(e.dimension, "sonicexe:rift_flash", e.location);
      for (const p of playersIn(e.dimension, e.location, 24)) sound(p, "sonicexe.fx.teleport", 0.6, 1, e.location);
    }
    safe(() => e.remove());
  }
}

/** Runs every 4 ticks. */
export function portalTick() {
  for (const [id, pt] of [...portals]) {
    const e = world.getEntity(id);
    if (!isValid(e)) {
      portals.delete(id);
      lightsOff(pt.lights);
      continue;
    }
    const t = now();
    if (t > pt.until) {
      closePortal(id, pt, e);
      const victim = world.getEntity(pt.playerId);
      if (isValid(victim) && config().brutality >= 4 && chance(0.5) && !pdata(victim).inRift) {
        if (pt.realm === "x") xLine(victim, "Never. You don't get to say no, mortal.", "x_never");
        else exeSays(victim, "Join the others. In pieces.", "join_me");
        after(30, () => enterRift(victim, "dragged", pt.realm));
      }
      continue;
    }
    // everything around it gets sucked in
    particle(e.dimension, pt.realm === "x" ? "sonicexe:void_swirl" : "sonicexe:rift_swirl", e.location);
    if (t >= pt.nextFx) {
      pt.nextFx = t + 12;
      particle(e.dimension, pt.realm === "x" ? "sonicexe:blood_drip" : "sonicexe:rift_embers", { x: e.location.x, y: e.location.y + 2, z: e.location.z });
      particle(e.dimension, pt.realm === "x" ? "sonicexe:gate_spray" : "sonicexe:rift_sparks", e.location);
    }
    if (t >= pt.nextHum) {
      pt.nextHum = t + 40;
      for (const p of playersIn(e.dimension, e.location, 20)) {
        sound(p, pt.realm === "x" ? "sonicexe.fx.x_strings" : "sonicexe.fx.glitch", 0.5, 0.7, e.location);
        if (dist(p.location, e.location) < 10) shake(p, 0.08, 1.8);
      }
    }
    for (const p of playersIn(e.dimension, e.location, 12)) {
      const d = dist(p.location, e.location);
      if (d < 1.8) {
        closePortal(id, pt, e, false);
        shake(p, 0.8, 1.0);
        fade(p, 1, 1, 1, 0.02, 0.25, 0.8);
        enterRift(p, "portal", pt.realm);
        break;
      }
      if (t >= pt.nextPull) {
        const dir = flatDir(p.location, e.location);
        knock(p, dir.x, dir.z, 0.05 + (12 - d) * 0.025, 0);
      }
    }
    if (t >= pt.nextPull) pt.nextPull = t + 8;
  }
  for (const [pid, s] of sessions) {
    if (s.phase !== "active" || !s.exitId) continue;
    const p = world.getEntity(pid);
    const tv = world.getEntity(s.exitId);
    if (isValid(p) && isValid(tv) && dist(p.location, tv.location) < 1.9) leaveRift(p, "escaped");
  }
}

/** Runs every 2 ticks: skies and the sky-eye follow players inside the realms. */
export function followTick() {
  for (const [pid, f] of [...followers]) {
    const p = world.getEntity(pid);
    if (!isValid(p) || !realmOf(p)) {
      removeFollowers(pid);
      continue;
    }
    const l = p.location;
    const sky = f.sky && world.getEntity(f.sky);
    if (isValid(sky)) safe(() => sky.teleport({ x: l.x, y: l.y - 2, z: l.z }, { dimension: p.dimension }));
    const eye = f.eye && world.getEntity(f.eye);
    if (isValid(eye)) safe(() => eye.teleport({ x: l.x + 6, y: l.y + 40, z: l.z - 54 }, { dimension: p.dimension }));
  }
}

function addFollowers(player, realm) {
  removeFollowers(player.id);
  const r = REALMS[realm];
  const l = player.location;
  const sky = safe(() => player.dimension.spawnEntity(r.sky, { x: l.x, y: l.y - 2, z: l.z }));
  const eye = r.eye ? safe(() => player.dimension.spawnEntity(r.eye, { x: l.x + 6, y: l.y + 40, z: l.z - 54 })) : undefined;
  followers.set(player.id, { sky: sky?.id, eye: eye?.id });
}

function removeFollowers(pid) {
  const f = followers.get(pid);
  followers.delete(pid);
  for (const id of [f?.sky, f?.eye]) {
    const e = id && world.getEntity(id);
    if (e) safe(() => e.remove());
  }
}

/** Xoniezer's chat lines (kept here so rift.js doesn't import xoniezer.js). */
function xLine(player, text, voiceKey) {
  say(player, `§5<Xoniezer>§r ${text}`);
  if (voiceKey) voice(player, voiceKey);
}

// ================================================================ sessions
export function enterRift(player, how = "portal", realm = "exe") {
  if (!isValid(player) || sessions.has(player.id)) return;
  const dim = realmDim(realm);
  if (!dim) {
    safe(() => player.sendMessage("§7(Their worlds need Minecraft 1.26.30 or newer.)"));
    return;
  }
  const d = pdata(player);
  if (!d.inRift || !d.ret) {
    const loc = player.location;
    d.ret = { x: loc.x, y: loc.y, z: loc.z, dim: player.dimension.id, ry: safe(() => player.getRotation().y, 0) };
  }
  d.inRift = true;
  d.realm = realm;
  savePlayer(player);
  endScenesFor(player, false);
  lock(player, 20 * 600);
  sessions.set(player.id, { phase: "loading", start: now(), realm });
  fade(player, 0, 0, 0, 0.6, 5.0, 1.5);
  sound(player, realm === "x" ? "sonicexe.fx.x_gateway" : "sonicexe.fx.rift_open", 1, 1);
  if (how !== "rejoin") voice(player, realm === "x" ? "x_kingdom" : "join_me");
  setMovement(player, false);
  effect(player, "resistance", 600, 4);
  effect(player, "slow_falling", 600);
  const sp = REALMS[realm].spawn;
  after(16, () => {
    if (!isValid(player)) return;
    safe(() => player.teleport({ x: sp.x, y: 130, z: sp.z }, { dimension: dim }));
  });
}

function trySpawnPlayer(player, s) {
  const r = REALMS[s.realm];
  const dim = realmDim(s.realm);
  if (!dim || player.dimension.id !== r.dim) return false;
  requestAround(s.realm, dim, { x: r.spawn.x, z: r.spawn.z }, 3);
  ensureStructure(s.realm);
  const ready = isGenerated(s.realm, dim, Math.floor(r.spawn.x / 16), Math.floor(r.spawn.z / 16));
  if (!ready) return false;
  const h = heightAt(s.realm, Math.floor(r.spawn.x), Math.floor(r.spawn.z));
  safe(() => player.teleport({ x: r.spawn.x, y: h + 1.2, z: r.spawn.z }, { dimension: dim, facingLocation: { x: 0, y: h + 4, z: 0 } }));
  beginSession(player, s);
  return true;
}

function beginSession(player, s) {
  const r = REALMS[s.realm];
  setMovement(player, true);
  clearEffect(player, "slow_falling");
  effect(player, "night_vision", 20 * 60 * 10);
  safe(() => player.runCommand(`fog @s push ${r.fog} sonicexe_realm`));
  addFollowers(player, s.realm);
  const b = config().brutality;
  Object.assign(s, {
    phase: "active", begin: now(), end: now() + 20 * (160 + b * 20), nextFx: now() + 100, watched: false, hunted: false,
    music: false, exitId: undefined,
  });
  title(player, r.welcome[0], r.welcome[1], 60);
  after(10, () => voice(player, s.realm === "x" ? "x_kingdom" : "welcome"));
  after(80, () => actionBar(player, s.realm === "x"
    ? "§7The way out is a TV on his throne. In his castle. Touch it."
    : "§7Find the TV full of static. Touch it to get out."));
}

function placeExit(player, s) {
  const dim = player.dimension;
  let spot;
  if (s.realm === "x") {
    spot = structureReady("x") ? { x: 0.5, y: 68, z: -20.5 } : undefined; // on the throne dais
  } else {
    const a = rand(0, Math.PI * 2), d = rand(22, 40);
    const x = player.location.x + Math.cos(a) * d, z = player.location.z + Math.sin(a) * d;
    if (isGenerated("exe", dim, Math.floor(x / 16), Math.floor(z / 16))) {
      spot = { x: Math.floor(x) + 0.5, y: heightAt("exe", Math.floor(x), Math.floor(z)) + 1, z: Math.floor(z) + 0.5 };
    }
  }
  if (!spot) return;
  const tv = safe(() => dim.spawnEntity(TV_ID, spot));
  if (!tv) return;
  safe(() => tv.addTag("sonicexe:exit"));
  safe(() => tv.setProperty("sonicexe:screen", "static"));
  s.exitId = tv.id;
}

/** Runs every 20 ticks. */
let orphanCheck = 0;
function cleanOrphans() {
  const owned = new Set([...followers.values()].flatMap((f) => [f.sky, f.eye]).filter(Boolean));
  for (const r of Object.values(REALMS)) {
    const dim = realmDim(r.id);
    if (!dim) continue;
    for (const type of [r.sky, r.eye].filter(Boolean)) {
      for (const e of safe(() => dim.getEntities({ type }), []) ?? []) if (!owned.has(e.id)) safe(() => e.remove());
    }
  }
}

export function sessionTick(hooks = {}) {
  if (++orphanCheck % 15 === 0) cleanOrphans();
  // stream terrain around everyone inside a realm (sessions or not)
  for (const p of allPlayers()) {
    const realm = realmOf(p);
    if (realm) {
      requestAround(realm, p.dimension, p.location);
      ensureStructure(realm);
      if (!followers.has(p.id) && sessions.get(p.id)?.phase === "active") addFollowers(p, realm);
    }
    const d = pdata(p);
    if (d.inRift && !sessions.has(p.id)) {
      if (realm) sessions.set(p.id, { phase: "loading", start: now(), realm });
      else {
        d.inRift = false;
        d.ret = null;
        savePlayer(p);
      }
    }
  }
  for (const [pid, s] of [...sessions]) {
    const player = world.getEntity(pid);
    if (!isValid(player)) {
      sessions.delete(pid);
      removeFollowers(pid);
      continue;
    }
    if (s.phase === "loading") {
      if (!trySpawnPlayer(player, s) && now() - s.start > 20 * 60) leaveRift(player, "lost");
      continue;
    }
    if (s.phase !== "active") continue;
    const t = now();
    if (t > s.end) {
      leaveRift(player, "released");
      continue;
    }
    if (!realmOf(player)) {
      leaveRift(player, "lost");
      continue;
    }
    if (s.exitId && !isValid(world.getEntity(s.exitId))) s.exitId = undefined;
    if (!s.exitId) placeExit(player, s);
    if (player.location.y < FLOOR_Y - 20) {
      const r = REALMS[s.realm];
      safe(() => player.teleport({ x: r.spawn.x, y: heightAt(s.realm, 0, Math.floor(r.spawn.z)) + 2, z: r.spawn.z }));
    }
    effect(player, "night_vision", 20 * 60 * 10);
    const hunting = sceneFor(player)?.sc?.kind === "hunt" || hooks.isHunted?.(player);
    if (!hunting && !s.music && config().music) {
      safe(() => player.playMusic(REALMS[s.realm].music, { loop: true, fade: 2, volume: 0.9 }));
      s.music = true;
    }
    if (hunting) s.music = false;
    particle(player.dimension, REALMS[s.realm].particle, player.location);
    if (s.realm === "x") {
      hooks.xRealmTick?.(player, s, t);
    } else {
      if (!s.watched && t - s.begin > 200) {
        s.watched = true;
        startWatch(player, 0.0);
      }
      if (!s.hunted && t - s.begin > 20 * (55 - config().brutality * 5)) {
        s.hunted = true;
        endScenesFor(player, false);
        startHunt(player, Math.max(20, Math.floor((s.end - t) / 20) - 5), true);
      }
    }
    if (t >= s.nextFx) {
      s.nextFx = t + randInt(140, 260);
      riftEvent(player, s.realm);
    }
  }
}

function riftEvent(player, realm) {
  const ev = pick(["whisper", "tentacles", "illusions", "giggle", "voice", "flowers", "blood", "dread", "dread"]);
  if (ev === "dread") realmScare(player, realm);
  else if (ev === "tentacles") spawnTentacles(player, randInt(3, 6), 3.5);
  else if (ev === "illusions" && realm === "exe") spawnIllusions(player, randInt(3, 6), 11);
  else if (ev === "giggle") sound(player, realm === "x" ? "sonicexe.xlaugh" : "sonicexe.giggle", 1, 0.8, spotAround(player, 6, 180, 60) ?? player.location);
  else if (ev === "voice") voice(player, realm === "x" ? pick(["x_strings", "x_every", "x_see", "x_nomercy", "x_puppet", "x_kneel"])
    : pick(["forever", "join_me", "no_escape", "everywhere", "soul", "too_late"]));
  else if (ev === "flowers") {
    const type = realm === "x" ? "sonicexe:x_eye_flower" : "sonicexe:eye_flower";
    for (const f of safe(() => player.dimension.getEntities({ type, location: player.location, maxDistance: 16 }), []) ?? []) {
      sound(player, "sonicexe.fx.glitch", rand(0.5, 0.8), 0.5, f.location);
    }
    actionBar(player, "§8the flowers are watching you");
  } else if (ev === "blood") {
    for (let i = 0; i < 6; i++) {
      const p = player.location;
      particle(player.dimension, "sonicexe:blood_drip", { x: p.x + rand(-4, 4), y: p.y + 4, z: p.z + rand(-4, 4) });
    }
  } else exeWhispers(player, pick(["Stay.", "You're mine now.", "Nobody leaves.", "Do you like it here?"]));
}

export function leaveRift(player, reason) {
  const s = sessions.get(player.id);
  sessions.delete(player.id);
  if (s?.exitId) {
    const tv = world.getEntity(s.exitId);
    if (tv) safe(() => tv.remove());
  }
  removeFollowers(player.id);
  endScenesFor(player, false);
  const d = pdata(player);
  const ret = d.ret;
  fade(player, 0, 0, 0, 0.3, 1.5, 1.0);
  after(8, () => {
    if (!isValid(player)) return;
    const dim = safe(() => world.getDimension(ret?.dim ?? "overworld"), world.getDimension("overworld"));
    let loc = ret ? { x: ret.x, y: ret.y, z: ret.z } : safe(() => world.getDefaultSpawnLocation(), { x: 0, y: 100, z: 0 });
    if (!ret && loc.y > 320) loc = { ...loc, y: 100 }; // the default spawn has no fixed height
    safe(() => player.teleport(loc, { dimension: dim, rotation: { x: 0, y: ret?.ry ?? 0 } }));
    cleanupPlayer(player);
    if (!ret) effect(player, "slow_falling", 200);
    const who = s?.realm === "x" ? "x" : "exe";
    if (reason === "escaped") after(30, () => who === "x" ? xLine(player, "Run. A god has patience.", "x_run") : exeSays(player, "Run home. Enjoy it. It won't last.", "for_now"));
    else if (reason === "released") after(30, () => who === "x" ? xLine(player, "Again. I'm not finished with you.", "x_again") : exeSays(player, "Enjoy it. It won't last. I'll visit.", "for_now"));
  });
}

/** Undo everything a realm visit did to a player (also used after death / rejoin). */
export function cleanupPlayer(player) {
  const d = pdata(player);
  d.inRift = false;
  d.ret = null;
  savePlayer(player);
  sessions.delete(player.id);
  removeFollowers(player.id);
  safe(() => player.runCommand("fog @s remove sonicexe_realm"));
  safe(() => player.stopMusic());
  for (const e of ["darkness", "slowness", "levitation", "slow_falling", "nausea", "blindness", "night_vision"]) clearEffect(player, e);
  resetPlayerControls(player);
  unlock(player);
}

export function onRespawnAfterDeath(player) {
  const d = pdata(player);
  if (!d.inRift) return;
  const s = sessions.get(player.id);
  if (s?.exitId) {
    const tv = world.getEntity(s.exitId);
    if (tv) safe(() => tv.remove());
  }
  cleanupPlayer(player);
  after(20, () => title(player, "§4You're too slow.", "§7Want to try again?", 60));
}

export function onRejoin(player) {
  const d = pdata(player);
  if (!d.inRift) return;
  if (!realmOf(player)) return cleanupPlayer(player);
  sessions.set(player.id, { phase: "leaving", start: now() });
  after(40, () => {
    if (isValid(player)) leaveRift(player, "rejoin");
  });
}

export function closeAllPortals() {
  for (const [id, pt] of [...portals]) closePortal(id, pt, world.getEntity(id), false);
  portals.clear();
}

export function anySession() {
  return sessions.size > 0;
}

export function sessionOf(player) {
  return sessions.get(player.id);
}
