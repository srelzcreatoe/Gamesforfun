// Realm mob spawner. Realm modules register the creatures that live in a realm and this module keeps a balanced
// number of them around the players there:
//   registerRealmMob({ dim, typeId, weight, group: [min, max], cap, minDist, maxDist, surface, night })
//   registerSafeZone(dim, center, radius)      (towns, outposts: nothing spawns inside)
// Every LIMITS.interval ticks each player in a realm with registered mobs gets one spawn attempt: a mob is picked by
// weight (night-only mobs only while the clock reads night, each type under its own cap), then a spot between
// minDist and maxDist from the player - on solid ground with two free blocks above for `surface` mobs, in open air
// or water near the player's height otherwise - that is no closer than minDist to any player and outside every
// boss arena and safe zone. A player with LIMITS.perPlayer realm mobs near them, or a realm holding LIMITS.perDim,
// gets none. Spawned mobs are tagged vtx_realm_mob (realm.js and the arena guard know the tag); ones left more than
// LIMITS.despawn blocks from every player are cleared. setRealmSpawnLimits(o, dim) tunes one realm (realm4.js
// registers the Tidewake Sea's and the Glowscar Wastes' creatures).
import { world, system } from "@minecraft/server";
import { safe, valid } from "./lib.js";
import { inArena } from "./arena_guard.js";

export const TAG = "vtx_realm_mob";
export const LIMITS = { perPlayer: 8, perDim: 40, interval: 80, despawn: 128, playerRadius: 48 };
const DIM_LIMITS = {};   // per-realm overrides: perPlayer, perDim and chance (of each attempt going ahead)
const MOBS = [];     // registered mob entries
const SAFE = [];     // { dim, center, radius }

/** a creature of a realm. weight: relative chance; group: how many come together; cap: most of this type alive in
 *  the realm at once; minDist / maxDist: how far from the player; surface: on the ground (else in air / water);
 *  night: only while the clock reads night */
export function registerRealmMob({ dim, typeId, weight = 10, group = [1, 1], cap = 8, minDist = 24, maxDist = 48, surface = true, night = false, water = false }) {
  const m = { dim, typeId, weight: Math.max(0, weight), group: [Math.max(1, group[0]), Math.max(group[0], group[1] ?? group[0])],
    cap, minDist, maxDist: Math.max(minDist + 1, maxDist), surface, night, water };
  MOBS.push(m);
  return m;
}
/** nothing spawns within `radius` blocks of `center` in `dim` */
export function registerSafeZone(dim, center, radius) {
  const z = { dim, center: { x: center.x, y: center.y ?? 0, z: center.z }, radius };
  SAFE.push(z);
  return z;
}
/** with `dim`, the limits apply to that realm only (and may add `chance`: 0..1 per attempt) */
export function setRealmSpawnLimits(o, dim) {
  if (dim) DIM_LIMITS[dim] = { ...(DIM_LIMITS[dim] ?? {}), ...o };
  else Object.assign(LIMITS, o);
}
export function realmMobs() { return MOBS.slice(); }
/** drop the registrations of one realm (or all): a test can then register its own mobs there */
export function clearRealmMobs(dim) {
  for (let i = MOBS.length - 1; i >= 0; i--) if (!dim || MOBS[i].dim === dim) MOBS.splice(i, 1);
}
export function inSafeZone(dimId, loc) {
  return SAFE.some((z) => z.dim === dimId && Math.hypot(loc.x - z.center.x, loc.z - z.center.z) <= z.radius);
}
function isNight() {
  const t = safe(() => world.getTimeOfDay());
  return typeof t === "number" && t >= 13000 && t < 23000;
}
function free(b) { return !!b && (b.isAir || b.isLiquid); }

/** a spot for `m` around `p`, or undefined */
function findSpot(dim, m, p, players) {
  const l = p.location;
  for (let tries = 0; tries < 6; tries++) {
    const a = Math.random() * Math.PI * 2;
    const r = m.minDist + Math.random() * (m.maxDist - m.minDist);
    const x = Math.floor(l.x + Math.cos(a) * r) + 0.5, z = Math.floor(l.z + Math.sin(a) * r) + 0.5;
    let y;
    if (m.surface) {
      const hit = safe(() => dim.getBlockFromRay({ x, y: l.y + 24, z }, { x: 0, y: -1, z: 0 }, { maxDistance: 64, includeLiquidBlocks: true }));
      if (!hit || hit.block.isLiquid) continue;
      y = hit.block.location.y + 1;
      const feet = safe(() => dim.getBlock({ x, y, z })), head = safe(() => dim.getBlock({ x, y: y + 1, z }));
      if (!feet?.isAir || !head?.isAir) continue;
    } else {
      y = m.water ? Math.floor(l.y - 2 - Math.random() * 12) : Math.floor(l.y + (Math.random() * 12 - 4));   // swimmers: below the surface
      if (!free(safe(() => dim.getBlock({ x, y, z }))) || !free(safe(() => dim.getBlock({ x, y: y + 1, z })))) continue;
      const wet = !!safe(() => dim.getBlock({ x, y, z })?.isLiquid);
      if (m.water ? !wet : wet) continue;   // swimmers in water only, fliers in open air only
    }
    const at = { x, y, z };
    if (players.some((q) => Math.hypot(q.location.x - x, q.location.y - y, q.location.z - z) < m.minDist)) continue;
    if (inArena(dim.id, at) || inSafeZone(dim.id, at)) continue;
    return at;
  }
  return undefined;
}
function pick(list) {
  const total = list.reduce((s, m) => s + m.weight, 0);
  if (total <= 0) return undefined;
  let r = Math.random() * total;
  for (const m of list) { r -= m.weight; if (r < 0) return m; }
  return list[list.length - 1];
}

let spawnedTotal = 0;
export function spawnedCount() { return spawnedTotal; }
function spawnTick() {
  if (!MOBS.length) return;
  const byDim = new Map();
  for (const p of world.getAllPlayers()) {
    if (!valid(p)) continue;
    const d = p.dimension.id;
    if (!byDim.has(d)) byDim.set(d, []);
    byDim.get(d).push(p);
  }
  const night = isNight();
  for (const [dimId, players] of byDim) {
    const defs = MOBS.filter((m) => m.dim === dimId);
    if (!defs.length) continue;
    const dim = players[0].dimension;
    const mine = (safe(() => dim.getEntities({ tags: [TAG] })) ?? []).filter((e) => valid(e));
    // clear the ones nobody is near any more
    for (const e of mine) {
      if (players.every((p) => Math.hypot(p.location.x - e.location.x, p.location.y - e.location.y, p.location.z - e.location.z) > LIMITS.despawn)) {
        safe(() => e.remove());
      }
    }
    const alive = mine.filter((e) => valid(e));
    let count = alive.length;
    const L = { ...LIMITS, ...(DIM_LIMITS[dimId] ?? {}) };
    for (const p of players.slice().sort(() => Math.random() - 0.5)) {
      if (count >= L.perDim) break;
      if (L.chance !== undefined && Math.random() >= L.chance) continue;
      const nearP = alive.filter((e) => Math.hypot(p.location.x - e.location.x, p.location.z - e.location.z) <= L.playerRadius).length;
      if (nearP >= L.perPlayer) continue;
      const open = defs.filter((m) => (!m.night || night) && alive.filter((e) => e.typeId === m.typeId).length < m.cap);
      const m = pick(open);
      if (!m) continue;
      const at = findSpot(dim, m, p, players);
      if (!at) continue;
      const n = Math.min(
        m.group[0] + Math.floor(Math.random() * (m.group[1] - m.group[0] + 1)),
        m.cap - alive.filter((e) => e.typeId === m.typeId).length,
        L.perDim - count, L.perPlayer - nearP);
      for (let i = 0; i < n; i++) {
        const spot = i === 0 ? at : { x: at.x + Math.floor(Math.random() * 3) - 1, y: at.y, z: at.z + Math.floor(Math.random() * 3) - 1 };
        if (i > 0) {
          const b = safe(() => dim.getBlock(spot));
          if (m.water ? !b?.isLiquid : !b?.isAir) continue;
          if (inArena(dimId, spot) || inSafeZone(dimId, spot)) continue;
        }
        const e = safe(() => dim.spawnEntity(m.typeId, spot));
        if (!e) continue;
        safe(() => e.addTag(TAG));
        alive.push(e);
        count++;
        spawnedTotal++;
      }
    }
  }
}

let ticks = 0;
world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => {
    ticks += 20;
    if (ticks < LIMITS.interval) return;
    ticks = 0;
    try { spawnTick(); } catch (_) { }
  }, 20);
});
