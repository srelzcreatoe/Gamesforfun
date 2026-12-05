// Permanent key portals. Using a realm key outside its realm raises a vanilla-styled gateway a few blocks in front
// of the player: a 6 wide x 7 tall frame of the realm's own stone around a 4 x 5 sheet of its gateway block. It is
// built course by course (frame first, then the sheet from the bottom up) and stays for good: walking into it takes
// you to the realm's arrival site, and the realm's own gateway (or the key used inside the realm) brings you back out
// in front of the portal you came through (realm.js keeps that return trail). Keys are never used up.
//  * only air, grass, flowers, leaf litter, snow layers and the like are ever replaced; if the space ahead is not
//    clear the player is told to find an open spot;
//  * portals live in world dynamic properties (vtx:portal:<id>), so they survive reloads;
//  * breaking a frame block makes the gateway collapse, like a nether portal (the key raises a new one any time);
//  * registerRealmPortal({...}) adds a key: a future realm needs one call.
// Stable API only.
import { world, system } from "@minecraft/server";
import { NS, RIFT, ABYSS, TIDE, SCAR, V, safe, valid, particle, sound, shake } from "./lib.js";
import { ARRIVAL, REALMS, isTravelling, pushReturn, sendToSite, sendHome, openRift } from "./realm.js";

export const FRAME_W = 6, FRAME_H = 7;          // outer size; the gateway sheet inside is 4 x 5
/** blocks a portal may be built over (everything else stops it) */
export const REPLACEABLE = new Set([
  "air", "short_grass", "tall_grass", "short_dry_grass", "tall_dry_grass", "fern", "large_fern", "deadbush", "bush",
  "firefly_bush", "dandelion", "golden_dandelion", "poppy", "blue_orchid", "allium", "azure_bluet", "red_tulip",
  "orange_tulip", "white_tulip", "pink_tulip", "oxeye_daisy", "cornflower", "lily_of_the_valley", "wither_rose",
  "torchflower", "sunflower", "lilac", "rose_bush", "peony", "pink_petals", "wildflowers", "open_eyeblossom",
  "closed_eyeblossom", "cactus_flower", "leaf_litter", "snow_layer", "vine", "glow_lichen", "moss_carpet",
  "pale_moss_carpet", "nether_sprouts", "crimson_roots", "warped_roots", "structure_void",
  // older ids some worlds still report
  "tallgrass", "yellow_flower", "red_flower", "double_plant",
].map((n) => `minecraft:${n}`));

// ---------------------------------------------------------------- registry
const DEFS = new Map();          // key item -> portal definition
const GATES = new Set();         // every registered gateway block
/**
 * Register a realm key.
 * @param {{ key: string, realm: string, gate: string, frame: string, base?: string, corner?: string, crown?: string,
 *   accent?: string, name: string, realmName: string, color?: string, site?: { dim: string, spot: any },
 *   look?: any, buildIn?: string[], refuse?: string, fx: { small: string, vortex: string }, sound?: string }} def
 *  key: the key item; realm: the dimension it leads to; gate: the gateway block that fills the frame;
 *  frame/base/corner/crown/accent: frame blocks (sides / bottom row / corners / middle of the top row / scattered
 *  over the sides); site: where travellers land (default: the realm's arrival site); look: title + fade for a realm
 *  realm.js has no look for; buildIn: the only dimensions the key builds in (default: anywhere but its own realm);
 *  refuse: told when used anywhere else; fx: particles; sound: played as the sheet fills.
 */
export function registerRealmPortal(def) {
  const d = { base: def.frame, corner: def.frame, crown: def.frame, color: "§f", sound: "vorthanax.portal", ...def };
  d.site = def.site ?? ARRIVAL[def.realm];
  DEFS.set(d.key, d);
  GATES.add(d.gate);
  REALMS.add(d.realm);
  return d;
}
export function portalDefs() { return [...DEFS.values()]; }

// ---------------------------------------------------------------- the four keys
registerRealmPortal({
  key: `${NS}:rift_key`, realm: RIFT, gate: `${NS}:rift_portal`, name: "Rift Gateway", realmName: "the Shattered Rift",
  color: "§d", frame: `${NS}:voidstone_bricks`, base: `${NS}:polished_voidstone`, corner: `${NS}:chiseled_voidstone`,
  crown: `${NS}:rift_crystal_block`, fx: { small: `${NS}:rift_small`, vortex: `${NS}:vortex` }, sound: "vorthanax.portal",
});
registerRealmPortal({
  key: `${NS}:cinder_key`, realm: ABYSS, gate: `${NS}:cinder_portal`, name: "Cinder Gateway", realmName: "the Ember Abyss",
  color: "§6", frame: `${NS}:cinder_bricks`, base: `${NS}:cinder_stone`, corner: `${NS}:molten_crust`,
  crown: `${NS}:ember_crystal_block`, fx: { small: `${NS}:ember_rift_small`, vortex: `${NS}:ember_vortex` },
  sound: "vorthanax.portal", buildIn: [RIFT],
  refuse: "§6The Cinder Key only burns inside the §lShattered Rift§r§6. Raise its gateway there: it opens onto the Ember Abyss.",
});
registerRealmPortal({
  key: `${NS}:tide_key`, realm: TIDE, gate: `${NS}:tide_portal`, name: "Tide Gateway", realmName: "the Tidewake Sea",
  color: "§b", frame: `${NS}:reef_bricks`, base: `${NS}:reef_stone`, corner: `${NS}:reef_stone_glow`,
  crown: `${NS}:reef_stone_glow`, fx: { small: `${NS}:tide_rift_small`, vortex: `${NS}:tide_vortex` }, sound: "vorthanax.tide_portal",
});
registerRealmPortal({
  key: `${NS}:scar_key`, realm: SCAR, gate: `${NS}:glowscar_portal`, name: "Glowscar Gateway", realmName: "the Glowscar Wastes",
  color: "§a", frame: `${NS}:scarstone_bricks`, accent: `${NS}:cracked_scarstone_bricks`, base: `${NS}:scarstone`,
  corner: `${NS}:rust_plating`, crown: `${NS}:fission_crystal`, fx: { small: `${NS}:scar_rift_small`, vortex: `${NS}:scar_vortex` },
  sound: "vorthanax.portal",
});

// ---------------------------------------------------------------- geometry
// A portal record: { id, k: key, d: dimension, x, y, z: frame corner (lowest lateral end, bottom row),
//   ax: "x" | "z" (the axis the frame spans), f: +1 / -1 (the side the builder stood on), fy: the builder's feet y }
function cellPos(P, i, j) { return P.ax === "x" ? V(P.x + i, P.y + j, P.z) : V(P.x, P.y + j, P.z + i); }
function cellKind(i, j) {
  const edgeX = i === 0 || i === FRAME_W - 1, edgeY = j === 0 || j === FRAME_H - 1;
  if (edgeX && edgeY) return "corner";
  if (j === 0) return "base";
  if (j === FRAME_H - 1) return i === 2 || i === 3 ? "crown" : "frame";
  if (edgeX) return "frame";
  return "gate";
}
function blockFor(def, i, j) {
  const k = cellKind(i, j);
  if (k === "gate") return def.gate;
  if (k === "frame" && def.accent && (i * 7 + j * 3) % 5 === 0) return def.accent;
  return def[k];
}
function centerOf(P) { return add3(cellPos(P, 0, 0), P.ax === "x" ? V(3, 3.5, 0.5) : V(0.5, 3.5, 3)); }
function add3(a, b) { return V(a.x + b.x, a.y + b.y, a.z + b.z); }
/** where a traveller comes back out: two blocks in front of the sheet, on the builder's side, facing away */
export function frontOf(P) {
  const c = centerOf(P);
  return P.ax === "x" ? V(c.x, P.fy, P.z + 0.5 + 2 * P.f) : V(P.x + 0.5 + 2 * P.f, P.fy, c.z);
}
export function frontYaw(P) { return P.ax === "x" ? (P.f > 0 ? 0 : 180) : (P.f > 0 ? -90 : 90); }
function inGate(P, b) {
  if (b.y < P.y + 1 || b.y > P.y + FRAME_H - 2) return false;
  if (P.ax === "x") return b.z === P.z && b.x >= P.x + 1 && b.x <= P.x + FRAME_W - 2;
  return b.x === P.x && b.z >= P.z + 1 && b.z <= P.z + FRAME_W - 2;
}
function replaceable(block) { return !!block && (block.isAir || REPLACEABLE.has(block.typeId)); }

// ---------------------------------------------------------------- persistence
const PREFIX = "vtx:portal:";
const portals = new Map();       // id -> record
let loaded = false;
function load() {
  if (loaded) return;
  loaded = true;
  for (const k of safe(() => world.getDynamicPropertyIds()) ?? []) {
    if (!k.startsWith(PREFIX)) continue;
    const raw = safe(() => world.getDynamicProperty(k));
    const P = typeof raw === "string" ? safe(() => JSON.parse(raw)) : undefined;
    if (P && typeof P.x === "number" && P.k && P.d) portals.set(P.id, P);
  }
}
function save(P) {
  if (P.id === undefined) {
    const n = (safe(() => world.getDynamicProperty("vtx:portal_next")) ?? 1);
    P.id = typeof n === "number" ? n : 1;
    safe(() => world.setDynamicProperty("vtx:portal_next", P.id + 1));
  }
  portals.set(P.id, P);
  safe(() => world.setDynamicProperty(PREFIX + P.id, JSON.stringify(P)));
  return P;
}
function forget(P) {
  portals.delete(P.id);
  safe(() => world.setDynamicProperty(PREFIX + P.id, undefined));
}
/** every portal standing (for the codex, the sims and later modules) */
export function allPortals() { load(); return [...portals.values()]; }
function portalAt(dimId, b) {
  for (const P of portals.values()) if (P.d === dimId && inGate(P, b)) return P;
  return undefined;
}

// ---------------------------------------------------------------- building
const building = new Map();      // portal id -> builder id
/** the first clear 6 x 7 spot in front of the player (2-5 blocks ahead, a block up or down, a block either side) */
function findSpot(p) {
  const dim = p.dimension;
  const l = p.location;
  const yaw = safe(() => p.getRotation().y) ?? 0;
  const dx = -Math.sin((yaw * Math.PI) / 180), dz = Math.cos((yaw * Math.PI) / 180);
  const ax = Math.abs(dx) > Math.abs(dz) ? "z" : "x";          // the frame spans across the way the player looks
  const s = ax === "x" ? Math.sign(dz) || 1 : Math.sign(dx) || 1;
  const bx = Math.floor(l.x), by = Math.floor(l.y + 0.01), bz = Math.floor(l.z);
  const hr = safe(() => dim.heightRange) ?? { min: -64, max: 320 };
  for (const d of [3, 4, 2, 5]) {
    for (const dy of [0, 1, -1]) {
      for (const shift of [0, 1, -1]) {
        const y = by + dy;
        if (y < hr.min || y + FRAME_H > hr.max) continue;
        const P = ax === "x" ? { x: bx - 3 + shift, y, z: bz + s * d, ax, f: -s } : { x: bx + s * d, y, z: bz - 3 + shift, ax, f: -s };
        let ok = true;
        for (let i = 0; ok && i < FRAME_W; i++) {
          for (let j = 0; ok && j < FRAME_H; j++) ok = replaceable(safe(() => dim.getBlock(cellPos(P, i, j))));
        }
        if (ok) return P;
      }
    }
  }
  return undefined;
}
/** the build order: bottom row, the two sides course by course, the top row, then the sheet from the bottom up */
function courses() {
  const out = [];
  const row = (j, from, to) => { const c = []; for (let i = from; i <= to; i++) c.push([i, j]); return c; };
  out.push(row(0, 0, FRAME_W - 1));
  for (let j = 1; j < FRAME_H - 1; j++) out.push([[0, j], [FRAME_W - 1, j]]);
  out.push(row(FRAME_H - 1, 0, FRAME_W - 1));
  for (let j = 1; j < FRAME_H - 1; j++) out.push(row(j, 1, FRAME_W - 2));
  return out;
}
const COURSES = courses();
const FRAME_COURSES = FRAME_H;   // the first 7 courses are frame, the last 5 the sheet

/** raise (or mend) a portal course by course; cells already right are skipped, cells blocked meanwhile are left */
function raise(P, def, p, mending = false) {
  const dim = safe(() => world.getDimension(P.d));
  if (!dim) return;
  building.set(P.id, p.id);
  const c = centerOf(P);
  let step = 0, t = 0;
  const id = system.runInterval(() => {
    try {
      t++;
      if (step < COURSES.length && t % 3 !== 0) return;
      if (step === FRAME_COURSES && t < FRAME_COURSES * 3 + 8) return;   // a breath before the sheet fills
      if (step < COURSES.length) {
        const course = COURSES[step];
        for (const [i, j] of course) {
          const at = cellPos(P, i, j);
          const want = blockFor(def, i, j);
          const b = safe(() => dim.getBlock(at));
          if (!b || b.typeId === want || !replaceable(b)) continue;
          safe(() => b.setType(want));
          const mid = V(at.x + 0.5, at.y + 0.5, at.z + 0.5);
          if (step < FRAME_COURSES) particle(dim, `${NS}:dust`, mid);
          else particle(dim, def.fx.small, mid);
        }
        if (step < FRAME_COURSES) sound(dim, "block.end_portal_frame.fill", c, 1.2, 0.8 + step * 0.08);
        else {
          if (step === FRAME_COURSES) sound(dim, def.sound, c, 2.5, 0.9);
          particle(dim, def.fx.vortex, c);
        }
        step++;
        return;
      }
      // done
      system.clearRun(id);
      building.delete(P.id);
      sound(dim, "block.end_portal.spawn", c, 2, 1.0);
      sound(dim, "vorthanax.gateway_open", c, 2.5, 1.0);
      particle(dim, def.fx.vortex, c);
      particle(dim, `${NS}:dust_ring`, V(c.x, P.y + 1, c.z));
      shake(dim, c, 16, 0.2, 1.0);
      if (valid(p)) {
        safe(() => p.sendMessage(mending
          ? `${def.color}The ${def.name} is whole again.`
          : `${def.color}A ${def.name} stands. §7Step through it to reach ${def.realmName}; it stays open for good.`));
      }
    } catch (_) { system.clearRun(id); building.delete(P.id); }
  }, 1);
}
/** the cells of a standing portal that are missing (frame broken, sheet gone) */
function missing(P, def, dim) {
  const out = [];
  for (let i = 0; i < FRAME_W; i++) {
    for (let j = 0; j < FRAME_H; j++) {
      const b = safe(() => dim.getBlock(cellPos(P, i, j)));
      if (!b) return [];                                    // not loaded: nothing to say
      const ok = b.typeId === blockFor(def, i, j) || (cellKind(i, j) === "frame" && (b.typeId === def.frame || b.typeId === def.accent));
      if (!ok) out.push([i, j, b]);
    }
  }
  return out;
}

const NO_ROOM = "§7There is no room for a gateway here. §fFind an open spot§7 (6 wide, 7 tall, flowers and grass are fine) and use the key again.";
function useKey(p, def) {
  if (!valid(p)) return;
  const dim = p.dimension;
  const here = dim.id;
  if (here === def.realm) { openRift(p); return; }          // inside its realm the key leads back out
  if (def.buildIn && !def.buildIn.includes(here)) {
    safe(() => p.sendMessage(def.refuse ?? `§7The key stays cold here.`));
    sound(dim, "random.pop", p.location, 0.6, 0.6);
    return;
  }
  load();
  for (const [, who] of building) if (who === p.id) return;   // one build at a time
  // a gateway of this key already stands close by: mend it, or point at it
  let near;
  for (const P of portals.values()) {
    if (P.d !== here || P.k !== def.key) continue;
    const c = centerOf(P);
    if (Math.hypot(c.x - p.location.x, c.z - p.location.z) <= 12 && Math.abs(c.y - p.location.y) <= 12) { near = P; break; }
  }
  if (near) {
    if (building.has(near.id)) return;
    if (missing(near, def, dim).length) raise(near, def, p, true);
    else safe(() => p.sendMessage(`${def.color}A ${def.name} already stands here. §7Step through it.`));
    return;
  }
  const spot = findSpot(p);
  if (!spot) {
    safe(() => p.sendMessage(NO_ROOM));
    sound(dim, "random.pop", p.location, 0.6, 0.6);
    return;
  }
  const P = save({ ...spot, k: def.key, d: here, fy: Math.floor(p.location.y + 0.01) });
  safe(() => p.onScreenDisplay.setActionBar(`${def.color}The key hums... a ${def.name} rises.`));
  raise(P, def, p);
}

const keyCool = new Map();
world.afterEvents.itemUse.subscribe((ev) => {
  const def = DEFS.get(ev.itemStack?.typeId);
  if (!def) return;
  const p = ev.source;
  if (!valid(p)) return;
  const now = system.currentTick;
  if ((keyCool.get(p.id) ?? -999) > now - 40) return;
  keyCool.set(p.id, now);
  system.run(() => useKey(p, def));
});

// ---------------------------------------------------------------- walking through
const cool = new Map();
function enter(p, P) {
  const def = DEFS.get(P.k);
  if (!def) return;
  pushReturn(p, def.realm, P.d, frontOf(P), frontYaw(P));
  sendToSite(p, def.site, def.look ? { look: def.look } : {});
}
function gateTick() {
  const now = system.currentTick;
  for (const p of world.getAllPlayers()) {
    if (!valid(p) || isTravelling(p)) continue;
    if ((cool.get(p.id) ?? -999) > now - 60) continue;
    const dim = p.dimension;
    const l = p.location;
    const feet = V(Math.floor(l.x), Math.floor(l.y), Math.floor(l.z));
    const head = V(feet.x, feet.y + 1, feet.z);
    let hit;
    for (const b of [feet, head]) {
      const id = safe(() => dim.getBlock(b)?.typeId);
      if (id && GATES.has(id)) { hit = b; break; }
    }
    if (!hit) continue;
    const P = portalAt(dim.id, hit);
    if (P) { cool.set(p.id, now); enter(p, P); continue; }
    // any other gateway inside a realm (the arrival gateways) leads back out
    if (REALMS.has(dim.id)) { cool.set(p.id, now); sendHome(p); }
  }
}
/** a swirl at portals near players; a broken frame brings the sheet down */
function upkeep() {
  const near = new Map();   // dim -> player locations
  for (const p of world.getAllPlayers()) {
    if (!valid(p)) continue;
    const d = p.dimension.id;
    if (!near.has(d)) near.set(d, []);
    near.get(d).push(p.location);
  }
  for (const P of [...portals.values()]) {
    const ls = near.get(P.d);
    if (!ls || building.has(P.id)) continue;
    const c = centerOf(P);
    const closest = Math.min(...ls.map((l) => Math.hypot(l.x - c.x, l.y - c.y, l.z - c.z)));
    if (closest > 48) continue;
    const def = DEFS.get(P.k);
    const dim = safe(() => world.getDimension(P.d));
    if (!def || !dim) continue;
    if (closest < 24) {
      particle(dim, def.fx.small, V(c.x + (Math.random() - 0.5) * 3, c.y + (Math.random() - 0.5) * 4, c.z + (Math.random() - 0.5) * 3));
      if (Math.random() < 0.15) sound(dim, "vorthanax.portal_ambient", c, 0.6, 0.9 + Math.random() * 0.2);
    }
    // a frame block knocked out (mined, blown up) -> the sheet collapses, like a nether portal
    let broken = false;
    for (let i = 0; !broken && i < FRAME_W; i++) {
      for (let j = 0; !broken && j < FRAME_H; j++) {
        if (cellKind(i, j) === "gate") continue;
        const b = safe(() => dim.getBlock(cellPos(P, i, j)));
        broken = !!b && replaceable(b);
      }
    }
    if (!broken) continue;
    for (let i = 1; i < FRAME_W - 1; i++) {
      for (let j = 1; j < FRAME_H - 1; j++) {
        const b = safe(() => dim.getBlock(cellPos(P, i, j)));
        if (b && b.typeId === def.gate) safe(() => b.setType("minecraft:air"));
      }
    }
    particle(dim, def.fx.vortex, c);
    sound(dim, "random.glass", c, 1.5, 0.7);
    forget(P);
  }
}

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { load(); gateTick(); } catch (_) { } }, 4);
  system.runInterval(() => { try { upkeep(); } catch (_) { } }, 20);
});
