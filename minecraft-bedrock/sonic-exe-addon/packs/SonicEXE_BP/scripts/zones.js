// Their zones: rotten pieces of the Overworld, one kind for each of them.
//   Sonic.exe's zones   dead hill country: rotting soil, blood-soaked grass, black and flesh-red trees with no leaves,
//                       wither roses, blood, watching eye flowers, dead palms, totems. At the heart: a ruined checkered
//                       shrine ("HILL, ACT 1"). Around it: checkered pillars with heads on pikes, graves, a spike pit, a camp.
//   Xoniezer's zones    a gray garden: pale moss, pale dead trees full of cobwebs, eyeblossoms, his tall trees with
//                       bodies hanging from them. At the heart: a puppet theatre. Around it: gallows, cages, a well,
//                       and the room where the disc was played.
// A zone is about half a biome across. It rots whatever was there (forest, desert, snow, mountains) instead of
// replacing it, and its edge frays into the land around it. Zones sit on a hidden grid that stays the same for
// each world. Nothing a player built is touched: only grass, soil, sand, natural rock, plants, leaves and tree trunks.
// In a zone its owner is never far away: glimpses come often, the director favours him, and his chests are
// worth stealing from. He always knows when you do.
import { world, system, BlockVolume, SignSide } from "@minecraft/server";
import {
  randInt, pick, chance, now, safe, after, isValid, sound, voice, title, exeSays, particle, perm, setBlock, cmd, allPlayers,
} from "./util.js";
import { config, worldState, saveWorld, isNight } from "./store.js";
import { placeLootChest } from "./loot.js";
import { isBusy, startHunt } from "./exe.js";
import { xHunt, xSays } from "./xoniezer.js";
import { WHO, activeWho, addDread, summonBehind, peek, eyes, footsteps, mimic } from "./dread.js";

const CELL = 640; // one possible zone per 640x640 cell
const MARGIN = 120; // keeps every zone inside its own cell
const DENSITY = 0.55;
const SPAWN_CLEAR = 260; // no zone this close to world spawn
const NAMES = {
  exe: ["DEAD HILL ZONE", "BLOOD HILL", "HIDE AND SEEK", "ROT HILL ZONE", "YOU CAN'T RUN", "ENDLESS ACT"],
  x: ["THE PUPPET GARDEN", "THE GRAY KINGDOM", "FIELD OF STRINGS", "A GOD'S GARDEN"],
};

// ================================================================ noise
function hash2(x, z, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x, z, s) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, s), b = hash2(xi + 1, zi, s), c = hash2(xi, zi + 1, s), d = hash2(xi + 1, zi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ================================================================ where the zones are
function salt() {
  const ws = worldState();
  if (!ws.zoneSalt) {
    ws.zoneSalt = 1 + Math.floor(Math.random() * 2147483000);
    saveWorld();
  }
  return ws.zoneSalt;
}

let spawnXZ;
function spawnPoint() {
  if (!spawnXZ) spawnXZ = safe(() => world.getDefaultSpawnLocation(), { x: 0, y: 0, z: 0 }) ?? { x: 0, y: 0, z: 0 };
  return spawnXZ;
}

function makeZone(id, x, z, r, type, seed) {
  return { id, x, z, r, type, seed: seed | 0, name: NAMES[type][Math.floor(hash2(x, z, seed) * NAMES[type].length)] };
}

const cells = new Map();
function zoneInCell(gx, gz) {
  const key = `${gx},${gz}`;
  if (cells.has(key)) return cells.get(key);
  const s = salt();
  let zo;
  if (hash2(gx, gz, s) < DENSITY) {
    const x = gx * CELL + MARGIN + Math.floor(hash2(gx, gz, s + 1) * (CELL - 2 * MARGIN));
    const z = gz * CELL + MARGIN + Math.floor(hash2(gx, gz, s + 2) * (CELL - 2 * MARGIN));
    const sp = spawnPoint();
    // a zone that already exists in this world stays, even if the world spawn moved next to it
    if (Math.hypot(x - sp.x, z - sp.z) > SPAWN_CLEAR || storedRecord(key)) {
      zo = makeZone(key, x, z, 72 + Math.floor(hash2(gx, gz, s + 4) * 26), hash2(gx, gz, s + 3) < 0.5 ? "exe" : "x", s + gx * 7919 + gz * 104729);
    }
  }
  cells.set(key, zo);
  return zo;
}

function manualZones() {
  return (worldState().manualZones ?? []).map((m) => makeZone(m.id, m.x, m.z, m.r, m.type, m.seed));
}

/** Radius of the zone at this column: the edge wobbles so it frays into the land around it. */
function edgeRadius(zo, x, z) {
  return zo.r * (0.82 + vnoise(x / 18, z / 18, zo.seed) * 0.3);
}

/** 1 deep inside the zone, 0 outside, in between on the frayed edge. */
function membership(zo, x, z) {
  const d = Math.hypot(x - zo.x, z - zo.z);
  if (d > zo.r * 1.13) return 0;
  const re = edgeRadius(zo, x, z);
  if (d <= re - 12) return 1;
  if (d >= re) return 0;
  return (re - d) / 12;
}

function candidates(x, z) {
  const zo = zoneInCell(Math.floor(x / CELL), Math.floor(z / CELL));
  const out = zo ? [zo] : [];
  for (const m of manualZones()) if (Math.hypot(x - m.x, z - m.z) < m.r * 1.13) out.push(m);
  return out;
}

/** The (awakened) zone at a location in the Overworld, or undefined. */
export function zoneAtLoc(dimId, x, z) {
  if (dimId !== "minecraft:overworld") return undefined;
  for (const zo of candidates(x, z)) if (rec(zo).v === 1 && membership(zo, x, z) >= 0.5) return zo;
  return undefined;
}

/** The zone a player is standing in, or undefined. */
export function zoneAt(player) {
  const l = safe(() => player.location);
  return l ? zoneAtLoc(safe(() => player.dimension.id, ""), l.x, l.z) : undefined;
}

function compass(from, to) {
  const a = (Math.atan2(to.x - from.x, -(to.z - from.z)) * 180) / Math.PI;
  return ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][Math.round(((a + 360) % 360) / 45) % 8];
}

/** For the config wheel: the closest zone, how far, and which way. */
export function nearestZone(player) {
  if (player.dimension.id !== "minecraft:overworld") return undefined;
  const p = player.location;
  const gx = Math.floor(p.x / CELL), gz = Math.floor(p.z / CELL);
  let best;
  const consider = (zo) => {
    if (!zo || rec(zo).v === -1) return;
    const d = Math.hypot(zo.x - p.x, zo.z - p.z);
    if (!best || d < best.d) best = { zo, d, dir: compass(p, zo) };
  };
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) consider(zoneInCell(gx + dx, gz + dz));
  for (const m of manualZones()) consider(m);
  return best;
}

// ================================================================ what each zone has done so far (saved per zone)
const records = new Map(); // zone id -> { v: 0 unknown / 1 alive / -1 drowned, c: Set of chunk keys, b: { site: 2 }, chests: [] }
const dirty = new Set();

function storedRecord(id) {
  return typeof safe(() => world.getDynamicProperty(`sonicexe:zone:${id}`)) === "string";
}

function rec(zo) {
  let r = records.get(zo.id);
  if (!r) {
    const raw = safe(() => world.getDynamicProperty(`sonicexe:zone:${zo.id}`));
    const o = typeof raw === "string" ? safe(() => JSON.parse(raw)) : undefined;
    r = { v: o?.v ?? 0, c: new Set(typeof o?.c === "string" ? o.c.split(";").filter(Boolean) : []), b: o?.b ?? {}, chests: o?.ch ?? [], seen: !!o?.s };
    records.set(zo.id, r);
  }
  return r;
}

function save(zo) {
  dirty.add(zo.id);
}

function flush() {
  for (const id of dirty) {
    const r = records.get(id);
    if (!r) continue;
    safe(() => world.setDynamicProperty(`sonicexe:zone:${id}`, JSON.stringify({ v: r.v, c: [...r.c].join(";"), b: r.b, ch: r.chests, s: r.seen })));
  }
  dirty.clear();
}

/** The first time a player gets near, check that the zone is on land (a zone in the ocean never wakes up). */
function validate(zo, dim) {
  const r = rec(zo);
  if (r.v !== 0) return r.v === 1;
  const c = { x: zo.x, y: 64, z: zo.z };
  if (!safe(() => dim.isChunkLoaded(c), false)) return false;
  const biome = safe(() => dim.getBiome(c)?.id, "") ?? "";
  let wet = /ocean|river/.test(biome);
  if (!biome) wet = !!safe(() => dim.getTopmostBlock({ x: zo.x, z: zo.z })?.isLiquid, false);
  r.v = wet ? -1 : 1;
  save(zo);
  return r.v === 1;
}

// ================================================================ palettes
const LEAF = /leaves/;
const LOG = /_log$|_stem$|^minecraft:log2?$|_wood$|hyphae/;
const PLANT = /short_grass|tall_grass|^minecraft:tallgrass$|fern|dry_grass|bush|sapling|azalea|flower|poppy|dandelion|orchid|allium|bluet|tulip|daisy|cornflower|lily_of_the_valley|lilac|peony|wither_rose|pink_petals|wildflowers|eyeblossom|leaf_litter|vine|pale_moss_carpet|pale_hanging_moss|sonicexe:dead_grass|sonicexe:blood/;
const FLOWER = /flower|poppy|dandelion|orchid|allium|bluet|tulip|daisy|cornflower|lily_of_the_valley|lilac|peony|rose|pink_petals|wildflowers|eyeblossom/;
const SNOW = /snow_layer|top_snow/;

function hostOf(id) {
  if (/grass_block|^minecraft:grass$|dirt|podzol|mycelium|moss_block|^minecraft:mud$|farmland|grass_path/.test(id)) return "soil";
  if (/^minecraft:(red_)?sand$/.test(id)) return "sand";
  if (/^minecraft:(stone|andesite|diorite|granite|deepslate|tuff|calcite|gravel|cobblestone|mossy_cobblestone|sandstone|red_sandstone)$/.test(id)) return "rock";
  return undefined;
}

/** [threshold, permutation] lists are picked by smooth noise (soil patches); [weight, permutation] lists by a hash. */
function byNoise(list, n) {
  for (const [t, p] of list) if (n < t) return p;
  return list[list.length - 1][1];
}

function byWeight(list, h) {
  let total = 0;
  for (const [w] of list) total += w;
  let r = h * total;
  for (const [w, p] of list) if ((r -= w) <= 0) return p;
  return list[list.length - 1][1];
}

const PALS = {};
function pal(type) {
  if (PALS[type]) return PALS[type];
  const air = perm("minecraft:air");
  const c = {
    air,
    blood: perm("sonicexe:blood_puddle"),
    splat: perm("sonicexe:blood_splatter"),
    deadGrass: perm("sonicexe:dead_grass", "minecraft:short_dry_grass", "minecraft:deadbush"),
    dryGrass: perm("minecraft:short_dry_grass", "sonicexe:dead_grass", "minecraft:deadbush"),
    deadBush: perm("minecraft:deadbush", "minecraft:dead_bush"),
    witherRose: perm("minecraft:wither_rose"),
    web: perm("minecraft:web", "minecraft:cobweb"),
    skull: perm("minecraft:skeleton_skull", "minecraft:skull"),
    bone: perm("minecraft:bone_block"),
    coarse: perm("minecraft:coarse_dirt", ["minecraft:dirt", { dirt_type: "coarse" }], "minecraft:dirt"),
    podzol: perm("minecraft:podzol", "minecraft:dirt"),
    soulSoil: perm("minecraft:soul_soil", "minecraft:soul_sand"),
    gravel: perm("minecraft:gravel"),
    tuff: perm("minecraft:tuff", "minecraft:andesite"),
  };
  const redSand = perm("minecraft:red_sand", ["minecraft:sand", { sand_type: "red" }], "minecraft:sand");
  PALS[type] = type === "exe" ? {
    ...c,
    soil: [[0.2, c.podzol], [0.38, c.coarse], [0.5, redSand], [0.61, perm("minecraft:crimson_nylium", "minecraft:netherrack")],
      [0.73, c.soulSoil], [0.86, perm("minecraft:dirt_with_roots", "minecraft:rooted_dirt", "minecraft:dirt")], [1.01, perm("minecraft:netherrack")]],
    sand: [[0.65, redSand], [0.85, perm("minecraft:sand")], [1.01, c.coarse]],
    rock: [[0.55, null], [0.75, perm("minecraft:netherrack")], [0.9, perm("minecraft:blackstone", "minecraft:cobblestone")],
      [1.01, perm("minecraft:red_sandstone", "minecraft:sandstone")]],
    leaves: [[78, air], [12, perm("minecraft:mangrove_roots", "minecraft:air")], [6, perm("minecraft:nether_wart_block", "minecraft:red_wool")], [4, c.web]],
    logs: [[60, "minecraft:dark_oak_log"], [20, "minecraft:mangrove_log"], [20, "minecraft:stripped_crimson_stem"]],
    grass: [[45, c.deadGrass], [40, air], [15, c.deadBush]],
    flowers: [[35, c.witherRose], [50, air], [15, c.blood]],
    deco: [[0.085, c.deadGrass], [0.11, c.deadBush], [0.135, c.blood], [0.145, c.splat], [0.151, c.witherRose], [0.1525, c.skull]],
    snowSplat: 0.12,
  } : {
    ...c,
    soil: [[0.38, perm("minecraft:pale_moss_block", "minecraft:podzol")], [0.5, c.gravel], [0.62, perm("minecraft:mycelium", "minecraft:podzol")],
      [0.74, c.coarse], [0.84, perm("minecraft:dead_tube_coral_block", "minecraft:tuff")], [0.92, c.soulSoil], [1.01, c.tuff]],
    sand: [[0.55, c.gravel], [0.8, perm("minecraft:sand")], [1.01, c.tuff]],
    rock: [[0.5, null], [0.7, c.tuff], [0.85, perm("minecraft:cobbled_deepslate", "minecraft:cobblestone")],
      [1.01, perm("minecraft:smooth_basalt", "minecraft:basalt")]],
    leaves: [[58, perm(["minecraft:pale_oak_leaves", { persistent_bit: true }], "minecraft:pale_oak_leaves", "minecraft:air")], [30, air], [12, c.web]],
    logs: [[80, "minecraft:pale_oak_log|minecraft:birch_log"], [20, "minecraft:stripped_pale_oak_log|minecraft:stripped_birch_log"]],
    grass: [[50, air], [30, perm("minecraft:pale_moss_carpet", "minecraft:air")], [20, c.dryGrass]],
    flowers: [[40, perm("minecraft:closed_eyeblossom", "minecraft:wither_rose")], [20, perm("minecraft:open_eyeblossom", "minecraft:wither_rose")], [40, air]],
    deco: [[0.13, perm("minecraft:pale_moss_carpet", "minecraft:air")], [0.15, perm("minecraft:closed_eyeblossom", "minecraft:wither_rose")],
      [0.17, c.dryGrass], [0.182, c.blood], [0.188, c.web], [0.19, c.skull], [0.1925, c.bone]],
    snowSplat: 0,
  };
  return PALS[type];
}

/** A log in the zone's wood, turned the same way as the one it replaces. */
function logPerm(spec, block) {
  const axis = safe(() => block.permutation.getState("pillar_axis"), "y") ?? "y";
  const ids = spec.split("|");
  return perm(...ids.map((id) => [id, { pillar_axis: axis }]), ...ids);
}

// ================================================================ rotting a column
/** Walk down from the top of a column through canopy, plants and snow to the ground. */
function walk(dim, x, z, visit) {
  const top = safe(() => dim.getTopmostBlock({ x, z }));
  if (!top) return undefined;
  let y = top.location.y;
  const minY = y - 48;
  let leaves = false;
  for (; y >= minY; y--) {
    const b = safe(() => dim.getBlock({ x, y, z }));
    if (!b) return undefined;
    if (b.isAir) continue;
    if (b.isLiquid) return undefined;
    const id = b.typeId;
    if (LEAF.test(id)) {
      leaves = true;
      visit?.("leaf", b, y);
      continue;
    }
    if (LOG.test(id)) {
      if (!leaves) return { y, b, built: true }; // a log no tree grew: somebody's build
      visit?.("log", b, y);
      continue;
    }
    if (PLANT.test(id)) {
      visit?.("plant", b, y);
      continue;
    }
    if (SNOW.test(id)) {
      visit?.("snow", b, y);
      continue;
    }
    return { y, b };
  }
  return undefined;
}

/** The ground height of a column (top of the solid ground, under trees and plants). */
function groundAt(dim, x, z) {
  const g = walk(dim, x, z);
  return g && !g.built ? g.y : undefined;
}

function rotColumn(dim, zo, P, x, z) {
  const s = zo.seed;
  const g = walk(dim, x, z, (kind, b, y) => {
    const at = { x, y, z };
    const h = hash2(x * 3 + y, z * 5 - y, s + 31);
    if (kind === "leaf") setBlock(dim, at, byWeight(P.leaves, h));
    else if (kind === "log") setBlock(dim, at, logPerm(byWeight(P.logs, hash2(x, z, s + 37)), b));
    else if (kind === "plant") {
      const id = b.typeId;
      if (/sonicexe:|pale_moss|eyeblossom|wither_rose|dry_grass|deadbush|dead_bush/.test(id)) return; // already his
      if (safe(() => b.permutation.getState("upper_block_bit"), false) === true || /vine/.test(id)) setBlock(dim, at, P.air);
      else setBlock(dim, at, byWeight(FLOWER.test(id) ? P.flowers : P.grass, h));
    } else if (kind === "snow" && P.snowSplat && h < P.snowSplat) setBlock(dim, at, P.splat);
  });
  if (!g || g.built) return;
  const host = hostOf(g.b.typeId);
  if (!host) return;
  const n = vnoise(x / 13, z / 13, s + 5) * 0.82 + hash2(x, z, s + 6) * 0.18;
  const rep = byNoise(P[host], n);
  if (rep) setBlock(dim, { x, y: g.y, z }, rep);
  if (host === "rock" && !rep) return;
  const above = safe(() => dim.getBlock({ x, y: g.y + 1, z }));
  if (!above?.isAir) return;
  const h = hash2(x, z, s + 11);
  const deco = P.deco.find(([t]) => h < t)?.[1];
  if (deco) setBlock(dim, { x, y: g.y + 1, z }, deco);
}

function* rotChunk(dim, zo, cx, cz) {
  const P = pal(zo.type);
  const x0 = cx * 16, z0 = cz * 16;
  for (let i = 0; i < 256; i++) {
    const x = x0 + (i & 15), z = z0 + (i >> 4);
    const m = membership(zo, x + 0.5, z + 0.5);
    // the edge frays: fewer and fewer columns rot toward the outside
    if (m > 0 && (m >= 1 || hash2(x, z, zo.seed + 7) < m)) safe(() => rotColumn(dim, zo, P, x, z));
    if ((i & 15) === 15) yield;
  }
  if (membership(zo, x0 + 8, z0 + 8) >= 0.9) safe(() => chunkProps(dim, zo, cx, cz));
}

// ================================================================ things standing around
function spawnProp(dim, type, loc, yaw = 0) {
  const e = safe(() => dim.spawnEntity(type, loc));
  if (e) safe(() => e.teleport(loc, { rotation: { x: 0, y: yaw } }));
  return e;
}

function nearSite(zo, x, z, r = 13) {
  return sites(zo).some((s) => Math.hypot(x - s.x, z - s.z) < r);
}

function chunkProps(dim, zo, cx, cz) {
  const roll = (k) => hash2(cx * 31 + k, cz * 17 - k, zo.seed + 77);
  const at = (k) => {
    const x = cx * 16 + 2 + Math.floor(roll(k + 100) * 12), z = cz * 16 + 2 + Math.floor(roll(k + 200) * 12);
    if (nearSite(zo, x, z)) return undefined;
    const g = groundAt(dim, x, z);
    return g === undefined ? undefined : { x: x + 0.5, y: g + 1, z: z + 0.5 };
  };
  const spawn = (type, k) => {
    const l = at(k);
    return l && spawnProp(dim, type, l, roll(k + 300) * 360);
  };
  const cache = (k) => {
    const l = at(k);
    if (!l) return;
    if (zoneChest(dim, zo, { x: Math.floor(l.x), y: l.y, z: Math.floor(l.z) }, "zone")) spawnProp(dim, "sonicexe:corpse", { x: l.x + 1, y: l.y, z: l.z }, roll(k) * 360);
  };
  if (zo.type === "exe") {
    if (roll(1) < 0.4) spawn("sonicexe:eye_flower", 1);
    if (roll(2) < 0.15) spawn("sonicexe:eye_flower", 2);
    if (roll(3) < 0.12) spawn("sonicexe:dead_palm", 3);
    if (roll(4) < 0.1) spawn("sonicexe:corpse", 4);
    if (roll(5) < 0.03) spawn("sonicexe:totem", 5);
  } else {
    if (roll(1) < 0.35) spawn("sonicexe:x_eye_flower", 1);
    if (roll(2) < 0.12) spawn("sonicexe:x_eye_flower", 2);
    if (roll(3) < 0.16) {
      const t = spawn("sonicexe:x_tree", 3);
      if (t && roll(7) < 0.4) {
        const l = t.location;
        spawnProp(dim, "sonicexe:hanging_body", { x: l.x + 2.5, y: l.y + 9, z: l.z }, roll(8) * 360);
      }
    }
    if (roll(4) < 0.1) spawn("sonicexe:corpse", 4);
    if (roll(5) < 0.04) spawn("sonicexe:flesh_tentacle", 5);
  }
  if (roll(6) < 0.035) cache(6);
}

// ================================================================ structures
/** The heart of the zone, and three smaller places around it. */
function sites(zo) {
  if (zo.sites) return zo.sites;
  const kinds = zo.type === "exe" ? ["pillars", "graves", "spikes", "camp"] : ["gallows", "cages", "room", "well"];
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(hash2(i, 5, zo.seed) * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  const out = [{ key: "heart", x: zo.x, z: zo.z, kind: zo.type === "exe" ? "shrine" : "theatre", foot: 9 }];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + hash2(i, 1, zo.seed) * 1.4;
    const d = zo.r * (0.38 + hash2(i, 2, zo.seed) * 0.25);
    out.push({ key: `s${i}`, x: Math.round(zo.x + Math.cos(a) * d), z: Math.round(zo.z + Math.sin(a) * d), kind: kinds[i], foot: 6 });
  }
  zo.sites = out;
  return out;
}

function fill(dim, x1, y1, z1, x2, y2, z2, p) {
  if (!p || y2 < y1) return;
  safe(() => dim.fillBlocks(new BlockVolume({ x: x1, y: y1, z: z1 }, { x: x2, y: y2, z: z2 }), p));
}

const BLK = {};
function blk() {
  if (BLK.ready) return BLK;
  Object.assign(BLK, {
    ready: true,
    air: perm("minecraft:air"),
    brown: perm("minecraft:brown_terracotta", ["minecraft:stained_hardened_clay", { color: "brown" }], "minecraft:hardened_clay"),
    orange: perm("minecraft:orange_terracotta", ["minecraft:stained_hardened_clay", { color: "orange" }], "minecraft:hardened_clay"),
    redBrick: perm("minecraft:red_nether_brick", "minecraft:nether_brick"),
    blackstone: perm("minecraft:polished_blackstone", "minecraft:blackstone", "minecraft:cobblestone"),
    blackBricks: perm("minecraft:polished_blackstone_bricks", "minecraft:nether_brick"),
    fence: perm("minecraft:nether_brick_fence", "minecraft:dark_oak_fence", "minecraft:oak_fence"),
    skull: perm(["minecraft:skeleton_skull", { facing_direction: 1 }], "minecraft:skeleton_skull", "minecraft:skull"),
    coarse: perm("minecraft:coarse_dirt", "minecraft:dirt"),
    wall: perm("minecraft:cobblestone_wall", "minecraft:cobblestone"),
    spike: perm(["minecraft:pointed_dripstone", { hanging: false, dripstone_thickness: "tip" }], "minecraft:pointed_dripstone"),
    campfire: perm(["minecraft:campfire", { extinguished: true }], "minecraft:campfire"),
    stripped: perm(["minecraft:stripped_dark_oak_log", { pillar_axis: "x" }], "minecraft:stripped_dark_oak_log", "minecraft:dark_oak_log"),
    wool: perm("minecraft:white_wool", ["minecraft:wool", { color: "white" }]),
    redWool: perm("minecraft:red_wool", ["minecraft:wool", { color: "red" }]),
    deep: perm("minecraft:deepslate_bricks", "minecraft:stone_bricks"),
    cracked: perm("minecraft:cracked_deepslate_bricks", "minecraft:cracked_stone_bricks", "minecraft:stone_bricks"),
    polished: perm("minecraft:polished_deepslate", "minecraft:polished_andesite", "minecraft:stone"),
    planks: perm("minecraft:dark_oak_planks", ["minecraft:planks", { wood_type: "dark_oak" }]),
    beam: perm(["minecraft:dark_oak_log", { pillar_axis: "x" }], "minecraft:dark_oak_log"),
    beamZ: perm(["minecraft:dark_oak_log", { pillar_axis: "z" }], "minecraft:dark_oak_log"),
    post: perm("minecraft:dark_oak_fence", "minecraft:oak_fence"),
    seat: perm(["minecraft:dark_oak_stairs", { weirdo_direction: 2, upside_down_bit: false }], "minecraft:dark_oak_stairs"),
    slab: perm(["minecraft:dark_oak_slab", { "minecraft:vertical_half": "bottom" }], "minecraft:dark_oak_slab"),
    bars: perm("minecraft:iron_bars"),
    chain: perm("minecraft:iron_chain", "minecraft:chain"),
    lantern: perm(["minecraft:soul_lantern", { hanging: false }], "minecraft:soul_lantern", "minecraft:lantern"),
    hangLantern: perm(["minecraft:soul_lantern", { hanging: true }], "minecraft:soul_lantern"),
    bone: perm("minecraft:bone_block"),
    web: perm("minecraft:web", "minecraft:cobweb"),
    water: perm("minecraft:water"),
    wither: perm("minecraft:wither_rose"),
    blood: perm("sonicexe:blood_puddle"),
    splat: perm("sonicexe:blood_splatter"),
  });
  return BLK;
}

/** Green Hill's checkered soil, gone dark. */
function checker(x, y, z) {
  const B = blk();
  return ((Math.floor(x / 2) + Math.floor(y / 2) + Math.floor(z / 2)) & 1) ? B.brown : B.orange;
}

/** Only on empty space with something solid under it. */
function decal(dim, loc, p) {
  const b = safe(() => dim.getBlock(loc));
  const under = safe(() => dim.getBlock({ x: loc.x, y: loc.y - 1, z: loc.z }));
  if (b?.isAir && under && !under.isAir && !under.isLiquid) setBlock(dim, loc, p);
}

function scatter(dim, x0, z0, r, y, n, seed) {
  const B = blk();
  for (let i = 0; i < n; i++) {
    const x = x0 + Math.round((hash2(i, 1, seed) - 0.5) * 2 * r), z = z0 + Math.round((hash2(i, 2, seed) - 0.5) * 2 * r);
    decal(dim, { x, y, z }, hash2(i, 3, seed) < 0.6 ? B.blood : B.splat);
  }
}

/** A sign that reads the same from both sides and can't be edited. dir: 0 south, 4 west, 8 north, 12 east. */
function sign(dim, loc, dir, text) {
  const p = perm(["minecraft:crimson_standing_sign", { ground_sign_direction: dir }], ["minecraft:standing_sign", { ground_sign_direction: dir }], "minecraft:standing_sign");
  if (!setBlock(dim, loc, p)) return;
  after(1, () => {
    const s = safe(() => dim.getBlock(loc)?.getComponent("minecraft:sign"));
    if (!s) return;
    safe(() => s.setText(text, SignSide.Front));
    safe(() => s.setText(text, SignSide.Back));
    safe(() => s.setWaxed(true));
  });
}

/** One of his chests. Taking anything from it is noticed. */
function zoneChest(dim, zo, loc, tier) {
  if (!placeLootChest(dim, loc, tier, zo.type)) return false;
  const r = rec(zo);
  const key = `${loc.x},${loc.y},${loc.z}`;
  if (!r.chests.includes(key)) r.chests.push(key);
  save(zo);
  return true;
}

/** Level the ground under a structure: solid below, empty above. */
function pad(dim, x0, z0, rx, rz, g, floor, foundation) {
  fill(dim, x0 - rx, g - 4, z0 - rz, x0 + rx, g - 1, z0 + rz, foundation ?? floor);
  fill(dim, x0 - rx, g, z0 - rz, x0 + rx, g, z0 + rz, floor);
  fill(dim, x0 - rx, g + 1, z0 - rz, x0 + rx, g + 16, z0 + rz, blk().air);
}

const BUILD = {
  /** Sonic.exe's heart: a ruined checkered shrine. HILL, ACT 1. */
  *shrine(dim, zo, s, g) {
    const B = blk();
    const R = 7;
    pad(dim, s.x, s.z, R, R, g, B.redBrick);
    yield;
    for (let x = -R + 1; x <= R - 1; x++) for (let z = -R + 1; z <= R - 1; z++) setBlock(dim, { x: s.x + x, y: g, z: s.z + z }, checker(s.x + x, g, s.z + z));
    yield;
    // four broken pillars; two wear a head on a pike
    [[-5, -5], [5, -5], [-5, 5], [5, 5]].forEach(([dx, dz], i) => {
      const h = 3 + Math.floor(hash2(i, 9, zo.seed) * 6);
      for (let y = 1; y <= h; y++) setBlock(dim, { x: s.x + dx, y: g + y, z: s.z + dz }, checker(s.x + dx, g + y, s.z + dz));
      if (i % 2 === 0) {
        setBlock(dim, { x: s.x + dx, y: g + h + 1, z: s.z + dz }, B.fence);
        setBlock(dim, { x: s.x + dx, y: g + h + 2, z: s.z + dz }, B.skull);
      }
    });
    yield;
    // the dais and his offering
    fill(dim, s.x - 1, g + 1, s.z - 1, s.x + 1, g + 1, s.z + 1, B.redBrick);
    zoneChest(dim, zo, { x: s.x, y: g + 2, z: s.z }, "zone_main");
    zoneChest(dim, zo, { x: s.x - 5, y: g + 1, z: s.z }, "zone");
    zoneChest(dim, zo, { x: s.x + 5, y: g + 1, z: s.z }, "zone");
    sign(dim, { x: s.x, y: g + 1, z: s.z + 4 }, 0, "§4HILL\n§4ACT 1");
    scatter(dim, s.x, s.z, 6, g + 1, 26, zo.seed + 1);
    yield;
    spawnProp(dim, "sonicexe:corpse", { x: s.x + 1.5, y: g + 2, z: s.z + 0.5 }, 200);
    spawnProp(dim, "sonicexe:corpse", { x: s.x - 2.5, y: g + 1, z: s.z + 2.5 }, 40);
    spawnProp(dim, "sonicexe:totem", { x: s.x - 6 + 0.5, y: g + 1, z: s.z + 6 + 0.5 }, 0);
    spawnProp(dim, "sonicexe:totem", { x: s.x + 6 + 0.5, y: g + 1, z: s.z + 6 + 0.5 }, 0);
    // a TV on the altar, facing whoever comes up the steps
    spawnProp(dim, "sonicexe:haunted_tv", { x: s.x + 0.5, y: g + 1, z: s.z - 4 + 0.5 }, 0);
    spawnProp(dim, "sonicexe:eye_flower", { x: s.x - 3.5, y: g + 1, z: s.z - 5.5 }, 0);
    spawnProp(dim, "sonicexe:eye_flower", { x: s.x + 3.5, y: g + 1, z: s.z - 5.5 }, 0);
  },

  /** Tall checkered pillars. The tallest one has a head on top. */
  *pillars(dim, zo, s, g) {
    const B = blk();
    pad(dim, s.x, s.z, 5, 5, g, B.coarse);
    yield;
    const tops = [];
    [[-3, -2], [3, -3], [0, 3]].forEach(([dx, dz], i) => {
      const h = 7 + Math.floor(hash2(i, 4, zo.seed) * 7);
      for (let y = 1; y <= h; y++) {
        for (const [ox, oz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) setBlock(dim, { x: s.x + dx + ox, y: g + y, z: s.z + dz + oz }, checker(s.x + dx + ox, g + y, s.z + dz + oz));
      }
      tops.push({ x: s.x + dx, y: g + h, z: s.z + dz });
    });
    yield;
    const tall = tops.reduce((a, b) => (b.y > a.y ? b : a));
    setBlock(dim, { x: tall.x, y: tall.y + 1, z: tall.z }, B.fence);
    setBlock(dim, { x: tall.x, y: tall.y + 2, z: tall.z }, B.skull);
    zoneChest(dim, zo, { x: tall.x - 1, y: g + 1, z: tall.z }, "zone");
    spawnProp(dim, "sonicexe:corpse", { x: tall.x - 1.5, y: g + 1, z: tall.z + 1.5 }, 90);
    scatter(dim, s.x, s.z, 4, g + 1, 14, zo.seed + 2);
  },

  /** A graveyard. One of the graves isn't a grave. */
  *graves(dim, zo, s, g) {
    const B = blk();
    pad(dim, s.x, s.z, 5, 5, g, B.coarse);
    yield;
    const words = ["§4RIP", "§4TOO SLOW", "§4YOU'RE\n§4NEXT", "§4I AM GOD", "§4§kXXXXXX", "§4RIP\n§4RIP\n§4RIP"];
    let i = 0;
    for (const dx of [-3, 0, 3]) {
      for (const dz of [-3, 2]) {
        const x = s.x + dx, z = s.z + dz;
        setBlock(dim, { x, y: g + 1, z }, B.wall);
        sign(dim, { x, y: g + 1, z: z + 1 }, 0, words[i % words.length]);
        decal(dim, { x, y: g + 1, z: z + 2 }, B.wither);
        i++;
      }
    }
    yield;
    // the coffin: two blocks down under the middle grave
    zoneChest(dim, zo, { x: s.x, y: g - 2, z: s.z + 3 }, "zone_main");
    spawnProp(dim, "sonicexe:eye_flower", { x: s.x + 4.5, y: g + 1, z: s.z + 0.5 }, 270);
    scatter(dim, s.x, s.z, 4, g + 1, 8, zo.seed + 3);
  },

  /** A pit full of spikes, and a chest at the bottom. Come and get it. */
  *spikes(dim, zo, s, g) {
    const B = blk();
    pad(dim, s.x, s.z, 4, 4, g, B.blackstone);
    yield;
    fill(dim, s.x - 3, g - 4, s.z - 3, s.x + 3, g - 4, s.z + 3, B.blackstone);
    fill(dim, s.x - 2, g - 3, s.z - 2, s.x + 2, g, s.z + 2, B.air);
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        if (x === 0 && z === 0) continue;
        if (hash2(x, z, zo.seed + 41) < 0.7) setBlock(dim, { x: s.x + x, y: g - 3, z: s.z + z }, B.spike);
      }
    }
    zoneChest(dim, zo, { x: s.x, y: g - 3, z: s.z }, "zone");
    sign(dim, { x: s.x, y: g + 1, z: s.z + 4 }, 0, "§4TOO SLOW");
    scatter(dim, s.x, s.z, 4, g + 1, 10, zo.seed + 4);
  },

  /** Somebody camped here. Somebody. */
  *camp(dim, zo, s, g) {
    const B = blk();
    pad(dim, s.x, s.z, 5, 5, g, B.coarse);
    yield;
    setBlock(dim, { x: s.x, y: g + 1, z: s.z }, B.campfire);
    setBlock(dim, { x: s.x - 1, y: g + 1, z: s.z + 2 }, B.stripped);
    setBlock(dim, { x: s.x + 1, y: g + 1, z: s.z + 2 }, B.stripped);
    // a torn tent
    for (let k = 0; k < 3; k++) {
      for (let z = -4; z <= -2; z++) {
        if (hash2(k, z, zo.seed + 51) < 0.25) continue;
        setBlock(dim, { x: s.x - 2 + k, y: g + 1 + Math.min(k, 2 - k), z: s.z + z }, hash2(k, z, zo.seed + 52) < 0.2 ? B.redWool : B.wool);
      }
    }
    zoneChest(dim, zo, { x: s.x + 3, y: g + 1, z: s.z - 3 }, "zone");
    sign(dim, { x: s.x + 2, y: g + 1, z: s.z + 1 }, 0, "§4DON'T LOOK\n§4BEHIND YOU");
    spawnProp(dim, "sonicexe:corpse", { x: s.x - 1.5, y: g + 1, z: s.z - 1.5 }, 130);
    scatter(dim, s.x, s.z, 5, g + 1, 16, zo.seed + 5);
  },

  /** Xoniezer's heart: a puppet theatre. Tonight's show is you. */
  *theatre(dim, zo, s, g) {
    const B = blk();
    pad(dim, s.x, s.z, 8, 7, g, B.deep, B.polished);
    yield;
    // walls on three sides, crumbling, with a way in from the south
    for (let x = -8; x <= 8; x++) {
      for (let y = 1; y <= 4; y++) {
        const p = hash2(x, y, zo.seed + 61) < 0.25 ? B.cracked : B.deep;
        if (Math.abs(x) > 1 || y > 3) setBlock(dim, { x: s.x + x, y: g + y, z: s.z + 7 }, p);
        if (hash2(x, y, zo.seed + 62) > 0.12) setBlock(dim, { x: s.x + x, y: g + y, z: s.z - 7 }, p);
      }
    }
    for (let z = -7; z <= 7; z++) {
      for (let y = 1; y <= 4; y++) {
        if (hash2(z, y, zo.seed + 63) > 0.1) setBlock(dim, { x: s.x - 8, y: g + y, z: s.z + z }, B.deep);
        if (hash2(z, y, zo.seed + 64) > 0.1) setBlock(dim, { x: s.x + 8, y: g + y, z: s.z + z }, B.deep);
      }
    }
    yield;
    // the stage
    fill(dim, s.x - 7, g + 1, s.z - 6, s.x + 7, g + 2, s.z - 3, B.planks);
    // curtains and the beam the puppets hang from
    for (const cx of [-7, -6, 6, 7]) fill(dim, s.x + cx, g + 3, s.z - 3, s.x + cx, g + 9, s.z - 3, B.redWool);
    fill(dim, s.x - 7, g + 9, s.z - 3, s.x + 7, g + 9, s.z - 3, B.redWool);
    fill(dim, s.x - 7, g + 10, s.z - 5, s.x + 7, g + 10, s.z - 5, B.beam);
    for (const px of [-3, 0, 3]) fill(dim, s.x + px, g + 7, s.z - 5, s.x + px, g + 9, s.z - 5, B.chain);
    yield;
    // the seats face the stage
    for (const row of [0, 2, 4]) {
      for (let x = -6; x <= 6; x++) if (Math.abs(x) > 1) setBlock(dim, { x: s.x + x, y: g + 1, z: s.z + row }, B.seat);
    }
    for (const [x, z] of [[-8, 6], [8, 6], [-8, -2], [8, -2]]) setBlock(dim, { x: s.x + x, y: g + 5, z: s.z + z }, B.lantern);
    zoneChest(dim, zo, { x: s.x, y: g + 3, z: s.z - 6 }, "zone_main");
    zoneChest(dim, zo, { x: s.x - 6, y: g + 3, z: s.z - 5 }, "zone");
    zoneChest(dim, zo, { x: s.x + 6, y: g + 3, z: s.z - 5 }, "zone");
    sign(dim, { x: s.x, y: g + 3, z: s.z - 3 }, 0, "§5TONIGHT:\n§5YOU");
    sign(dim, { x: s.x + 2, y: g + 1, z: s.z + 6 }, 0, "§5DANCE,\n§5PUPPET");
    scatter(dim, s.x, s.z + 2, 6, g + 1, 18, zo.seed + 6);
    yield;
    // the puppets, and the audience
    for (const px of [-3, 0, 3]) spawnProp(dim, "sonicexe:hanging_body", { x: s.x + px + 0.5, y: g + 3.2, z: s.z - 4.5 }, 0);
    [[-5, 2], [4, 2], [-3, 4], [5, 4]].forEach(([x, z], i) => spawnProp(dim, i % 2 ? "sonicexe:corpse" : "sonicexe:x_eye_flower", { x: s.x + x + 0.5, y: g + 1, z: s.z + z + 0.5 }, 180));
  },

  /** His tallest tree, and what hangs from it. */
  *gallows(dim, zo, s, g) {
    const B = blk();
    pad(dim, s.x, s.z, 4, 4, g, B.coarse);
    yield;
    spawnProp(dim, "sonicexe:x_tree", { x: s.x + 0.5, y: g + 1, z: s.z + 0.5 }, hash2(1, 1, zo.seed) * 360);
    [[2.5, 0], [-2.5, 0.5], [0.5, 2.5], [0, -2.5]].forEach(([dx, dz], i) => {
      if (i < 3 || hash2(i, 2, zo.seed) < 0.5) spawnProp(dim, "sonicexe:hanging_body", { x: s.x + 0.5 + dx, y: g + 9, z: s.z + 0.5 + dz }, i * 90);
    });
    zoneChest(dim, zo, { x: s.x + 2, y: g + 1, z: s.z + 2 }, "zone");
    for (const [x, z] of [[-2, 2], [2, -2], [-1, -3]]) setBlock(dim, { x: s.x + x, y: g + 1, z: s.z + z }, B.bone);
    for (const [x, z] of [[-3, -1], [3, 1]]) setBlock(dim, { x: s.x + x, y: g + 1, z: s.z + z }, B.web);
    scatter(dim, s.x, s.z, 3, g + 1, 8, zo.seed + 7);
  },

  /** Cages. One of them is locked around something worth taking. */
  *cages(dim, zo, s, g) {
    const B = blk();
    pad(dim, s.x, s.z, 5, 5, g, B.polished);
    yield;
    [[-3, -2], [3, -2], [0, 3]].forEach(([dx, dz], i) => {
      const x = s.x + dx, z = s.z + dz;
      fill(dim, x - 1, g + 1, z - 1, x + 1, g + 4, z + 1, B.bars);
      fill(dim, x, g + 1, z, x, g + 3, z, B.air);
      fill(dim, x - 1, g + 5, z - 1, x + 1, g + 5, z + 1, B.deep);
      if (i === 2) zoneChest(dim, zo, { x, y: g + 1, z }, "zone");
      else {
        setBlock(dim, { x, y: g + 1, z }, B.bone);
        setBlock(dim, { x, y: g + 2, z }, blk().skull);
      }
    });
    spawnProp(dim, "sonicexe:x_eye_flower", { x: s.x + 0.5, y: g + 1, z: s.z - 4.5 }, 0);
    scatter(dim, s.x, s.z, 4, g + 1, 10, zo.seed + 8);
  },

  /** The room where the disc was played. The TV is still on. */
  *room(dim, zo, s, g) {
    const B = blk();
    pad(dim, s.x, s.z, 4, 4, g, B.planks, B.polished);
    yield;
    for (let x = -3; x <= 3; x++) {
      for (let z = -3; z <= 3; z++) {
        if (Math.abs(x) !== 3 && Math.abs(z) !== 3) continue;
        for (let y = 1; y <= 3; y++) if (!(z === 3 && x === 0 && y <= 2)) setBlock(dim, { x: s.x + x, y: g + y, z: s.z + z }, B.planks);
      }
    }
    fill(dim, s.x - 3, g + 4, s.z - 3, s.x + 3, g + 4, s.z + 3, B.planks);
    yield;
    setBlock(dim, { x: s.x, y: g + 1, z: s.z + 1 }, B.seat);
    spawnProp(dim, "sonicexe:haunted_tv", { x: s.x + 0.5, y: g + 1, z: s.z - 1.5 }, 0);
    zoneChest(dim, zo, { x: s.x - 2, y: g + 1, z: s.z - 2 }, "zone_main");
    sign(dim, { x: s.x + 2, y: g + 1, z: s.z - 2 }, 0, "§5THE DISC\n§5TALKS");
    sign(dim, { x: s.x - 2, y: g + 1, z: s.z + 2 }, 0, "§5DON'T\n§5PLAY IT");
    for (const [x, z] of [[-2, -2], [2, 2], [2, -2], [-2, 2]]) setBlock(dim, { x: s.x + x, y: g + 3, z: s.z + z }, B.web);
    setBlock(dim, { x: s.x, y: g + 3, z: s.z }, B.hangLantern);
    scatter(dim, s.x, s.z, 2, g + 1, 6, zo.seed + 9);
  },

  /** A well. Something is at the bottom. */
  *well(dim, zo, s, g) {
    const B = blk();
    pad(dim, s.x, s.z, 4, 4, g, B.polished);
    yield;
    fill(dim, s.x - 2, g - 7, s.z - 2, s.x + 2, g + 1, s.z + 2, B.deep);
    fill(dim, s.x - 1, g - 6, s.z - 1, s.x + 1, g + 1, s.z + 1, B.air);
    fill(dim, s.x - 1, g - 6, s.z - 1, s.x + 1, g - 5, s.z + 1, B.water);
    zoneChest(dim, zo, { x: s.x, y: g - 6, z: s.z }, "zone_main");
    fill(dim, s.x - 2, g + 2, s.z, s.x - 2, g + 4, s.z, B.post);
    fill(dim, s.x + 2, g + 2, s.z, s.x + 2, g + 4, s.z, B.post);
    fill(dim, s.x - 2, g + 5, s.z, s.x + 2, g + 5, s.z, B.beam);
    setBlock(dim, { x: s.x, y: g + 4, z: s.z }, B.chain);
    spawnProp(dim, "sonicexe:hanging_body", { x: s.x + 0.5, y: g + 1.3, z: s.z + 0.5 }, 45);
    sign(dim, { x: s.x, y: g + 1, z: s.z + 3 }, 0, "§5SOMETHING\n§5ANSWERED");
  },
};

/** The ground height under a structure: the median of a few samples. */
function siteGround(dim, s) {
  const ys = [];
  for (const [dx, dz] of [[0, 0], [-4, -4], [4, -4], [-4, 4], [4, 4], [0, 5], [0, -5], [5, 0], [-5, 0]]) {
    const y = groundAt(dim, s.x + dx, s.z + dz);
    if (y !== undefined) ys.push(y);
  }
  if (ys.length < 5) return undefined;
  ys.sort((a, b) => a - b);
  return ys[Math.floor(ys.length / 2)];
}

function siteLoaded(dim, s) {
  const f = s.foot + 2;
  return [[-f, -f], [f, -f], [-f, f], [f, f]].every(([dx, dz]) => safe(() => dim.isChunkLoaded({ x: s.x + dx, y: 64, z: s.z + dz }), false));
}

function* buildSite(dim, zo, s) {
  const r = rec(zo);
  const g = siteGround(dim, s);
  if (g === undefined) {
    r.b[s.key] = -1; // under water: skip it
    save(zo);
    return;
  }
  r.b[s.key] = 1;
  save(zo);
  yield* BUILD[s.kind](dim, zo, s, g);
  r.b[s.key] = 2;
  save(zo);
}

// ================================================================ the work queue (one job, spread over ticks)
const queue = [];
const queued = new Set();
let running = false;

function enqueue(job) {
  if (queued.has(job.key)) return;
  queued.add(job.key);
  queue.push(job);
}

function startJob() {
  if (running || !queue.length) return;
  running = true;
  const job = function* () {
    while (queue.length) {
      queue.sort((a, b) => a.d - b.d);
      const j = queue.shift();
      try {
        const dim = world.getDimension("overworld");
        if (j.site) {
          if (siteLoaded(dim, j.site)) yield* buildSite(dim, j.zo, j.site);
        } else if (safe(() => dim.isChunkLoaded({ x: j.cx * 16 + 8, y: 64, z: j.cz * 16 + 8 }), false)) {
          yield* rotChunk(dim, j.zo, j.cx, j.cz);
          rec(j.zo).c.add(`${j.cx},${j.cz}`);
          save(j.zo);
        }
      } catch (e) {
        console.warn(`[Sonic.exe] zone error: ${e}`);
      }
      queued.delete(j.key);
      yield;
    }
    running = false;
  };
  const id = safe(() => system.runJob(job()));
  if (id === undefined) {
    const it = job();
    const iv = system.runInterval(() => {
      for (let i = 0; i < 6; i++) {
        if (it.next().done) return system.clearRun(iv);
      }
    }, 1);
  }
}

/** Queue every loaded chunk of a zone that hasn't rotted yet, nearest to the player first. */
function requestZone(zo, dim, player) {
  const r = rec(zo);
  const p = player.location;
  const reach = zo.r * 1.13;
  const c0x = Math.floor((zo.x - reach) / 16), c1x = Math.floor((zo.x + reach) / 16);
  const c0z = Math.floor((zo.z - reach) / 16), c1z = Math.floor((zo.z + reach) / 16);
  for (let cx = c0x; cx <= c1x; cx++) {
    for (let cz = c0z; cz <= c1z; cz++) {
      const key = `${cx},${cz}`;
      if (r.c.has(key)) continue;
      // the nearest point of the chunk to the centre must be inside the zone's reach
      const nx = Math.max(cx * 16, Math.min(zo.x, cx * 16 + 15)), nz = Math.max(cz * 16, Math.min(zo.z, cz * 16 + 15));
      if (Math.hypot(nx - zo.x, nz - zo.z) > reach) continue;
      if (!safe(() => dim.isChunkLoaded({ x: cx * 16 + 8, y: 64, z: cz * 16 + 8 }), false)) continue;
      enqueue({ key: `${zo.id}|${key}`, zo, cx, cz, d: Math.hypot(cx * 16 + 8 - p.x, cz * 16 + 8 - p.z) });
    }
  }
  for (const s of sites(zo)) {
    if (r.b[s.key]) continue;
    // build once the ground under it has rotted, so trees and grass don't grow through the floor
    const ck = `${Math.floor(s.x / 16)},${Math.floor(s.z / 16)}`;
    if (!r.c.has(ck) || !siteLoaded(dim, s)) continue;
    enqueue({ key: `${zo.id}|site:${s.key}`, zo, site: s, d: Math.hypot(s.x - p.x, s.z - p.z) + 64 });
  }
  startJob();
}

// ================================================================ being inside one
const here = new Map(); // player id -> { id, type, music, busy }
const hauntAt = new Map(); // player id -> tick of the next zone scare while he is still asleep
let ticks = 0;

function zoneMusic(player, zo) {
  if (config().music) safe(() => player.playMusic(zo.type === "x" ? "sonicexe.music.x_zone" : "sonicexe.music.zone", { loop: true, fade: 3, volume: 0.65 }));
}

function enter(player, zo, first) {
  // in the middle of a hunt the chase music keeps playing; the zone music starts when it's over
  const busy = isBusy(player);
  here.set(player.id, { id: zo.id, type: zo.type, busy });
  cmd(player, `fog @s push sonicexe:${zo.type === "x" ? "x_zone_fog" : "zone_fog"} sonicexe_zone`);
  if (busy) return;
  zoneMusic(player, zo);
  title(player, zo.type === "x" ? `§5${zo.name}` : `§4${zo.name}`, zo.type === "x" ? "§8no mortal leaves" : "§4act 1", 60);
  sound(player, "sonicexe.fx.static", 0.6, 0.5);
  if (first) {
    addDread(player, 4);
    if (config().chat) after(80, () => isValid(player) && (zo.type === "x"
      ? xSays(player, "You trespass in my garden.", "x_garden")
      : exeSays(player, "My zone. My rules.", "my_zone")));
  } else if (chance(0.3) && config().chat) {
    after(80, () => isValid(player) && WHO[zo.type].whisper(player, pick(zo.type === "x"
      ? ["Back again, mortal?", "My garden remembers you.", "Mind the strings."]
      : ["Welcome back.", "You came back. They always come back.", "I kept your spot."])));
  }
}

function leave(player) {
  const st = here.get(player.id);
  here.delete(player.id);
  cmd(player, "fog @s remove sonicexe_zone");
  if (st && config().music && !isBusy(player)) safe(() => player.stopMusic());
}

/** While he is asleep, his zone still haunts you. Once he's awake the director takes over. */
function zoneHaunt(player, zo) {
  if (activeWho().includes(zo.type)) return;
  const t = now();
  if (!hauntAt.has(player.id)) hauntAt.set(player.id, t + randInt(20 * 60, 20 * 120));
  if (t < hauntAt.get(player.id) || isBusy(player)) return;
  hauntAt.set(player.id, t + randInt(20 * 150, 20 * 300));
  safe(() => pick([peek, eyes, footsteps, mimic])(player, zo.type));
}

/** Runs every 20 ticks. */
export function zonesTick() {
  ticks++;
  const c = config();
  const ow = safe(() => world.getDimension("overworld"));
  for (const p of allPlayers()) {
    if (safe(() => p.dimension.id) !== "minecraft:overworld") {
      if (here.has(p.id)) leave(p);
      continue;
    }
    const l = p.location;
    if (c.enabled && c.zones !== false && ow) {
      for (const zo of candidates(l.x, l.z)) {
        if (Math.hypot(l.x - zo.x, l.z - zo.z) > zo.r + 160) continue;
        if (validate(zo, ow)) requestZone(zo, ow, p);
      }
    }
    const zo = c.enabled && c.zones !== false ? zoneAt(p) : undefined;
    const st = here.get(p.id);
    if (zo && st?.id !== zo.id) {
      const r = rec(zo);
      enter(p, zo, !r.seen);
      if (!r.seen) {
        r.seen = true;
        save(zo);
      }
    } else if (!zo && st) leave(p);
    if (!zo) continue;
    const cur = here.get(p.id);
    // a hunt or a scene replaced the zone music: bring it back afterwards
    if (isBusy(p)) cur.busy = true;
    else if (cur.busy) {
      cur.busy = false;
      zoneMusic(p, zo);
    }
    if (ticks % 2 === 0) particle(p.dimension, zo.type === "x" ? "sonicexe:x_motes" : "sonicexe:rift_embers", { x: l.x, y: l.y, z: l.z });
    if (zo.type === "x" && ticks % 3 === 0) particle(p.dimension, "sonicexe:ash", { x: l.x, y: l.y, z: l.z });
    if (isNight() && ticks % 5 === 0 && chance(0.3)) particle(p.dimension, zo.type === "x" ? "sonicexe:eyes_white" : "sonicexe:eyes_red",
      { x: l.x + randInt(-14, 14), y: l.y + 1.6, z: l.z + randInt(-14, 14) });
    zoneHaunt(p, zo);
  }
  if (dirty.size && ticks % 3 === 0) flush();
}

/** A player joined: their fog stack was reset, so the zone gets pushed again. */
export function onZonePlayerJoin(player) {
  here.delete(player.id);
}

// ================================================================ stealing from him
const opened = new Map(); // player id -> { key, count, zo }

function countItems(block) {
  const c = safe(() => block.getComponent("minecraft:inventory")?.container);
  if (!c) return 0;
  let n = 0;
  for (let i = 0; i < (safe(() => c.size, 0) ?? 0); i++) n += safe(() => c.getItem(i)?.amount, 0) ?? 0;
  return n;
}

function zoneChestAt(block) {
  const l = block.location;
  const zo = zoneAtLoc(safe(() => block.dimension.id, ""), l.x, l.z) ?? candidates(l.x, l.z).find((z) => rec(z).v === 1);
  if (!zo) return undefined;
  return rec(zo).chests.includes(`${l.x},${l.y},${l.z}`) ? zo : undefined;
}

export function onZoneChestOpened(player, block) {
  const zo = block && zoneChestAt(block);
  if (!zo) return;
  const l = block.location;
  opened.set(player.id, { key: `${l.x},${l.y},${l.z}`, count: countItems(block), zo });
  if (chance(0.3)) after(randInt(10, 30), () => isValid(player) && sound(player, zo.type === "x" ? "sonicexe.fx.x_strings" : "sonicexe.fx.breath", 0.8, 0.6));
}

export function onZoneChestClosed(player, block) {
  const o = opened.get(player.id);
  if (!o) return;
  opened.delete(player.id);
  const l = block?.location;
  if (!l || `${l.x},${l.y},${l.z}` !== o.key) return;
  if (countItems(block) < o.count) theft(player, o.zo);
}

/** You took something of his. */
function theft(player, zo) {
  const r = rec(zo);
  r.thefts = (r.thefts ?? 0) + 1;
  const w = zo.type;
  addDread(player, 6);
  title(player, w === "x" ? "§5THIEF" : "§4THIEF", "", 30);
  sound(player, "sonicexe.fx.static", 0.5, 0.8);
  if (w === "x") xSays(player, "A thief. Then I'll take your hands.", "x_thief");
  else exeSays(player, "Thief. I'll take a hand for that.", "thief");
  const brut = config().brutality;
  if (activeWho().includes(w)) {
    after(50, () => {
      if (!isValid(player) || isBusy(player)) return;
      if (w === "x") xHunt(player, 30 + brut * 6);
      else startHunt(player, 30 + brut * 6);
    });
  } else {
    after(30, () => isValid(player) && summonBehind(player, w));
  }
}

// ================================================================ testing and the config wheel
/** /scriptevent sonicexe:zone exe|x  makes a zone around you. off removes the one you're in. */
export function zoneCommand(player, arg) {
  const ws = worldState();
  ws.manualZones = ws.manualZones ?? [];
  if (arg === "off") {
    const l = player.location;
    ws.manualZones = ws.manualZones.filter((m) => Math.hypot(l.x - m.x, l.z - m.z) > m.r);
    saveWorld();
    player.sendMessage("§7Manual zones here removed (the land stays rotten).");
    return;
  }
  if (arg === "where") {
    const n = nearestZone(player);
    player.sendMessage(n ? `§7Nearest zone: ${n.zo.type === "x" ? "§5Xoniezer's" : "§4Sonic.exe's"}§7 ${n.zo.name}, about ${Math.round(n.d)} blocks ${n.dir}.` : "§7No zone nearby.");
    return;
  }
  const type = arg === "x" ? "x" : "exe";
  const l = player.location;
  const m = { id: `m${(ws.manualZoneCount = (ws.manualZoneCount ?? 0) + 1)}`, x: Math.floor(l.x), z: Math.floor(l.z), r: 80, type, seed: randInt(1, 2e9) };
  ws.manualZones.push(m);
  saveWorld();
  const zo = makeZone(m.id, m.x, m.z, m.r, m.type, m.seed);
  rec(zo).v = 1;
  save(zo);
  player.sendMessage(`§7Made ${type === "x" ? "a §5Xoniezer" : "a §4Sonic.exe"}§7 zone here (radius 80). It rots as the chunks load.`);
}

export function clearZoneState() {
  for (const p of allPlayers()) if (here.has(p.id)) leave(p);
  here.clear();
  hauntAt.clear();
}
