// The four realms. All are true custom dimensions (JSON dimension files, void generation):
//  * the Shattered Rift (vorthanax:shattered_rift) and the Ember Abyss (vorthanax:ember_abyss): floating isles
//    and clouds scattered around explorers, plus their landmarks;
//  * the Tidewake Sea (vorthanax:tidewake_sea) and the Glowscar Wastes (vorthanax:glowscar_wastes): this module
//    lays their ground chunk by chunk around explorers (a sand seabed under open water / a scarstone plain), then
//    places towns, ruins, wrecks and landmarks on it and fills them with villagers, guards and loot.
// It also handles the trips there and back (portals.js raises the key portals and watches the gateways) and keeps
// vanilla monsters out. Stable API only.
import { world, system, StructureRotation, EntityInitializationCause, BlockVolume, EntityDamageCause } from "@minecraft/server";
import { STRUCTS } from "./realm_data.js";
import { STRUCTS2, META2, SCATTER2 } from "./realm2_data.js";
import {
  NS, RIFT, ABYSS, TIDE, SCAR, SITES, V, add, sub, mul, dist, hdist, rand, randInt, clamp, safe, valid, particle, sound,
  shake, dirFromYaw, dimOf, later,
} from "./lib.js";

const SIZES = { ...STRUCTS, ...STRUCTS2 };
const CELL = 96;               // one scatter cell
const RANGE = 2;               // cells around each explorer kept generated
const ROTS = [StructureRotation.None, StructureRotation.Rotate90, StructureRotation.Rotate180, StructureRotation.Rotate270];

/** a site made of several tiles expands into one placement per tile */
function expand(site) {
  if (!site.tiles) return [site];
  return site.tiles.map(([struct, origin]) => ({ dim: site.dim, struct, origin, parent: site }));
}
const REALM_SITES = {
  [RIFT]: [SITES.riftArrival, ...expand(SITES.riftThrone)],
  [ABYSS]: [SITES.abyssArrival, ...expand(SITES.abyssCaldera), SITES.colossusPit],
  [TIDE]: [SITES.tideArrival, ...expand(SITES.reefArena), SITES.sunkenCitadel],
  [SCAR]: [SITES.scarArrival, ...expand(SITES.groundZero), SITES.reactorVault],
};
/** another landmark of a realm (a multi-tile site expands into its tiles), placed like the ones above.
 *  early: queued right after the arrival site (a town that grows round it), not after every other landmark */
export function registerRealmSite(site, { early = false } = {}) {
  const list = (REALM_SITES[site.dim] = REALM_SITES[site.dim] ?? []);
  if (!early) { list.push(...expand(site)); return; }
  let i = 1;
  while (i < list.length && list[i].early) i++;
  list.splice(Math.min(i, list.length), 0, ...expand(site).map((t) => ({ ...t, early: true })));
}
/** fn(dim, struct, origin, rot, meta) runs after each realm structure is placed and populated */
const POPULATE_HOOKS = [];
export function onRealmPopulate(fn) { POPULATE_HOOKS.push(fn); }
/** more landmarks for a realm (realm3.js: the Rift's and the Abyss's towns and cities). sites: [{ struct, origin,
 *  near?, at? }] (near: only built once a player is within `near` blocks of `at`); first: queue them right after
 *  the arrival site; sizes: { struct: [x, y, z] } */
export function registerRealmSites(dimId, sites, sizes = {}, first = false) {
  Object.assign(SIZES, sizes);
  const list = REALM_SITES[dimId] ?? (REALM_SITES[dimId] = []);
  const extra = sites.map((s) => ({ dim: dimId, ...s }));
  if (first) list.splice(1, 0, ...extra);
  else list.push(...extra);
}
/** called after every structure is placed: fn(dim, struct, origin, rotation) */
const placedHooks = [];
export function onStructurePlaced(fn) { placedHooks.push(fn); }
export const ARRIVAL = { [RIFT]: SITES.riftArrival, [ABYSS]: SITES.abyssArrival, [TIDE]: SITES.tideArrival, [SCAR]: SITES.scarArrival };
export const LOOK = {
  [RIFT]: { title: "§d§lTHE SHATTERED RIFT", sub: "§7Where the Ender Hydra was born", fx: "rift", vortex: "vortex",
    fade: { red: 0.6, green: 0.3, blue: 0.9 }, ambient: "rift_motes",
    isles: ["rift_isle_0", "rift_isle_1", "rift_isle_2", "rift_isle_3", "rift_isle_4"], isleW: [4, 4, 3, 2, 3],
    clouds: ["rift_cloud_0", "rift_cloud_1", "rift_cloud_2"] },
  [ABYSS]: { title: "§c§lTHE EMBER ABYSS", sub: "§7The forge of the Caldera Hydra", fx: "ember_rift", vortex: "ember_vortex",
    fade: { red: 0.9, green: 0.35, blue: 0.1 }, ambient: "ash_fall",
    isles: ["abyss_isle_0", "abyss_isle_1", "abyss_isle_2", "abyss_isle_3"], isleW: [4, 3, 2, 3],
    clouds: ["abyss_cloud_0", "abyss_cloud_1"] },
  [TIDE]: { title: "§b§lTHE TIDEWAKE SEA", sub: "§3Where the Reef Leviathan sleeps", fx: "tide_rift", vortex: "tide_vortex",
    fade: { red: 0.2, green: 0.65, blue: 0.85 }, ambient: "sea_spray", loop: "vorthanax.sea_ambient", scatter: "tide" },
  [SCAR]: { title: "§a§lTHE GLOWSCAR WASTES", sub: "§2Where the Tyrant was born", fx: "scar_rift", vortex: "scar_vortex",
    fade: { red: 0.45, green: 0.7, blue: 0.15 }, ambient: "scar_fallout", loop: "vorthanax.scar_ambient", scatter: "scar" },
};
// the ground the script lays in the terrain realms (y ranges inclusive)
const GROUND = {
  [TIDE]: { layers: [[40, 40, "minecraft:bedrock"], [41, 43, "minecraft:sand"]], water: [44, 61],
    patches: ["minecraft:gravel", "minecraft:clay", "minecraft:sand", "minecraft:gravel"], top: 43 },
  [SCAR]: { layers: [[40, 40, "minecraft:bedrock"], [41, 45, `${NS}:scarstone`], [46, 46, `${NS}:ashen_soil`]],
    patches: ["minecraft:coarse_dirt", "minecraft:gravel", `${NS}:scarstone`, "minecraft:coarse_dirt"], top: 46 },
};
const FILL_R = 7;              // chunks of finished ground kept around every explorer
// vanilla monsters never belong in the realms (Endermen are welcome in the Rift)
const NO_SPAWN = ["minecraft:zombie", "minecraft:husk", "minecraft:drowned", "minecraft:skeleton", "minecraft:stray",
  "minecraft:bogged", "minecraft:creeper", "minecraft:spider", "minecraft:cave_spider", "minecraft:witch",
  "minecraft:zombie_villager_v2", "minecraft:zombie_villager", "minecraft:phantom", "minecraft:slime", "minecraft:silverfish",
  "minecraft:pillager", "minecraft:breeze", "minecraft:rabbit", "minecraft:camel", "minecraft:armadillo",
  "minecraft:horse", "minecraft:donkey", "minecraft:llama", "minecraft:enderman"];

export function realmOf(dim) {
  const id = dim && safe(() => dim.id);
  return id === RIFT ? "rift" : id === ABYSS ? "abyss" : id === TIDE ? "tide" : id === SCAR ? "scar" : EXTRA.get(id)?.key;
}
export function arenaCenter(dim) {
  const id = dim && safe(() => dim.id);
  if (id === RIFT) return SITES.riftThrone.altar;
  if (id === ABYSS) return SITES.abyssCaldera.altar;
  if (id === TIDE) return SITES.reefArena.emerge;
  if (id === SCAR) return SITES.groundZero.emerge;
  return EXTRA.get(id)?.arena;
}

// ---------------------------------------------------------------- realms added by later modules
/** dimension id -> { key, arena, populate } of a realm registered with registerRealm() */
const EXTRA = new Map();
/**
 * Add a sky realm (isles and clouds scattered round explorers, like the Rift) from its own module.
 * @param {string} dimId
 * @param {{ key: string, sites: any[], arrival: any, look: any, sizes: Record<string, number[]>, salt: number,
 *   tag: string, arena?: any, populate?: (dim: any, struct: string, origin: any, rot: any) => void }} def
 *  key: the short realm name realmOf() returns; sites: its landmarks (a site with tiles expands into one
 *  placement per tile); arrival: where travellers land; look: the LOOK entry (title, fade, fx, isles, clouds...);
 *  sizes: its structure sizes; salt / tag: scatter seed and job-id letter; arena: arenaCenter(); populate: called
 *  after each of its structures is placed (chests, folk, guards).
 */
export function registerRealm(dimId, def) {
  EXTRA.set(dimId, { key: def.key, arena: def.arena, populate: def.populate });
  REALM_SITES[dimId] = def.sites.flatMap(expand);
  ARRIVAL[dimId] = def.arrival;
  LOOK[dimId] = def.look;
  Object.assign(SIZES, def.sizes);
  cells[dimId] = new Set();
  SALT[dimId] = def.salt;
  CELL_TAG[dimId] = def.tag;
  REALMS.add(dimId);
}

// ---------------------------------------------------------------- the ground of the terrain realms
// A chunk's state is kept in two marker blocks at y 0, far under anything a structure could touch:
// (x0, 0, z0) bedrock = ground laid, (x0 + 1, 0, z0) bedrock = water filled too (the wastes have no water).
// The ground runs one chunk ahead of the water, so the open edge of the sea spills a few blocks onto the
// seabed and stops there instead of pouring into the void.
const chunkState = new Map();   // `${dimId}:${cx},${cz}` -> 1 ground / 2 done
const BEDROCK = "minecraft:bedrock";
function stateOf(dim, cx, cz) {
  const k = `${dim.id}:${cx},${cz}`;
  const known = chunkState.get(k);
  if (known === 2) return 2;
  const a = safe(() => dim.getBlock(V(cx * 16, 0, cz * 16)));
  if (!a) return -1;                                     // not loaded
  if (a.typeId !== BEDROCK) return 0;
  const b = safe(() => dim.getBlock(V(cx * 16 + 1, 0, cz * 16)));
  const s = b && b.typeId === BEDROCK ? 2 : 1;
  chunkState.set(k, s);
  return s;
}
function seededChunk(cx, cz, salt) {
  let h = (cx * 73856093) ^ (cz * 19349663) ^ (salt * 83492791);
  return () => { h = (h ^ (h >>> 13)) * 1274126177; h ^= h >>> 16; return ((h >>> 0) % 100000) / 100000; };
}
function fill(dim, a, b, block) {
  return !!safe(() => dim.fillBlocks(new BlockVolume(a, b), block, { ignoreChunkBoundErrors: true }));
}
function layGround(dim, cx, cz) {
  const G = GROUND[dim.id];
  const x0 = cx * 16, z0 = cz * 16;
  for (const [y0, y1, block] of G.layers) if (!fill(dim, V(x0, y0, z0), V(x0 + 15, y1, z0 + 15), block)) return false;
  // a few patches on the top layer so the floor is not one flat colour
  const r = seededChunk(cx, cz, dim.id === TIDE ? 7 : 9);
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const w = 2 + Math.floor(r() * 5), d = 2 + Math.floor(r() * 5);
    const px = x0 + Math.floor(r() * (16 - w)), pz = z0 + Math.floor(r() * (16 - d));
    fill(dim, V(px, G.top, pz), V(px + w - 1, G.top, pz + d - 1), G.patches[Math.floor(r() * G.patches.length)]);
  }
  safe(() => dim.getBlock(V(x0, 0, z0))?.setType(BEDROCK));
  chunkState.set(`${dim.id}:${cx},${cz}`, 1);
  if (!G.water) return finishChunk(dim, cx, cz);
  return true;
}
function finishChunk(dim, cx, cz) {
  safe(() => dim.getBlock(V(cx * 16 + 1, 0, cz * 16))?.setType(BEDROCK));
  chunkState.set(`${dim.id}:${cx},${cz}`, 2);
  return true;
}
function fillWater(dim, cx, cz) {
  const G = GROUND[dim.id];
  const x0 = cx * 16, z0 = cz * 16;
  if (!fill(dim, V(x0, G.water[0], z0), V(x0 + 15, G.water[1], z0 + 15), "minecraft:water")) return false;
  return finishChunk(dim, cx, cz);
}
/** bring one chunk to "done": its own ground + water and its 8 neighbours' ground. false if something is unloaded */
function finishWithRing(dim, cx, cz) {
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const s = stateOf(dim, cx + dx, cz + dz);
      if (s < 0) return false;
      if (s === 0 && !layGround(dim, cx + dx, cz + dz)) return false;
    }
  }
  return stateOf(dim, cx, cz) === 2 || fillWater(dim, cx, cz);
}
/** before a structure goes down: every chunk under it is finished (its carved rooms then stay dry) */
function groundUnder(dim, from, to) {
  if (!GROUND[dim.id]) return true;
  let ok = true;
  for (let cx = Math.floor(from.x / 16); cx <= Math.floor(to.x / 16); cx++) {
    for (let cz = Math.floor(from.z / 16); cz <= Math.floor(to.z / 16); cz++) {
      if (stateOf(dim, cx, cz) !== 2 && !finishWithRing(dim, cx, cz)) ok = false;
    }
  }
  return ok;
}
// nearest-first offsets for the explorer fill
const SPIRAL = [];
for (let dx = -FILL_R - 1; dx <= FILL_R + 1; dx++) for (let dz = -FILL_R - 1; dz <= FILL_R + 1; dz++) SPIRAL.push([dx, dz, dx * dx + dz * dz]);
SPIRAL.sort((a, b) => a[2] - b[2]);
/** a little more of the realm's ground around each explorer every pass */
function groundAround(players) {
  let budget = 3, probes = 40;
  for (const p of players) {
    const dim = p.dimension;
    if (!GROUND[dim.id]) continue;
    const pcx = Math.floor(p.location.x / 16), pcz = Math.floor(p.location.z / 16);
    for (const [dx, dz, d2] of SPIRAL) {
      if (budget <= 0 || probes <= 0) return;
      if (d2 > FILL_R * FILL_R) break;
      const cx = pcx + dx, cz = pcz + dz;
      const k = `${dim.id}:${cx},${cz}`;
      if (chunkState.get(k) === 2) continue;
      probes--;
      if (stateOf(dim, cx, cz) === 2) continue;
      if (finishWithRing(dim, cx, cz)) budget--;
    }
  }
}

// ---------------------------------------------------------------- structure placement (one job at a time)
const jobs = [];
let busy = false;
const placedSites = new Set();

function siteKey(site) { return `vtx:site:${site.struct}`; }
function sitePlaced(site) {
  if (placedSites.has(site.struct)) return true;
  if (safe(() => world.getDynamicProperty(siteKey(site)))) { placedSites.add(site.struct); return true; }
  return false;
}
function sizeOf(name, rot) {
  const s = SIZES[name] ?? [48, 40, 48];
  return rot === StructureRotation.Rotate90 || rot === StructureRotation.Rotate270 ? [s[2], s[1], s[0]] : s;
}
function boxOf(name, origin, rot) {
  const s = sizeOf(name, rot);
  return { from: origin, to: V(origin.x + s[0] - 1, origin.y + s[1] - 1, origin.z + s[2] - 1) };
}
function queue(job, front = false) {
  const i = jobs.findIndex((j) => j.id === job.id);
  if (i >= 0) { if (front && i > 0) jobs.unshift(...jobs.splice(i, 1)); return; }
  if (front) jobs.unshift(job); else jobs.push(job);
}
function pump() {
  if (busy || jobs.length === 0) return;
  const job = jobs.shift();
  const dim = dimOf(job.dim);
  if (!dim) return;
  busy = true;
  const area = `vtx_${job.id.replace(/[^a-z0-9_]/gi, "_")}`.slice(0, 60);
  const box = boxOf(job.struct, job.origin, job.rot);
  // terrain realms also load a chunk ring around the box: its ground is laid before the structure goes down
  const m = GROUND[job.dim] ? 16 : 0;
  const tbox = { from: V(box.from.x - m, box.from.y, box.from.z - m), to: V(box.to.x + m, box.to.y, box.to.z + m) };
  const done = () => {
    safe(() => world.tickingAreaManager.removeTickingArea(area));
    busy = false;
  };
  const place = () => {
    try {
      if (!groundUnder(dim, box.from, box.to)) throw new Error("ground not ready");
      world.structureManager.place(`${NS}:${job.struct}`, dim, job.origin, { rotation: job.rot ?? StructureRotation.None });
      populate(dim, job.struct, job.origin, job.rot);
      EXTRA.get(job.dim)?.populate?.(dim, job.struct, job.origin, job.rot);
      for (const fn of POPULATE_HOOKS) safe(() => fn(dim, job.struct, job.origin, job.rot ?? StructureRotation.None, META2[job.struct]));
      for (const f of placedHooks) safe(() => f(dim, job.struct, job.origin, job.rot));
      job.ok && job.ok();
    } catch (e) {
      job.tries = (job.tries ?? 0) + 1;
      if (job.tries < 6) jobs.push(job);
      else console.warn(`[Vorthanax] could not place ${job.struct}: ${e}`);
    }
    done();
  };
  let p;
  try {
    p = world.tickingAreaManager.createTickingArea(area, { dimension: dim, from: tbox.from, to: tbox.to });
  } catch (_) {
    // no capacity / already exists: fall back to placing if the chunks happen to be loaded
    if (safe(() => dim.isChunkLoaded(tbox.from) && dim.isChunkLoaded(tbox.to))) place();
    else { jobs.push(job); done(); }
    return;
  }
  let finished = false;
  p.then(() => { if (!finished) { finished = true; place(); } }, () => { if (!finished) { finished = true; jobs.push(job); done(); } });
  // never wait forever on a ticking area
  later(() => { if (!finished) { finished = true; jobs.push(job); done(); } }, 200);
}

/** queue the sites `p` (a player, or anything with a location) is near; front: ahead of everything else waiting
 *  (realm3.js: a ride is carrying someone there) */
export function ensureSites(dimId, p, front = false) {
  for (const site of REALM_SITES[dimId] ?? []) {
    if (sitePlaced(site)) continue;
    // a far landmark (site.near: blocks) is only built once an explorer comes within that distance of it
    if (site.near && !(p && site.at && hdist(p.location, site.at) < site.near)) continue;
    const oy = META2[site.struct]?.oy;
    const origin = oy !== undefined ? V(site.origin.x, oy, site.origin.z) : site.origin;
    queue({ id: `site_${site.struct}`, dim: dimId, struct: site.struct, origin,
      ok: () => { placedSites.add(site.struct); safe(() => world.setDynamicProperty(siteKey(site), true)); } }, front);
  }
}

// ---------------------------------------------------------------- populating towns, ruins and vaults
const PROFESSIONS = ["farmer", "fisherman", "shepherd", "fletcher", "librarian", "cartographer", "cleric", "armorer",
  "weaponsmith", "toolsmith", "butcher", "leatherworker", "mason"];
/** named realm folk (META npcs): their name tags and villager trades; other modules add their own */
export const NPC_NAMES = { harbor_master: "§bHarbor Master Maren", outpost_warden: "§aWarden Kessa Vane" };
export const NPC_JOBS = { harbor_master: "cartographer", outpost_warden: "armorer" };
export const GUARD_TYPES = { guardian: "minecraft:guardian", drowned: "minecraft:drowned", iron_golem: "minecraft:iron_golem",
  husk: "minecraft:husk", zombie: "minecraft:zombie", skeleton: "minecraft:skeleton", stray: "minecraft:stray",
  pillager: "minecraft:pillager", vindicator: "minecraft:vindicator", spider: "minecraft:spider" };
/** structure-local position -> world (structures with META are placed unrotated) */
function at(origin, p) { return V(origin.x + p[0] + 0.5, origin.y + p[1], origin.z + p[2] + 0.5); }
export function fillChest(block, table) {
  const inv = safe(() => block.getComponent("minecraft:inventory")?.container);
  if (!inv) return false;
  const lm = safe(() => world.getLootTableManager());
  const lt = lm && safe(() => lm.getLootTable(`${NS}/chests/${table}`));
  const items = (lt && safe(() => lm.generateLootFromTable(lt))) ?? [];
  const size = inv.size ?? 27;
  const free = [];
  for (let i = 0; i < size; i++) free.push(i);
  for (const it of items) {
    if (!free.length) break;
    const slot = free.splice(randInt(0, free.length - 1), 1)[0];
    safe(() => inv.setItem(slot, it));
  }
  return items.length > 0;
}
function spawnResident(dim, loc, prof) {
  const job = PROFESSIONS.includes(prof) ? prof : PROFESSIONS[randInt(0, PROFESSIONS.length - 1)];
  const e = safe(() => dim.spawnEntity("minecraft:villager_v2", loc, { spawnEvent: `minecraft:spawn_${job}`, initialPersistence: true }));
  if (e) safe(() => e.addTag("vtx_resident"));
  return e;
}
function populate(dim, struct, origin, rot) {
  const M = META2[struct];
  if (!M || (rot && rot !== StructureRotation.None)) return;
  for (const c of M.chests ?? []) {
    const b = safe(() => dim.getBlock(V(origin.x + c[0], origin.y + c[1], origin.z + c[2])));
    if (b) fillChest(b, c[3]);
  }
  for (const v of M.villagers ?? []) spawnResident(dim, at(origin, v), v[3]);
  for (const n of M.npcs ?? []) {
    const e = spawnResident(dim, at(origin, n), NPC_JOBS[n[3]] ?? "armorer");
    if (e) {
      safe(() => e.addTag(`vtx_npc:${n[3]}`));
      safe(() => { e.nameTag = NPC_NAMES[n[3]] ?? n[3]; });
    }
  }
  for (const g of M.guards ?? []) {
    const id = GUARD_TYPES[g[3]];
    if (!id) continue;
    const e = safe(() => dim.spawnEntity(id, at(origin, g), { initialPersistence: true }));
    if (e) safe(() => e.addTag("vtx_guard"));
  }
}

// ---------------------------------------------------------------- isles + clouds / towns + ruins around explorers
const cells = { [RIFT]: new Set(), [ABYSS]: new Set(), [TIDE]: new Set(), [SCAR]: new Set() };
const cellsLoaded = {};
function loadCells(dimId) {
  if (cellsLoaded[dimId]) return;
  cellsLoaded[dimId] = true;
  const raw = safe(() => world.getDynamicProperty(`vtx:cells:${dimId}`));
  if (typeof raw === "string" && raw.length) for (const k of raw.split(";")) cells[dimId].add(k);
}
function saveCells(dimId) {
  let s = [...cells[dimId]].join(";");
  if (s.length > 30000) s = s.slice(s.length - 30000).replace(/^[^;]*;/, "");
  safe(() => world.setDynamicProperty(`vtx:cells:${dimId}`, s));
}
function seeded(cx, cz, salt) { return seededChunk(cx, cz, salt); }
function nearSite(dimId, from, to, margin = 14) {
  for (const s of REALM_SITES[dimId] ?? []) {
    const b = boxOf(s.struct, s.origin);
    if (from.x - margin <= b.to.x && to.x + margin >= b.from.x && from.z - margin <= b.to.z && to.z + margin >= b.from.z) return true;
  }
  return false;
}
const SALT = { [RIFT]: 1, [ABYSS]: 2, [TIDE]: 3, [SCAR]: 4 };
function pickWeighted(r, list) {
  const tot = list.reduce((a, b) => a + b[1], 0);
  let k = r() * tot;
  for (const e of list) { k -= e[1]; if (k <= 0) return e; }
  return list[0];
}
function planCell(dimId, cx, cz) {
  const L = LOOK[dimId];
  const r = seeded(cx, cz, SALT[dimId]);
  const out = [];
  if (L.scatter) {
    // terrain realms: up to two pieces per cell, one in each half so they never overlap
    const table = SCATTER2[L.scatter] ?? [];
    if (!table.length) return out;
    const n = r() < 0.75 ? (r() < 0.45 ? 2 : 1) : 0;
    for (let i = 0; i < n; i++) {
      const [name] = pickWeighted(r, table);
      const rot = META2[name] ? StructureRotation.None : ROTS[Math.floor(r() * 4)];
      const s = sizeOf(name, rot);
      const half = CELL / 2;
      // a piece wider than half a cell gets the whole cell to itself
      if (s[0] > half && i > 0) break;
      const wide = s[0] > half;
      const ox = wide ? cx * CELL + Math.floor(r() * Math.max(1, CELL - s[0]))
        : cx * CELL + i * half + Math.floor(r() * Math.max(1, half - s[0]));
      const oz = cz * CELL + Math.floor(r() * Math.max(1, CELL - s[2]));
      out.push({ struct: name, origin: V(ox, META2[name]?.oy ?? 40, oz), rot });
      if (wide) break;
    }
  } else {
    if (r() < 0.8) {
      const total = L.isleW.reduce((a, b) => a + b, 0);
      let k = r() * total, name = L.isles[0];
      for (let i = 0; i < L.isles.length; i++) { k -= L.isleW[i]; if (k <= 0) { name = L.isles[i]; break; } }
      const s = SIZES[name] ?? [40, 30, 40];
      const ox = cx * CELL + Math.floor(r() * Math.max(1, CELL - s[0]));
      const oz = cz * CELL + Math.floor(r() * Math.max(1, CELL - s[2]));
      const oy = 34 + Math.floor(r() * 70);
      out.push({ struct: name, origin: V(ox, oy, oz), rot: ROTS[Math.floor(r() * 4)] });
    }
    for (let i = 0; i < 2; i++) {
      if (r() < (i === 0 ? 0.6 : 0.3)) {
        const name = L.clouds[Math.floor(r() * L.clouds.length)];
        const s = SIZES[name] ?? [30, 10, 30];
        const ox = cx * CELL + Math.floor(r() * Math.max(1, CELL - s[0]));
        const oz = cz * CELL + Math.floor(r() * Math.max(1, CELL - s[2]));
        const oy = (i === 0 ? 118 : 150) + Math.floor(r() * 22);
        out.push({ struct: name, origin: V(ox, oy, oz), rot: ROTS[Math.floor(r() * 4)] });
      }
    }
  }
  return out.filter((p) => {
    const b = boxOf(p.struct, p.origin, p.rot);
    return !nearSite(dimId, b.from, b.to, L.scatter ? 24 : 14);
  });
}
const CELL_TAG = { [RIFT]: "r", [ABYSS]: "a", [TIDE]: "t", [SCAR]: "s" };
function scatter(p) {
  const dimId = p.dimension.id;
  if (!LOOK[dimId]) return;
  loadCells(dimId);
  const pcx = Math.floor(p.location.x / CELL), pcz = Math.floor(p.location.z / CELL);
  const todo = [];
  for (let dx = -RANGE; dx <= RANGE; dx++) {
    for (let dz = -RANGE; dz <= RANGE; dz++) {
      const k = `${pcx + dx},${pcz + dz}`;
      if (!cells[dimId].has(k)) todo.push([pcx + dx, pcz + dz, dx * dx + dz * dz]);
    }
  }
  todo.sort((a, b) => a[2] - b[2]);
  for (const [cx, cz] of todo.slice(0, 2)) {
    const k = `${cx},${cz}`;
    cells[dimId].add(k);
    saveCells(dimId);
    planCell(dimId, cx, cz).forEach((pl, i) => queue({ id: `c_${CELL_TAG[dimId]}_${k}_${i}`, dim: dimId, ...pl }));
  }
}

// ---------------------------------------------------------------- travel
// The keys raise permanent portals (portals.js). Stepping through one pushes the spot in front of it onto the
// player's return trail; the realm's own gateway (or its key used inside the realm) takes the newest entry for
// that realm back off, so the way out always leads back to the portal you came through.
const travelling = new Set();
/** every realm dimension (portals.js adds realms registered later) */
export const REALMS = new Set([RIFT, ABYSS, TIDE, SCAR]);
export function isTravelling(p) { return travelling.has(p.id); }

const TRAIL = "vtx:trail";   // [{ r: realm entered, d: dimension left, x, y, z: where you come back out, ry: facing }]
function trailOf(p) {
  const raw = safe(() => p.getDynamicProperty(TRAIL));
  const t = typeof raw === "string" ? safe(() => JSON.parse(raw)) : undefined;
  return Array.isArray(t) ? t : [];
}
function saveTrail(p, t) { safe(() => p.setDynamicProperty(TRAIL, JSON.stringify(t.slice(-8)))); }
/** a player enters `realm`; leaving it again brings them to `spot` in `fromDim`. Entering from outside every
 *  realm starts a fresh trail and also remembers the spot as home (vtx:return: falling out of the Rift) */
export function pushReturn(p, realm, fromDim, spot, yaw = 0) {
  const e = { r: realm, d: fromDim, x: +spot.x.toFixed(2), y: +spot.y.toFixed(2), z: +spot.z.toFixed(2), ry: Math.round(yaw) };
  const home = !REALMS.has(fromDim);
  const t = home ? [] : trailOf(p);
  t.push(e);
  saveTrail(p, t);
  if (home) safe(() => p.setDynamicProperty("vtx:return", JSON.stringify({ d: fromDim, x: e.x, y: e.y, z: e.z })));
}
/** the newest way back out of `realm` (taken off the trail together with anything after it) */
function popReturn(p, realm) {
  const t = trailOf(p);
  for (let i = t.length - 1; i >= 0; i--) {
    if (t[i].r !== realm) continue;
    saveTrail(p, t.slice(0, i));
    return t[i];
  }
  return undefined;
}
function returnPoint(p) {
  const raw = safe(() => p.getDynamicProperty("vtx:return"));
  if (typeof raw === "string") {
    const r = safe(() => JSON.parse(raw));
    if (r && typeof r.x === "number") return { dim: dimOf(r.d) ?? dimOf("minecraft:overworld"), loc: V(r.x, r.y, r.z), known: true };
  }
  const sp = safe(() => p.getSpawnPoint());
  if (sp) return { dim: sp.dimension, loc: V(sp.x + 0.5, sp.y, sp.z + 0.5), known: true };
  const w = safe(() => world.getDefaultSpawnLocation()) ?? V(0, 100, 0);
  return { dim: dimOf("minecraft:overworld"), loc: V(w.x + 0.5, w.y > 320 ? 200 : w.y, w.z + 0.5), known: w.y <= 320 };
}

function fade(p, col) {
  safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.35, holdTime: 0.5, fadeOutTime: 1.2 }, fadeColor: col }));
}
function safeLanding(p, secs = 20) {
  safe(() => p.addEffect("slow_falling", secs * 20, { amplifier: 0, showParticles: false }));
  safe(() => p.addEffect("resistance", 100, { amplifier: 4, showParticles: false }));
}

/** take a player to a realm landmark; holds them in place until the ground has been built.
 *  opts.sky: drop in from high above; opts.look: title / fade for a realm this module has no LOOK for */
export function sendToSite(p, site, opts = {}) {
  if (travelling.has(p.id)) return;
  travelling.add(p.id);
  const dim = dimOf(site.dim);
  if (!dim) { travelling.delete(p.id); return; }
  ensureSites(site.dim);
  const L = opts.look ?? LOOK[site.dim] ?? LOOK[RIFT];
  fade(p, L.fade);
  sound(p.dimension, "vorthanax.gateway_open", p.location, 2, 1.0);
  later(() => {
    if (!valid(p)) { travelling.delete(p.id); return; }
    const spot = opts.sky ? add(site.spot, V(0, 90, 0)) : site.spot;
    safeLanding(p, opts.sky ? 40 : 12);
    safe(() => p.teleport(spot, { dimension: dim, facingLocation: add(site.spot, V(0, 0, 12)) }));
    let t = 0;
    const id = system.runInterval(() => {
      t++;
      try {
        if (!valid(p)) { system.clearRun(id); travelling.delete(p.id); return; }
        if (t === 4) {
          safe(() => p.onScreenDisplay.setTitle(L.title, { subtitle: L.sub, fadeInDuration: 10, stayDuration: 60, fadeOutDuration: 20 }));
          if (L.loop) safe(() => p.playSound(L.loop, { volume: 0.8 }));
          else sound(dim, "vorthanax.realm_ambient", p.location, 1.2, 1.0);
          if (site.dim === TIDE) sound(dim, "vorthanax.tide_portal", p.location, 1.5, 1.0);
        }
        const below = safe(() => dim.getBlock(V(Math.floor(site.spot.x), Math.floor(site.spot.y) - 1, Math.floor(site.spot.z))));
        const solid = below && !below.isAir && !below.isLiquid;
        if ((solid && t >= 6) || t > 400) {   // (the title plays even when the landmark was already built)
          if (!solid) {
            // the landmark could not be built in time: leave a small platform so nobody falls
            for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
              safe(() => dim.getBlock(V(Math.floor(site.spot.x) + x, Math.floor(site.spot.y) - 1, Math.floor(site.spot.z) + z))?.setType(`${NS}:polished_voidstone`));
            }
          }
          system.clearRun(id);
          travelling.delete(p.id);
          return;
        }
        // hover over the spot while the landmark is built
        if (!opts.sky && p.location.y < site.spot.y - 1.5) safe(() => p.teleport(site.spot, { dimension: dim }));
      } catch (_) { system.clearRun(id); travelling.delete(p.id); }
    }, 1);
  }, 14);
}

/** leave the realm the player is in: back out through the portal they came in by (the Ember Abyss falls back
 *  to the Rift's arrival isle, the other realms to the saved home point / spawn) */
export function sendHome(p) {
  if (travelling.has(p.id)) return;
  const realm = safe(() => p.dimension.id);
  const back = popReturn(p, realm);
  const backDim = back && dimOf(back.d);
  if (!backDim && realm === ABYSS) { sendToSite(p, SITES.riftArrival); return; }
  travelling.add(p.id);
  const r = backDim ? { dim: backDim, loc: V(back.x, back.y, back.z), known: true } : returnPoint(p);
  fade(p, { red: 0.1, green: 0.05, blue: 0.15 });
  sound(p.dimension, "vorthanax.gateway_open", p.location, 2, 0.8);
  later(() => {
    travelling.delete(p.id);
    if (!valid(p) || !r.dim) return;
    if (!r.known) safeLanding(p, 40);
    else if (backDim) safe(() => p.addEffect("slow_falling", 40, { amplifier: 0, showParticles: false }));
    safe(() => p.teleport(r.loc, backDim ? { dimension: r.dim, rotation: { x: 0, y: back.ry ?? 0 } } : { dimension: r.dim }));
  }, 14);
}

/** a rift tears open in front of the player; everyone standing close travels together (to `toDim`'s arrival
 *  isle, or - with no `toDim` - out of the realm they are in, each back to their own portal) */
export function openRift(p, toDim) {
  const dim = p.dimension;
  const at = add(add(p.location, mul(dirFromYaw(safe(() => p.getRotation().y) ?? 0), 3)), V(0, 1.4, 0));
  const L = toDim ? LOOK[toDim] : LOOK[dim.id] ?? LOOK[RIFT];
  const going = toDim ? LOOK[toDim].title : "§7§lHOME";
  if (toDim) ensureSites(toDim);
  sound(dim, "vorthanax.gateway_open", at, 3, toDim === ABYSS ? 0.8 : 1.0);
  sound(dim, toDim === TIDE ? "vorthanax.tide_portal" : "vorthanax.portal", at, 3, 0.8);
  safe(() => p.onScreenDisplay.setActionBar(`§7The air tears open... ${going}`));
  let t = 0;
  const id = system.runInterval(() => {
    t++;
    try {
      if (t % 4 === 0) particle(dim, `${NS}:${L.fx}_small`, at);
      if (t % 2 === 0) particle(dim, `${NS}:${L.vortex}`, sub(at, V(0, 1.2, 0)));
      if (t === 20) shake(dim, at, 16, 0.25, 1.5);
      if (t >= 44) {
        system.clearRun(id);
        const party = (safe(() => dim.getPlayers({ location: at, maxDistance: 5 })) ?? []).filter((q) => valid(q));
        if (!party.some((q) => q.id === p.id) && valid(p)) party.push(p);
        for (const q of party) {
          if (toDim) {
            pushReturn(q, toDim, dim.id, q.location, safe(() => q.getRotation().y) ?? 0);
            sendToSite(q, ARRIVAL[toDim]);
          } else sendHome(q);
        }
      }
    } catch (_) { system.clearRun(id); }
  }, 1);
}

// Riftfruit grows on the Rift isles: eating one mends you and makes the fall between isles gentle.
world.afterEvents.itemCompleteUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== `${NS}:riftfruit`) return;
  const p = ev.source;
  if (!valid(p)) return;
  safe(() => p.addEffect("regeneration", 200, { amplifier: 1, showParticles: true }));
  safe(() => p.addEffect("slow_falling", 400, { amplifier: 0, showParticles: false }));
  safe(() => p.dimension.spawnParticle(`${NS}:rift_motes`, { x: p.location.x, y: p.location.y + 1, z: p.location.z }));
});

// ---------------------------------------------------------------- per-player realm upkeep
const lastLoop = new Map();
function realmTick() {
  const explorers = [];
  for (const p of world.getAllPlayers()) {
    if (!valid(p)) continue;
    const dim = p.dimension;
    const dimId = dim.id;
    if (!LOOK[dimId]) continue;
    const l = p.location;
    // falling out of the world
    if (l.y < 2 && !travelling.has(p.id)) {
      if (dimId === RIFT) {
        const r = returnPoint(p);
        travelling.add(p.id);
        safeLanding(p, 45);
        safe(() => p.teleport(V(l.x / 8 + r.loc.x, 300, l.z / 8 + r.loc.z), { dimension: dimOf("minecraft:overworld") }));
        later(() => travelling.delete(p.id), 20);
        safe(() => p.onScreenDisplay.setActionBar("§dYou fell through the Rift... back into the Overworld sky."));
      } else if (dimId === ABYSS) {
        sendToSite(p, SITES.riftArrival, { sky: true });
      } else {
        sendToSite(p, ARRIVAL[dimId], { sky: true });
      }
      continue;
    }
    // (the gateways back out are watched by portals.js)
    const now = system.currentTick;
    ensureSites(dimId, p);
    scatter(p);
    if (GROUND[dimId]) explorers.push(p);
    // ambience
    const L = LOOK[dimId];
    if (now % 10 === 0) particle(dim, `${NS}:${L.ambient}`, add(l, V(rand(-6, 6), rand(2, 7), rand(-6, 6))));
    if (L.loop) {
      if ((lastLoop.get(p.id) ?? -9999) < now - 236) { lastLoop.set(p.id, now); safe(() => p.playSound(L.loop, { volume: 0.7 })); }
    } else if (now % 600 === 0 && Math.random() < 0.6) sound(dim, "vorthanax.realm_ambient", add(l, V(rand(-8, 8), 4, rand(-8, 8))), 0.8, rand(0.85, 1.1));
    // the wastes: glow sludge burns
    if (dimId === SCAR && now % 10 === 0) {
      const under = safe(() => dim.getBlock(V(Math.floor(l.x), Math.floor(l.y - 0.4), Math.floor(l.z)))?.typeId);
      if (under === `${NS}:glow_sludge`) {
        safe(() => p.applyDamage(2, { cause: EntityDamageCause.magic }));
        safe(() => p.addEffect("poison", 60, { amplifier: 0 }));
        particle(dim, `${NS}:sludge_bubble`, l);
      }
    }
  }
  groundAround(explorers);
}

// keep the realms free of vanilla monsters (the guards our structures post, realm mobs from realm_spawns.js
// and boss summons are tagged and stay)
const KEEP_TAGS = ["vtx_guard", "vtx_resident", "vtx_realm_mob", "vtx_summon"];
world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  if (!valid(e) || ev.cause !== EntityInitializationCause.Spawned) return;
  const d = safe(() => e.dimension.id);
  if (!LOOK[d]) return;
  if (!NO_SPAWN.includes(e.typeId)) return;
  if (d === RIFT && e.typeId === "minecraft:enderman") return;
  system.run(() => {
    if (!valid(e) || KEEP_TAGS.some((t) => safe(() => e.hasTag(t)))) return;
    safe(() => e.remove());
  });
});

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { realmTick(); } catch (e) { } }, 5);
  system.runInterval(() => { try { pump(); } catch (e) { busy = false; } }, 10);
});
