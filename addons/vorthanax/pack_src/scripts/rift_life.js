// THE SHATTERED RIFT, ALIVE - its creatures and its ways across the sky (the lands themselves: realm3.js).
// Creatures (family vtx_realm_hostile, so the arena guard clears them from the Throne; never spawned in Veilhaven or
// on the arrival plaza), each with one trick of its own:
//   Shardback  - a crystal-backed brute; rears up and throws a fan of back-shards, then fights in close
//   Blinkhound - hunts in packs of two or three; blinks through space to land behind its prey
//   Driftray   - a gliding void-manta, peaceful until struck; then it dives at whoever hit it
//   Obelith    - a floating sentinel (Spirehold's garrison); charges and fires homing void bolts that slow
// The ways: ender-current gates carry you gate to gate (arrival <-> Veilhaven, arrival <-> Spirehold, Spirehold's sky
// dock <-> the Void Galleon), updraft vents lift you (sneak to sink), drift fields make you light. None of them can
// hurt you: fall damage is cancelled through all of it. Over it all, a slow starfall.
import { world, system, GameMode } from "@minecraft/server";
import { NS, RIFT, V, add, sub, mul, len, hdist, safe, valid, particle, sound, rand, randInt, yawTo, strike, difficultyMult } from "./lib.js";
import { registerRealmMob } from "./realm_spawns.js";
import { SITE3, startRide, riding, protectFall, tempo, fields, preyOf, act, shoot, garrison, ventInfo } from "./realm3.js";

const T = (n) => `${NS}:${n}`;
const SHARDBACK = T("shardback"), HOUND = T("blinkhound"), RAY = T("driftray"), OBELITH = T("obelith");
export const RIFT_MOBS = [SHARDBACK, HOUND, RAY, OBELITH];
const VENT = T("updraft_vent");
const FX = (n) => `${NS}:rl_${n}`;
const P3 = (a) => V(a[0], a[1], a[2]);

// ---------------------------------------------------------------- spawning (rare-ish, in ones and twos)
export const RIFT_SPAWNS = [
  registerRealmMob({ dim: RIFT, typeId: SHARDBACK, weight: 5, group: [1, 1], cap: 3, minDist: 22, maxDist: 44 }),
  registerRealmMob({ dim: RIFT, typeId: HOUND, weight: 5, group: [2, 3], cap: 6, minDist: 24, maxDist: 44 }),
  registerRealmMob({ dim: RIFT, typeId: RAY, weight: 6, group: [1, 2], cap: 4, minDist: 20, maxDist: 40, surface: false }),
  registerRealmMob({ dim: RIFT, typeId: OBELITH, weight: 2, group: [1, 1], cap: 2, minDist: 26, maxDist: 46 }),
];
tempo(RIFT_SPAWNS, 0.45);
if (SITE3.spirehold?.posts) garrison("spirehold", OBELITH, SITE3.spirehold.posts);

// ---------------------------------------------------------------- the creatures' tricks
const brain = new Map();    // entity id -> { cd, idle, until, dive, angry, angryUntil }
const B = (e) => brain.get(e.id) ?? (brain.set(e.id, { cd: system.currentTick + randInt(40, 100), idle: system.currentTick + randInt(60, 200) }), brain.get(e.id));
const chest = (e) => add(e.location, V(0, 1.1, 0));
const dmg = (n) => n * (safe(() => difficultyMult()) ?? 1);

function shardVolley(e, prey) {
  act(e, 2, 24);
  sound(e.dimension, "vorthanax.shardback_idle", e.location, 1, 1.3);
  particle(e.dimension, FX("rift_glow"), add(e.location, V(0, 1.6, 0)));
  system.runTimeout(() => {
    if (!valid(e) || !valid(prey)) return;
    const dim = e.dimension, from = add(e.location, V(0, 1.5, 0));
    const aim = sub(add(prey.location, V(0, 1.0, 0)), from);
    const base = Math.atan2(aim.z, aim.x), flat = Math.hypot(aim.x, aim.z), pitch = Math.atan2(aim.y, flat);
    sound(dim, "vorthanax.shard_volley", from, 1, 1);
    particle(dim, FX("rift_ring_air"), from);
    particle(dim, FX("rift_sparks"), from);
    for (let i = -2; i <= 2; i++) {
      const a = base + i * 0.2;
      const v = V(Math.cos(a) * Math.cos(pitch) * 0.95, Math.sin(pitch) * 0.95 + 0.04, Math.sin(a) * Math.cos(pitch) * 0.95);
      shoot({ dim, pos: from, vel: v, gravity: 0.012, life: 24, radius: 0.6, owner: e,
        trail: [[FX("shard"), 1], [FX("rift_trail"), 3]],
        hit: (p, at) => { strike(p, dmg(4), e); particle(dim, FX("rift_sparks"), at); particle(dim, FX("rift_flash"), at); },
        land: (at) => particle(dim, FX("rift_pixels"), at) });
    }
  }, 12);
}
function blink(e, prey) {
  const dim = e.dimension;
  const back = sub(e.location, prey.location);
  const L = Math.hypot(back.x, back.z) || 1;
  for (const turn of [Math.PI, Math.PI * 0.7, -Math.PI * 0.7, Math.PI * 0.45, -Math.PI * 0.45]) {
    const a = Math.atan2(back.z / L, back.x / L) + turn;
    const spot = V(Math.floor(prey.location.x + Math.cos(a) * 2.6) + 0.5, Math.floor(prey.location.y), Math.floor(prey.location.z + Math.sin(a) * 2.6) + 0.5);
    const below = safe(() => dim.getBlock(V(spot.x, spot.y - 1, spot.z)));
    const feet = safe(() => dim.getBlock(spot)), head = safe(() => dim.getBlock(V(spot.x, spot.y + 1, spot.z)));
    if (!below || below.isAir || below.isLiquid || !feet?.isAir || !head?.isAir) continue;
    particle(dim, FX("blink"), chest(e));
    particle(dim, FX("rift_smoke"), e.location);
    sound(dim, "vorthanax.blink", e.location, 1, 1.2);
    safe(() => e.teleport(spot, { facingLocation: prey.location }));
    act(e, 2, 10);
    particle(dim, FX("rift_flash"), add(spot, V(0, 0.8, 0)));
    particle(dim, FX("rift_ring_air"), add(spot, V(0, 0.8, 0)));
    particle(dim, FX("rift_pixels"), add(spot, V(0, 0.6, 0)));
    sound(dim, "vorthanax.blink", spot, 1, 0.9);
    return true;
  }
  return false;
}
function voidBolt(e, prey) {
  act(e, 2, 30);
  const dim = e.dimension;
  sound(dim, "vorthanax.obelith_idle", e.location, 1, 1.5);
  for (let k = 0; k < 3; k++) system.runTimeout(() => { if (valid(e)) particle(dim, FX("rift_glow"), add(e.location, V(0, 2.0, 0))); }, k * 5);
  system.runTimeout(() => {
    if (!valid(e) || !valid(prey)) return;
    const from = add(e.location, V(0, 2.0, 0));
    const d = sub(add(prey.location, V(0, 1.1, 0)), from), L = len(d) || 1;
    sound(dim, "vorthanax.obelith_bolt", from, 1, 1);
    particle(dim, FX("rift_flash"), from);
    shoot({ dim, pos: from, vel: mul(d, 0.7 / L), life: 60, radius: 0.7, owner: e, homing: prey, turn: 0.09,
      trail: [[FX("rift_orb"), 1], [FX("rift_trail"), 2]],
      hit: (p, at) => {
        strike(p, dmg(5), e);
        safe(() => p.addEffect("slowness", 60, { amplifier: 1 }));
        particle(dim, FX("rift_ring_air"), at);
        particle(dim, FX("rift_sparks"), at);
      },
      land: (at) => { particle(dim, FX("rift_flash"), at); particle(dim, FX("rift_pixels"), at); } });
  }, 14);
}

function think(e, now) {
  const S = B(e);
  const t = e.typeId, dim = e.dimension;
  if (now >= S.idle) {
    S.idle = now + randInt(160, 320);
    const id = { [SHARDBACK]: "shardback_idle", [HOUND]: "hound_idle", [RAY]: "ray_idle", [OBELITH]: "obelith_idle" }[t];
    sound(dim, `vorthanax.${id}`, e.location, 0.9, rand(0.9, 1.1));
  }
  if (t === RAY || t === OBELITH) { if (Math.random() < 0.5) particle(dim, FX("rift_trail"), chest(e)); }
  if (t === RAY) {
    if (S.dive && now < S.dive.until) {
      const p = S.dive.prey;
      if (!valid(p)) { S.dive = undefined; return; }
      const d = sub(add(p.location, V(0, 1, 0)), e.location), L = len(d) || 1;
      safe(() => e.applyKnockback({ x: d.x / L * 0.9, z: d.z / L * 0.9 }, d.y / L * 0.9));
      particle(dim, FX("current_streak"), chest(e));
      if (L < 1.8) {
        strike(p, dmg(4), e);
        safe(() => p.applyKnockback({ x: d.x / L * 0.8, z: d.z / L * 0.8 }, 0.5));
        particle(dim, FX("rift_ring_air"), chest(p));
        S.dive = undefined;
      }
      return;
    }
    S.dive = undefined;
    if (!S.angry || now > S.angryUntil) return;
    const p = safe(() => world.getEntity(S.angry));
    if (!valid(p) || p.dimension.id !== dim.id) return;
    const L = len(sub(p.location, e.location));
    if (L > 3 && L < 18 && now >= S.cd) {
      S.cd = now + randInt(90, 130);
      S.dive = { prey: p, until: now + 18 };
      act(e, 2, 18);
      sound(dim, "vorthanax.ray_idle", e.location, 1, 0.7);
    }
    return;
  }
  if (now < S.cd) return;
  if (t === SHARDBACK) {
    const p = preyOf(e, 14, true);
    const L = p ? len(sub(p.location, e.location)) : 0;
    if (p && L > 4 && L < 14) { shardVolley(e, p); S.cd = now + randInt(120, 170); }
  } else if (t === HOUND) {
    const p = preyOf(e, 18);
    const L = p ? len(sub(p.location, e.location)) : 0;
    if (p && L > 5 && blink(e, p)) S.cd = now + randInt(110, 170);
  } else if (t === OBELITH) {
    const p = preyOf(e, 24, true);
    if (!p) return;
    const d = sub(e.location, p.location), L = len(d) || 1;
    if (L < 5) safe(() => e.applyKnockback({ x: d.x / L * 0.5, z: d.z / L * 0.5 }, 0.15));   // keeps its distance
    else { voidBolt(e, p); S.cd = now + randInt(70, 100); }
  }
}

// ---------------------------------------------------------------- hurt / death / melee
const realmOf = (t) => RIFT_MOBS.includes(t);
world.afterEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity, src = ev.damageSource?.damagingEntity;
  if (src && valid(src) && realmOf(src.typeId) && ev.damageSource.cause === "entityAttack") act(src, 1, 10);
  if (!valid(e) || !realmOf(e.typeId)) return;
  const id = { [SHARDBACK]: "shardback_hurt", [HOUND]: "hound_hurt" }[e.typeId];
  sound(e.dimension, id ? `vorthanax.${id}` : `vorthanax.${e.typeId === RAY ? "ray_idle" : "obelith_idle"}`, e.location, 1, id ? rand(0.9, 1.1) : 1.6);
  particle(e.dimension, FX("rift_sparks"), chest(e));
  if (e.typeId === RAY && src?.typeId === "minecraft:player") {
    const S = B(e);
    S.angry = src.id; S.angryUntil = system.currentTick + 600;
    S.cd = Math.min(S.cd, system.currentTick + 10);
  }
});
world.afterEvents.entityDie.subscribe((ev) => {
  const e = ev.deadEntity;
  const t = safe(() => e.typeId);
  if (!realmOf(t)) return;
  brain.delete(e.id);
  const dim = safe(() => e.dimension), loc = safe(() => e.location);
  if (!dim || !loc) return;
  const c = add(loc, V(0, 0.9, 0));
  particle(dim, FX("rift_flash"), c);
  particle(dim, FX("rift_pixels"), c);
  particle(dim, FX("rift_ring_air"), c);
  particle(dim, FX("rift_smoke"), loc);
  sound(dim, t === SHARDBACK ? "vorthanax.shardback_death" : "vorthanax.rift_mob_death", loc, 1, rand(0.9, 1.1));
}, { entityTypes: RIFT_MOBS });

// ---------------------------------------------------------------- ender currents
const A = SITE3.rift_arrival ?? {};
const GATES = [
  { id: "arr_e", at: A.gates?.east, to: "veil", site: "veilhaven" },
  { id: "veil", at: SITE3.veilhaven?.gate, to: "arr_e", site: "rift_arrival" },
  { id: "arr_w", at: A.gates?.west, to: "spire", site: "spirehold" },
  { id: "spire", at: SITE3.spirehold?.gate, to: "arr_w", site: "rift_arrival" },
  { id: "dock", at: SITE3.spirehold?.dock, to: "galleon", site: "rift_galleon" },
  { id: "galleon", at: SITE3.rift_galleon?.gate, to: "dock", site: "spirehold" },
].filter((g) => g.at).map((g) => ({ ...g, at: P3(g.at) }));
export function currentGates() { return GATES.slice(); }
const charge = new Map();   // player id -> { gate, n }
const resting = new Map();  // player id -> gate id it landed on (no ride until it steps off)
function currents(p) {
  if (riding(p) || p.isSneaking) { charge.delete(p.id); return; }
  const l = p.location;
  const g = GATES.find((q) => hdist(l, q.at) < 1.8 && Math.abs(l.y - q.at.y) < 1.6);
  const r = resting.get(p.id);
  if (r && (!g || g.id !== r)) resting.delete(p.id);
  if (!g || resting.get(p.id) === g.id) { charge.delete(p.id); return; }
  const dest = GATES.find((q) => q.id === g.to);
  if (!dest) return;
  const c = charge.get(p.id);
  const n = c && c.gate === g.id ? c.n + 1 : 1;
  charge.set(p.id, { gate: g.id, n });
  const dim = p.dimension;
  particle(dim, FX("current"), add(g.at, V(0, 0.6, 0)));
  particle(dim, FX("rift_ring"), add(g.at, V(0, 0.05, 0)));
  if (n === 1) {
    sound(dim, "vorthanax.current", g.at, 0.7, 0.8);
    safe(() => p.onScreenDisplay.setActionBar("§bThe current gathers around you... §7(sneak to step off)"));
  }
  if (n < 5) return;
  charge.delete(p.id);
  particle(dim, FX("rift_ring_big"), add(g.at, V(0, 0.1, 0)));
  particle(dim, FX("rift_flash"), add(g.at, V(0, 1.2, 0)));
  particle(dim, FX("rift_ring_air"), add(g.at, V(0, 1.2, 0)));
  sound(dim, "vorthanax.current", g.at, 1, 1.1);
  const D = len(sub(dest.at, g.at));
  startRide(p, { a: add(g.at, V(0, 0.4, 0)), b: add(dest.at, V(0, 0.3, 0)), lift: 14 + D * 0.12, speed: 1.05, kind: "current", site: dest.site,
    fx: (q, pos, u, R) => {
      particle(q.dimension, FX("current_streak"), add(pos, V(0, 0.9, 0)));
      if (R.t % 3 === 0) particle(q.dimension, FX("current"), add(pos, V(0, 0.9, 0)));
      if (R.t % 9 === 0) particle(q.dimension, FX("rift_motes"), pos);
      if (R.t % 40 === 0) sound(q.dimension, "vorthanax.current", pos, 0.5, 1.2);
    },
    land: (q) => {
      resting.set(q.id, dest.id);
      particle(q.dimension, FX("rift_ring_big"), add(dest.at, V(0, 0.1, 0)));
      particle(q.dimension, FX("rift_flash"), add(dest.at, V(0, 1, 0)));
      sound(q.dimension, "vorthanax.current", dest.at, 0.8, 1.4);
    } });
}

// ---------------------------------------------------------------- updraft vents (they work wherever they are laid)
const inDraft = new Set();
function updraft(p, now) {
  const l = p.location;
  if (riding(p) || safe(() => p.isFlying) || safe(() => p.getGameMode()) === GameMode.Spectator) { inDraft.delete(p.id); return; }
  const hit = safe(() => p.dimension.getBlockFromRay(V(l.x, l.y + 0.05, l.z), V(0, -1, 0), { maxDistance: 40, includeLiquidBlocks: false, includePassableBlocks: false }));
  if (hit?.block?.typeId !== VENT) {
    if (inDraft.delete(p.id)) safe(() => p.addEffect("slow_falling", 50, { amplifier: 0, showParticles: false }));
    return;
  }
  const vent = hit.block.location;
  const top = ventInfo(p.dimension.id, vent.x, vent.z)?.top ?? vent.y + 26;   // a vent you laid yourself: 25 up
  const dim = p.dimension;
  if (!inDraft.has(p.id)) {
    inDraft.add(p.id);
    sound(dim, "vorthanax.updraft", l, 0.9, 1);
    particle(dim, FX("rift_ring"), V(vent.x + 0.5, vent.y + 1.05, vent.z + 0.5));
  }
  protectFall(p, 100);
  if (p.isSneaking) { safe(() => p.addEffect("slow_falling", 30, { amplifier: 0, showParticles: false })); return; }
  // up fast, ease off near the top; over it, drift (step off sideways onto the landing)
  if (l.y < top) safe(() => p.addEffect("levitation", 6, { amplifier: top - l.y > 4 ? 6 : 1, showParticles: false }));
  else safe(() => p.removeEffect("levitation"));
  if (now % 20 === 0) safe(() => p.addEffect("slow_falling", 50, { amplifier: 0, showParticles: false }));
  if (now % 6 === 0) particle(dim, FX("updraft_motes"), V(l.x, l.y - 0.5, l.z));
  if (now % 10 === 0) particle(dim, FX("updraft"), V(vent.x + 0.5, vent.y + 0.6, vent.z + 0.5));
}

// ---------------------------------------------------------------- drift fields
function driftCentres() {
  const out = [];
  if (A.drift) out.push(P3(A.drift));
  for (const f of fields()) if (f.k === "drift" && f.d === RIFT) out.push(V(f.x, f.y, f.z));
  return out;
}
const drifting = new Set();
function drift(p, now, centres) {
  const l = p.location;
  const c = centres.find((q) => hdist(l, q) < 14 && l.y > q.y - 8 && l.y < q.y + 26);
  if (!c) { drifting.delete(p.id); return; }
  if (!drifting.has(p.id)) {
    drifting.add(p.id);
    sound(p.dimension, "vorthanax.drift", l, 0.8, 1);
    safe(() => p.onScreenDisplay.setActionBar("§bDrift field §7- you weigh almost nothing"));
  }
  safe(() => p.addEffect("slow_falling", 40, { amplifier: 0, showParticles: false }));
  safe(() => p.addEffect("jump_boost", 40, { amplifier: 4, showParticles: false }));
  protectFall(p, 60);
  if (now % 20 === 0) particle(p.dimension, FX("drift"), add(l, V(0, 1, 0)));
}

// ---------------------------------------------------------------- the Rift sky: a slow starfall
function sky(p) {
  const l = p.location, dim = p.dimension;
  if (Math.random() < 0.35) {
    const a = rand(0, Math.PI * 2), r = rand(50, 90);
    particle(dim, FX("rift_starfall"), V(l.x + Math.cos(a) * r, l.y + rand(40, 70), l.z + Math.sin(a) * r));
  }
  if (Math.random() < 0.5) {
    const a = rand(0, Math.PI * 2), r = rand(40, 80);
    particle(dim, FX("rift_starglint"), V(l.x + Math.cos(a) * r, l.y + rand(25, 60), l.z + Math.sin(a) * r));
  }
}

// ---------------------------------------------------------------- the loops
let beat = 0;                // counts in steps of 2 (the loop runs every other tick)
system.runInterval(() => {
  beat += 2;
  const now = beat;
  try {
    const rift = safe(() => world.getDimension(RIFT));
    const riftPlayers = (rift && safe(() => rift.getPlayers())) ?? [];
    for (const p of world.getAllPlayers()) if (valid(p)) updraft(p, now);    // vents work in any dimension
    if (now % 4 === 0) {
      const centres = driftCentres();
      for (const p of riftPlayers) if (valid(p)) { currents(p); drift(p, now, centres); }
    }
    if (now % 4 === 2 && riftPlayers.length) {
      const seen = new Set();
      for (const p of riftPlayers) {
        for (const e of safe(() => rift.getEntities({ families: ["vtx_realm_hostile"], location: p.location, maxDistance: 56 })) ?? []) {
          if (!valid(e) || seen.has(e.id) || !RIFT_MOBS.includes(e.typeId)) continue;
          seen.add(e.id);
          think(e, system.currentTick);
        }
      }
    }
    if (now % 40 === 0) for (const p of riftPlayers) if (valid(p)) sky(p);
    if (now % 30 === 0) for (const c of driftCentres()) {
      if (riftPlayers.some((p) => valid(p) && hdist(p.location, c) < 64)) particle(rift, FX("drift"), add(c, V(0, 2, 0)));
    }
    if (now % 600 === 0) for (const id of [...brain.keys()]) if (!valid(safe(() => world.getEntity(id)))) brain.delete(id);
  } catch (_) { }
}, 2);
world.afterEvents.playerLeave.subscribe((ev) => { charge.delete(ev.playerId); resting.delete(ev.playerId); inDraft.delete(ev.playerId); drifting.delete(ev.playerId); });
