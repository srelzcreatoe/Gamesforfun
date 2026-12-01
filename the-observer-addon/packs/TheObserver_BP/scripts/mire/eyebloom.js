// @ts-check
// The Eyebloom (1.5.1; the Rift's since 1.7.0): a plant three blocks tall — a black-green stalk with drooping,
// red-veined leaves, and for a flower a single eye in a halo of dark petals. The eye is never still (its texture is a
// flipbook: it looks about, it blinks, its pupil widens). And here:
//   * its eye follows you, every step: its head turns to any of 16 headings and tilts up or down to you (1.7.0; before,
//     it only turned in quarter turns, and only while you were not looking at it);
//   * stare at one from close by and it shuts its eye, and opens it again once you look away;
//   * they weep: dark red drops fall from the eye, and red spores drift up from it;
//   * break any part of one and the whole plant comes down, and its flower leaves an Eyebloom behind (1.8.0; and, half
//     the time, a spider eye): put it down on earth, grass or moss with three blocks of room (it goes down as a stalk)
//     and the whole plant stands again — anywhere, at home too, where it goes on watching (where they were planted is
//     kept: wmire:eyeblooms_planted).
// They grow in the Rift now (tools/rift_world.py puts them in its ground and its gardens); the Mire grows no new ones,
// but those already grown there still watch. A block can only be turned in quarter turns, so the turning is done in
// its model: tools/eyebloom_aim.py, states wmire:aimed (false = as placed), wmire:aim (a heading) and wmire:tilt.
import { system, world, BlockVolume, GameMode, ItemStack } from "@minecraft/server";
import { PARTICLES, ITEMS } from "../core/constants.js";
import { V, safe, emit, allPlayers, DEBUG } from "../core/util.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Dimension} Dimension */
/** @typedef {{x:number,y:number,z:number}} Vec */

export const HEAD = "wmire:eyebloom";
export const STALK = "wmire:eyebloom_stalk";
const PARTS = new Set([HEAD, STALK]);
/** Its own state (not one of the vanilla states the typings know). */
const SHUT = /** @type {any} */ ("wmire:shut");

/** Break one part and the rest of that plant comes down with it. @param {Dimension} dim @param {Vec} l */
export function fell(dim, l) {
  unplant(dim.id, l);
  let n = 0;
  for (const dir of [1, -1]) {
    for (let k = 1; k <= 2; k++) {
      const y = l.y + dir * k;
      const b = safe(() => dim.getBlock({ x: l.x, y, z: l.z }));
      if (!b || !PARTS.has(b.typeId)) break;
      if (safe(() => dim.runCommand(`setblock ${l.x} ${y} ${l.z} air destroy`))) n++;
    }
  }
  emit("eyebloom", { what: "fell", n, x: l.x, y: l.y, z: l.z });
  return n;
}

const component = {
  /** @param {import("@minecraft/server").BlockComponentPlayerBreakEvent} ev */
  onPlayerBreak(ev) {
    const l = ev.block.location;
    const dim = ev.dimension;
    system.run(() => fell(dim, { x: l.x, y: l.y, z: l.z }));
  },
};

system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
  blockComponentRegistry.registerCustomComponent("wmire:eyebloom", component);
});

// ---------------------------------------------------------------- the Eyebloom you carry (1.8.0)
/** What a stalk will stand on (as its block's placement filter: tools/eyebloom_item.py). */
const GROUND = new Set(["wmire:mire_moss", "wmire:mire_soil", "wmire:mire_silt", "wmire:bone_root", "minecraft:grass_block", "minecraft:dirt",
  "minecraft:coarse_dirt", "minecraft:podzol", "minecraft:mud", "minecraft:moss_block", "minecraft:mycelium", "minecraft:dirt_with_roots",
  "minecraft:farmland", "observer:rift_moss", "goatwalker:stellar_grass", "goatwalker:stellar_dirt", "goatwalker:stellar_soil",
  "goatwalker:ashen_podzol", "shaftbreaker:hollow_soil", "shaftbreaker:bloodmoss"]);
/** What may stand where it is planted (it takes the place of grass and the like). */
const ROOM = /^minecraft:(air|short_grass|tall_grass|fern|large_fern|dead_bush|snow_layer)$/;
const PLANTED = "wmire:eyeblooms_planted";
/** Where Eyeblooms were planted (the foot of each stalk). @returns {{d:string, x:number, y:number, z:number}[]} */
export function planted() {
  try {
    const v = world.getDynamicProperty(PLANTED);
    return typeof v === "string" ? JSON.parse(v) : [];
  } catch {
    return [];
  }
}
/** @param {{d:string, x:number, y:number, z:number}[]} list */
const savePlanted = (list) => safe(() => world.setDynamicProperty(PLANTED, JSON.stringify(list.slice(-128))));
/** One planted there is gone. @param {string} d @param {Vec} l */
function unplant(d, l) {
  const list = planted();
  const keep = list.filter((q) => !(q.d === d && q.x === l.x && q.z === l.z && Math.abs(q.y - l.y) <= 2));
  if (keep.length !== list.length) savePlanted(keep);
}

/**
 * An Eyebloom put down: it went down as a stalk on the ground (the item places one, as the game places a block, on earth,
 * grass or moss only); the rest of the plant grows from it at once. Without room for all three blocks, the stalk comes
 * back up and the Eyebloom is given back. Says how it went.
 * @param {Player} p @param {import("@minecraft/server").Block} stalk
 */
export function grow(p, stalk) {
  const dim = stalk.dimension;
  const at = stalk.location;
  const ground = safe(() => dim.getBlock({ x: at.x, y: at.y - 1, z: at.z }));
  if (!ground || !GROUND.has(ground.typeId)) return "ground";
  for (let k = 1; k <= 2; k++) {
    const b = safe(() => dim.getBlock({ x: at.x, y: at.y + k, z: at.z }));
    if (!b || !ROOM.test(b.typeId)) {
      safe(() => dim.setBlockType(at, "minecraft:air"));
      if (safe(() => p.getGameMode(), GameMode.Survival) !== GameMode.Creative) {
        safe(() => p.getComponent("minecraft:inventory")?.container?.addItem(new ItemStack(ITEMS.eyebloom, 1)));
      }
      return "room";
    }
  }
  if (!safe(() => (world.structureManager.place("wmire:eyebloom", dim, at), true), false)) return "place";
  const head = safe(() => dim.getBlock({ x: at.x, y: at.y + 2, z: at.z }));
  if (head?.typeId !== HEAD) return "place";
  const list = planted().filter((q) => !(q.d === dim.id && q.x === at.x && q.z === at.z));
  list.push({ d: dim.id, x: at.x, y: at.y, z: at.z });
  savePlanted(list);
  safe(() => dim.playSound("dig.grass", { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 }, { volume: 1, pitch: 0.7 }));
  safe(() => dim.spawnParticle(PARTICLES.eyeSpore, { x: at.x + 0.5, y: at.y + 2.5, z: at.z + 0.5 }));
  emit("eyebloom", { what: "planted", player: p.name, d: dim.id, ...at });
  return "ok";
}

world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  const b = ev.block;
  if (safe(() => b.typeId) !== STALK) return;
  // (only a stalk on the ground: one put on top of another is part of a plant being built by hand)
  if (safe(() => b.below()?.typeId) === STALK) return;
  const r = grow(ev.player, b);
  if (r !== "ok") emit("eyebloom", { what: "plant_refused", why: r, player: ev.player.name });
});

/** Is this player near one planted somewhere else (they are watched there too)? @param {Player} p */
function nearPlanted(p) {
  const l = p.location;
  return planted().some((q) => q.d === p.dimension.id && Math.abs(q.x - l.x) < REACH + 6 && Math.abs(q.z - l.z) < REACH + 6 && Math.abs(q.y - l.y) < 24);
}

/** Its states (its own, not ones the typings know). */
const AIMED = /** @type {any} */ ("wmire:aimed");
const AIM = /** @type {any} */ ("wmire:aim");
const TILT = /** @type {any} */ ("wmire:tilt");
const HEADINGS = 16;
const REACH = 26;

/** The heading (0-15) and tilt (0 level, 1 up, 2 down) that look from an eye at a point. @param {Vec} c @param {Vec} at */
export function aimAt(c, at) {
  const dx = at.x - c.x, dy = at.y - c.y, dz = at.z - c.z;
  // heading k looks k*22.5 degrees clockwise from north (seen from above): north, east at 4, south at 8, west at 12
  const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const aim = (Math.round(deg / (360 / HEADINGS)) % HEADINGS + HEADINGS) % HEADINGS;
  const pitch = (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
  return { aim, tilt: pitch > 20 ? 1 : pitch < -20 ? 2 : 0 };
}

/**
 * The eyes near players, found once a second, turned every few ticks.
 * @type {Map<string, {dim: Dimension, x: number, y: number, z: number, seen: number, aim: number, tilt: number, shut: boolean}>}
 */
const heads = new Map();
/** Who is where they watch (the Mire or the Rift), by id; refreshed once a second. @type {Set<string>} */
const watched = new Set();
/** How long each eye has been stared at, and until when it stays shut. @type {Map<string, {stare: number, until: number}>} */
const stares = new Map();

/**
 * Every second: the eyeblooms within reach of each player in the Mire or the Rift (or anywhere, in tests) are found
 * for tracking, and they weep. @param {(p: Player) => boolean} inZone
 */
export function tick(inZone) {
  watched.clear();
  if (DEBUG.eyes === "never") return heads.clear();
  const t = system.currentTick;
  for (const p of allPlayers()) {
    if ((p.dimension.id !== "minecraft:overworld" && p.dimension.id !== "observer:rift") || (DEBUG.eyes !== "always" && !inZone(p) && !nearPlanted(p))) continue;
    watched.add(p.id);
    const dim = p.dimension;
    const l = p.location;
    const found = safe(() => dim.getBlocks(new BlockVolume({ x: l.x - REACH, y: l.y - 10, z: l.z - REACH }, { x: l.x + REACH, y: l.y + 12, z: l.z + REACH }), { includeTypes: [HEAD] }, true));
    if (!found) continue;
    let n = 0;
    for (const loc of found.getBlockLocationIterator()) {
      if (++n > 64) break;
      const key = `${dim.id}|${loc.x},${loc.y},${loc.z}`;
      const h = heads.get(key);
      if (h) h.seen = t;
      else heads.set(key, { dim, x: loc.x, y: loc.y, z: loc.z, seen: t, aim: -1, tilt: -1, shut: false });
      const c = { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 };
      // it weeps
      if (Math.random() < 0.3) safe(() => dim.spawnParticle(PARTICLES.eyeSpore, c));
      if (Math.random() < 0.2) safe(() => dim.spawnParticle(PARTICLES.eyeDrip, c));
    }
  }
  for (const [k, h] of heads) if (h.seen < t - 60) heads.delete(k);
  for (const [k, s] of stares) if (!heads.has(k)) stares.delete(k);
}

let turnedSince = 0, shutSince = 0, lastSay = 0;

/** Every 3 ticks: each eye looks at the nearest player it watches; stared at from close by, it shuts. */
export function track() {
  if (!heads.size || !watched.size) return;
  const t = system.currentTick;
  const players = allPlayers().filter((p) => watched.has(p.id));
  const near = players.map((p) => ({ p, dim: p.dimension.id, eye: p.getHeadLocation(), view: p.getViewDirection() }));
  for (const [key, h] of heads) {
    const c = { x: h.x + 0.5, y: h.y + 0.5, z: h.z + 0.5 };
    let best = null, bd = REACH + 4;
    for (const q of near) {
      if (q.dim !== h.dim.id) continue;
      const d = V.dist(c, q.eye);
      if (d < bd) (best = q), (bd = d);
    }
    if (!best) continue;
    // stared at from close by (a second and a half, near enough to touch): it shuts its eye; look away and it opens
    const st = stares.get(key) ?? { stare: 0, until: 0 };
    if (bd < 6 && V.angle(best.view, V.sub(c, best.eye)) < 10) st.stare += 3;
    else st.stare = Math.max(0, st.stare - 6);
    if (st.stare >= 30) st.until = t + 30;
    stares.set(key, st);
    const shut = st.until > t;
    const { aim, tilt } = aimAt(c, best.eye);
    if (aim === h.aim && tilt === h.tilt && shut === h.shut) continue;
    const b = safe(() => h.dim.getBlock({ x: h.x, y: h.y, z: h.z }));
    if (!b) continue;
    if (b.typeId !== HEAD) {
      heads.delete(key);
      continue;
    }
    const ok = safe(() => {
      b.setPermutation(b.permutation.withState(AIMED, true).withState(AIM, aim).withState(TILT, tilt).withState(SHUT, shut));
      return true;
    });
    if (!ok) continue;
    if (aim !== h.aim || tilt !== h.tilt) turnedSince++;
    if (shut && !h.shut) shutSince++;
    Object.assign(h, { aim, tilt, shut });
  }
  if ((turnedSince || shutSince) && t - lastSay >= 20) {
    emit("eyebloom", { what: "look", turned: turnedSince, shut: shutSince, n: heads.size });
    turnedSince = shutSince = 0;
    lastSay = t;
  }
}
