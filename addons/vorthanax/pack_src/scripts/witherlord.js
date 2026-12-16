// THE WITHER LORD - guardian of the Soulspire Expanse and the last of the kaiju.
// The Hollow Crown's last emperor, who drank the soul fire of his whole court: a hovering, three-skulled monarch of
// black bone and court plate, a cage of ribs round a heart of soul fire, a torn violet mantle, a scepter in one
// hand and a soul orb in the other. He is ALREADY THERE the first time anyone comes: seated cold on the dais of the
// Throne Hall (soulspire.js seats him when the hall is built), and he wakes - a cinematic - when a survivor walks
// into the hall. If every challenger leaves or falls he returns to his throne and his wounds close. Once he has
// fallen, a Hollow Crown (crafted, or forged by the archivist) used at the altar before the throne calls him back.
// Moveset (3 stages; the dead-cold p0 skin while he waits, soul-lit p1-p3 while he fights):
//   Skull Barrage   the left, right and crowned skulls spit wither skulls in turn (2 / 3 per skull later; homing in III)
//   Reaping Sweep   the scepter sweeps a wide arc in front of him
//   Grave Slam      his claw drives into the floor: a shockwave ring to jump (a second ring in II, soul pillars in III)
//   Soulfire Beam   the crowned skull draws the light in, then a beam (the wl_beam geometry) rakes the floor
//   Legion          the dead climb out of sigils round his prey (wither skeletons, tagSummon'd to the arena)
//   Wither Mist     (II) banks of wither mist settle round you: a Soul Well's ward burns them away
//   Chains          (II) a soul mark under your feet, then a chain from his claw: still on the mark, you are hauled in
//   Eclipse         (III) he rises, a black sun eats the light over the hall, soul pillars rain - and when it breaks,
//                   anyone not standing in a Soul Well's light (or under a roof) is withered by the shock
// Runs on kaiju_core.js (movement, hitboxes, hazards, cinematics, Kaiju Rivalry).
import { world, system, ItemStack, EntityDamageCause, EasingType, Difficulty } from "@minecraft/server";
import {
  NS, SOUL, DIMS, SITES, V, add, sub, mul, len, norm, dist, hdist, clamp, rand, randInt, wrapDeg, yawTo, dirFromYaw,
  rotY, safe, valid, particle, sound, segment, rayDist, victims, centerOf, shake, consumeHeld, titleAll, markSlain,
  slainCount, rivalryOn, isTargetablePlayer,
} from "./lib.js";
import {
  registerKaiju, adopt, kaijus, hurt, knock, groundAt, segDist, addHazard, ringHazard, geyserHazard,
  cinePlayers, lockPlayer, releaseAll, cam, skipCheck, beginIntro, finishIntro, lootFountain, summonBlocked, inAnyCinematic,
} from "./kaiju_core.js";
import { WITHERLORD_DATA as DATA } from "./witherlord_pose_data.js";
import { bossNear } from "./main.js";
import { titanNear } from "./titan.js";
import { registerCodexPage } from "./codex.js";
import { registerArena, tagSummon } from "./arena_guard.js";
import { registerBossWaypoint } from "./waypoints.js";
import { WELLS, warded, onSoulPlaced } from "./soulspire.js";
import { dropHatchEgg } from "./pet.js";

export const WL = `${NS}:witherlord`;
const PART_ID = `${NS}:witherlord_part`;
const CORPSE = `${NS}:witherlord_corpse`;
export const CROWN = `${NS}:hollow_crown`;
const FX_ID = `${NS}:wl_fx`;
const BEAM_ID = `${NS}:wl_beam`;
const ACT = DATA.actions;
const MODE = DATA.modes;
const P_FX = `${NS}:fx`;
const P_CHARGE = `${NS}:charge`;
const FXK = { skull: 1, ring: 2, pillar: 3, flare: 4, eclipse: 5, sigil: 6 };
export const MAX_HP = 4500;
const HALL = SITES.soulThrone;
export const CENTER = V(HALL.center.x + 0.5, HALL.center.y, HALL.center.z + 0.5);
export const THRONE = V(HALL.throne.x, HALL.throne.y, HALL.throne.z);
export const ALTAR = V(HALL.altar.x + 0.5, HALL.altar.y, HALL.altar.z + 0.5);
const LEASH = 30;              // he never strays further than this from the middle of his hall (or where he rose)
const ALTAR_R = 20;            // the Hollow Crown works this close to the altar
export const WAKE_R = 40;      // a survivor this close to the middle of the hall wakes the guardian
const ALONE_TICKS = 400;       // nobody left to fight for this long: back to the throne
export const DORMANT = "vtx_dormant";
export const GUARDIAN = "vtx_guardian";
export const MINION = `vtx_summon:${WL}`;
const MINION_CAP = 6;
const HALL_WELLS = WELLS.filter((w) => hdist(w, CENTER) < 40);
const THRONE_YAW = yawTo(THRONE, CENTER);   // he sits facing down the hall (north)

const FX = {
  flare: `${NS}:wl_flare`, flareSmall: `${NS}:wl_flare_small`, flash: `${NS}:wl_flash`, ring: `${NS}:wl_ring`,
  ringBig: `${NS}:wl_ring_big`, sparks: `${NS}:wl_sparks`, embers: `${NS}:wl_embers`, smoke: `${NS}:wl_smoke`,
  smokeBig: `${NS}:wl_smoke_big`, debris: `${NS}:wl_debris`, dust: `${NS}:wl_dust`, maw: `${NS}:wl_maw`,
  chargeIn: `${NS}:wl_charge_in`, flameBurst: `${NS}:wl_flame_burst`, wail: `${NS}:wl_wail`, wailRing: `${NS}:wl_wail_ring`,
  warn: `${NS}:wl_warn`, warnBig: `${NS}:wl_warn_big`, crack: `${NS}:wl_crack`, column: `${NS}:wl_column`,
  trail: `${NS}:wl_trail`, trailSmoke: `${NS}:wl_trail_smoke`, beamSpark: `${NS}:wl_beam_spark`, pool: `${NS}:wl_pool`,
  rise: `${NS}:wl_rise`, chain: `${NS}:wl_chain`, chainSpark: `${NS}:wl_chain_spark`, motes: `${NS}:wl_eclipse_motes`,
  corona: `${NS}:wl_corona`, aura: `${NS}:wl_aura`, mist: `${NS}:soul_mist`, cleanse: `${NS}:soul_cleanse`,
  cleanseRing: `${NS}:soul_cleanse_ring`, wellBurst: `${NS}:soul_well_burst`,
};
const S = {
  roar: "vorthanax.wl.roar", awaken: "vorthanax.wl.awaken", skull: "vorthanax.wl.skull", blast: "vorthanax.wl.blast",
  charge: "vorthanax.wl.beam_charge", beam: "vorthanax.wl.beam", slam: "vorthanax.wl.slam", swing: "vorthanax.wl.swing",
  summon: "vorthanax.wl.summon", mist: "vorthanax.wl.mist", eclipse: "vorthanax.wl.eclipse", hurt: "vorthanax.wl.hurt",
  death: "vorthanax.wl.death", aura: "vorthanax.wl.aura", quake: "vorthanax.quake", boom: "vorthanax.boom",
  well: "vorthanax.soul_well",
};

// ---------------------------------------------------------------- small helpers
/** is this Lord bound to the Throne Hall (the guardian, or one called back with the crown)? */
export function hallLord(K) { return safe(() => K.dim.id) === SOUL && hdist(K.pos, CENTER) < 110; }
/** keep a point on his floor */
function inHall(K, p, r = LEASH + 8) {
  const c = hallLord(K) ? CENTER : K.home;
  const off = V(p.x - c.x, 0, p.z - c.z);
  const d = len(off);
  return d > r ? V(c.x + off.x * (r / d), p.y, c.z + off.z * (r / d)) : p;
}
function floorY(dim, p) { return groundAt(dim, p, 8, 30) ?? p.y; }
function ground(dim, p) { return V(p.x, floorY(dim, p), p.z); }
/** a cinematic camera spot, lifted clear of the floor */
function camAt(dim, p, clear = 2.0) {
  const g = groundAt(dim, p, 30, 40);
  return g !== undefined && p.y < g + clear ? V(p.x, g + clear, p.z) : p;
}
/** what his attacks may hit: everything victims() allows except his own risen dead */
function foes(dim, at, r) { return victims(dim, at, r).filter((v) => !safe(() => v.hasTag(MINION))); }
function wither(v, ticks, amp) { if (!(v.typeId === "minecraft:player" && warded(v))) safe(() => v.addEffect("wither", ticks, { amplifier: amp })); }
function roar(K, pitch = 1.0) {
  const m = K.at("mouth");
  sound(K.dim, S.roar, m, 10, pitch);
  K.lastRoar = K.t;
}
/** layered impact: flare, ring, sparks, embers and smoke */
function blast(dim, g, big = false) {
  const at = V(g.x, g.y + 0.2, g.z);
  particle(dim, big ? FX.flare : FX.flareSmall, add(at, V(0, 1, 0)));
  particle(dim, FX.flash, add(at, V(0, 1, 0)));
  particle(dim, big ? FX.ringBig : FX.ring, at);
  particle(dim, FX.sparks, add(at, V(0, 0.6, 0)));
  particle(dim, FX.embers, at);
  particle(dim, big ? FX.smokeBig : FX.smoke, add(at, V(0, 1, 0)));
}

/** the effect models (skull, ring, pillar, flare, eclipse, sigil): removed after `life` ticks; any left over from
 *  before a reload are swept up by globalTick */
const fxLive = new Set();
function spawnFx(dim, kind, pos, yaw = 0, life = 20) {
  const e = safe(() => dim.spawnEntity(FX_ID, pos));
  if (!e) return undefined;
  fxLive.add(e.id);
  safe(() => e.setProperty(P_FX, kind));
  safe(() => e.setRotation({ x: 0, y: yaw }));
  system.runTimeout(() => { fxLive.delete(e.id); if (valid(e)) safe(() => e.remove()); }, life);
  return e;
}

// ---------------------------------------------------------------- the soul beam (wl_beam geometry)
const beams = new Map();      // Lord id -> SoulBeam
class SoulBeam {
  constructor(id) { this.id = id; this.e = undefined; this.last = {}; this.yaw = 0; this.touched = system.currentTick; }
  ensure(dim, at) {
    if (valid(this.e)) return this.e;
    this.e = safe(() => dim.spawnEntity(BEAM_ID, at));
    this.last = {};
    if (this.e) fxLive.add(this.e.id);
    return this.e;
  }
  prop(k, v) {
    if (this.last[k] !== undefined && Math.abs(this.last[k] - v) < 0.02) return;
    this.last[k] = v;
    safe(() => this.e.setProperty(`${NS}:${k}`, v));
  }
  /** aim from `from` to `to`: width scales the cross-section, charge the orb at the maw */
  set(dim, from, to, width = 1, charge = 0) {
    const e = this.ensure(dim, from);
    if (!e) return;
    this.touched = system.currentTick;
    const d = sub(to, from);
    const L = clamp(len(d), 0, 96);
    if (L > 0.05) this.yaw = yawTo(from, to);
    const pitch = L > 0.05 ? clamp((-Math.asin(clamp(d.y / L, -1, 1)) * 180) / Math.PI, -90, 90) : 0;
    safe(() => e.teleport(from, { rotation: { x: 0, y: this.yaw }, keepVelocity: false, checkForBlocks: false }));
    this.prop("len", L);
    this.prop("pitch", pitch);
    this.prop("width", clamp(width, 0, 4));
    this.prop("charge", clamp(charge, 0, 3));
  }
  remove() {
    if (this.e) fxLive.delete(this.e.id);
    if (valid(this.e)) safe(() => this.e.remove());
    this.e = undefined;
  }
}
function beamOf(K) {
  let b = beams.get(K.id);
  if (!b) { b = new SoulBeam(K.id); beams.set(K.id, b); }
  return b;
}
function dropBeam(K) { beams.get(K.id)?.remove(); beams.delete(K.id); }

// ---------------------------------------------------------------- wither skulls
const SKULL_SPEED = 1.0;
function skull(K, from, dir, homing) {
  const dim = K.dim;
  const e = spawnFx(dim, FXK.skull, from, yawTo(V(0, 0, 0), dir), 90);
  sound(dim, S.skull, from, 5, rand(0.9, 1.15));
  particle(dim, FX.flameBurst, from);
  const dmg = 8;
  const amp = K.phase >= 3 ? 1 : 0;
  return addHazard({ K, dim, p: from, dir: norm(dir), e, tick(h) {
    if (homing && h.t > 5 && h.t < 50 && h.K.hasTarget()) {
      const want = norm(sub(add(h.K.target.location, V(0, 1, 0)), h.p));
      h.dir = norm(add(h.dir, mul(sub(want, h.dir), 0.06)));
    }
    const next = add(h.p, mul(h.dir, SKULL_SPEED));
    let hit = rayDist(h.dim, h.p, h.dir, SKULL_SPEED + 0.4) < SKULL_SPEED + 0.3;
    if (!hit) {
      for (const v of foes(h.dim, next, 3)) {
        if (segDist(centerOf(v), h.p, next) < 1.4) { hit = true; break; }
      }
    }
    h.p = next;
    if (valid(h.e)) {
      const pitch = (-Math.asin(clamp(h.dir.y, -1, 1)) * 180) / Math.PI;
      safe(() => h.e.teleport(next, { rotation: { x: pitch, y: yawTo(V(0, 0, 0), h.dir) }, keepVelocity: false, checkForBlocks: false }));
    }
    if (h.t % 2 === 0) particle(h.dim, FX.trail, next);
    if (h.t % 4 === 0) particle(h.dim, FX.trailSmoke, next);
    if (!hit && h.t < 64) return false;
    // impact
    if (valid(h.e)) { fxLive.delete(h.e.id); safe(() => h.e.remove()); }
    blast(h.dim, h.p);
    sound(h.dim, S.blast, h.p, 6, rand(0.9, 1.1));
    for (const v of foes(h.dim, h.p, 3.0)) {
      if (dist(centerOf(v), h.p) > 3.0) continue;
      if (hurt(h.K, v, dmg, EntityDamageCause.magic)) { wither(v, 100, amp); knock(v, h.p, 0.8, 0.35); }
    }
    return true;
  } });
}

// ---------------------------------------------------------------- soul pillars (slam III, eclipse)
const PILLAR_WARN = 16;
function soulPillar(K, at, dmg = 10) {
  const dim = K.dim;
  const g = ground(dim, at);
  geyserHazard(K, g, { warn: FX.warn, column: FX.column, core: FX.rise, burst: FX.flareSmall, sound: S.blast },
    dmg, PILLAR_WARN, 24, EntityDamageCause.magic);
  system.runTimeout(() => spawnFx(dim, FXK.pillar, V(g.x, g.y + 0.05, g.z), rand(0, 360), 32), PILLAR_WARN);
}

// ---------------------------------------------------------------- wither mist fields (stage II)
function mistField(K, at, life = 240) {
  const g = ground(K.dim, at);
  sound(K.dim, S.mist, g, 4, rand(0.8, 1.0));
  return addHazard({ K, dim: K.dim, at: g, tick(h) {
    if (h.t % 8 === 1) {
      for (let k = 0; k < 3; k++) particle(h.dim, FX.mist, add(h.at, V(rand(-2.8, 2.8), rand(0.3, 1.6), rand(-2.8, 2.8))));
      particle(h.dim, FX.pool, V(h.at.x, h.at.y + 0.08, h.at.z));
    }
    if (h.t % 10 === 0) {
      for (const v of foes(h.dim, h.at, 5)) {
        if (hdist(v.location, h.at) > 3.6 || Math.abs(v.location.y - h.at.y) > 2.5) continue;
        if (v.typeId === "minecraft:player" && warded(v)) {
          // a Soul Well's ward burns the mist away
          particle(h.dim, FX.cleanse, add(h.at, V(0, 1, 0)));
          particle(h.dim, FX.cleanseRing, V(h.at.x, h.at.y + 0.1, h.at.z));
          sound(h.dim, S.well, h.at, 1.4, 1.5);
          return true;
        }
        wither(v, 60, 1);
        safe(() => v.addEffect("slowness", 40, { amplifier: 0 }));
        if (h.t % 20 === 0) hurt(h.K, v, 2, EntityDamageCause.magic);
      }
    }
    return h.t >= life;
  } });
}

// ---------------------------------------------------------------- his risen dead
function minions(dim, at, r = 90) {
  return (safe(() => dim.getEntities({ location: at, maxDistance: r, tags: [MINION] })) ?? []).filter((e) => valid(e));
}
function clearMinions(dim, at) {
  for (const e of minions(dim, at, 120)) {
    particle(dim, FX.smoke, centerOf(e));
    safe(() => e.remove());
  }
}

// ---------------------------------------------------------------- attacks
/** @type {Array<[string, number]>} */
const SKULLS = [["mouth_l", 12], ["mouth_r", 20], ["mouth", 28]];     // wl_anims.SKULL_AT
const ROAR_BLAST = 14;                                                // wl_anims.ROAR_AT
const REAP_HIT = 18, SLAM_HIT = 25, BEAM_FIRE = 32, BEAM_END = 92;
const LEGION_AT = 24, MIST_AT = 18, GRIP_AT = 14, GRIP_PULL = 26, ECL_RISE = 32, ECL_FALL = 92;

const ATTACKS = {
  /** a cry of the damned from all three skulls: everything near is staggered and withered */
  roar: { act: ACT.roar, len: 52, turn: 1.2, tick(K, a) {
    K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, K.targetPos()) };
    if (a.t === ROAR_BLAST) {
      roar(K, 0.9);
      const dim = K.dim;
      shake(dim, K.pos, 80, 0.5, 1.8);
      for (const m of ["mouth", "mouth_l", "mouth_r"]) particle(dim, FX.wail, K.at(m));
      const g = ground(dim, K.pos);
      particle(dim, FX.wailRing, V(g.x, g.y + 0.3, g.z));
      spawnFx(dim, FXK.ring, V(g.x, g.y + 0.2, g.z), 0, 16);
      for (const v of foes(dim, K.pos, 28)) {
        safe(() => v.addEffect("slowness", 60, { amplifier: 1 }));
        if (dist(v.location, K.pos) < 16) { knock(v, K.pos, 1.6, 0.5); if (hurt(K, v, 5, EntityDamageCause.magic)) wither(v, 60, 0); }
      }
    }
  } },

  /** SKULL BARRAGE: left skull, right skull, then the crowned head spit wither skulls */
  skulls: { act: ACT.skulls, len: 48, turn: 1.4, tick(K, a) {
    K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, K.targetPos()) };
    for (const [m, at] of SKULLS) {
      if (a.t === at - 6) particle(K.dim, FX.maw, K.at(m));
      if (a.t !== at) continue;
      const from = K.at(m);
      const aim = K.hasTarget() ? add(K.lead(10), V(0, 1.0, 0)) : add(K.pos, mul(dirFromYaw(K.yaw), 20));
      const base = sub(aim, from);
      const n = K.phase >= 3 ? 3 : K.phase >= 2 ? 2 : 1;
      const spread = K.phase >= 3 ? 12 : 8;
      for (let i = 0; i < n; i++) {
        const off = n === 1 ? 0 : (i - (n - 1) / 2) * spread;
        skull(K, from, rotY(base, off), K.phase >= 3 && i === Math.floor(n / 2));
      }
    }
  } },

  /** REAPING SWEEP: the scepter draws back, then sweeps level across his front */
  reap: { act: ACT.reap, len: 40, turn: 1.6, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: a.t < 10 ? yawTo(K.pos, K.targetPos()) : undefined };
    if (a.t === 6) sound(dim, S.swing, K.at("tip"), 4, 0.7);
    if (a.t >= 12 && a.t <= 22) { particle(dim, FX.trail, K.at("tip")); if (a.t % 2 === 0) particle(dim, FX.trailSmoke, K.at("tip")); }
    if (a.t !== REAP_HIT) return;
    sound(dim, S.swing, K.at("tip"), 6, 0.9);
    const f = dirFromYaw(K.yaw);
    for (const v of foes(dim, K.pos, 12)) {
      if (a.hit.has(v.id)) continue;
      const rel = V(v.location.x - K.pos.x, 0, v.location.z - K.pos.z);
      const d = len(rel);
      if (d > 11 || Math.abs(v.location.y - K.pos.y) > 6) continue;
      if (d > 1.5 && (rel.x * f.x + rel.z * f.z) / d < 0.45) continue;      // a 125 degree arc in front
      a.hit.add(v.id);
      if (hurt(K, v, 15)) { knock(v, K.pos, 1.8, 0.5); particle(dim, FX.sparks, centerOf(v)); }
    }
  } },

  /** GRAVE SLAM: the claw comes down; a shockwave rolls out (jump it) */
  slam: { act: ACT.slam, len: 48, turn: 1.0, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: a.t < 14 ? yawTo(K.pos, K.targetPos()) : undefined };
    if (a.t === 8) sound(dim, S.swing, K.at("palm"), 4, 0.6);
    if (a.t === SLAM_HIT) {
      const g = ground(dim, K.at("palm"));
      a.g = g;
      blast(dim, g, true);
      particle(dim, FX.debris, g);
      particle(dim, FX.crack, V(g.x, g.y + 0.05, g.z));
      sound(dim, S.slam, g, 10, rand(0.85, 1.0));
      sound(dim, S.quake, g, 8, 0.7);
      shake(dim, g, 60, 0.7, 1.2);
      spawnFx(dim, FXK.ring, V(g.x, g.y + 0.15, g.z), 0, 18);
      for (const v of foes(dim, g, 5)) { if (hurt(K, v, 12)) knock(v, g, 1.2, 0.8); a.hit.add(v.id); }
      ringHazard(K, V(g.x, g.y, g.z), 3, 22, 10, { dust: FX.dust, ring: FX.ring });
      if (K.phase >= 3) for (let i = 0; i < 6; i++) soulPillar(K, inHall(K, add(g, rotY(V(0, 0, rand(7, 13)), i * 60 + rand(-15, 15)))));
    }
    if (K.phase >= 2 && a.t === SLAM_HIT + 10 && a.g) {
      sound(dim, S.slam, a.g, 8, 1.2);
      particle(dim, FX.ringBig, V(a.g.x, a.g.y + 0.2, a.g.z));
      ringHazard(K, V(a.g.x, a.g.y, a.g.z), 3, 26, 10, { dust: FX.dust, ring: FX.ring });
    }
  } },

  /** SOULFIRE BEAM: the crowned skull rears and draws the light in, then the beam pours out and rakes the floor */
  beam: { act: ACT.beam, len: 112, turn: 3.0, start(K, a) {
    K.mem.lastBeam = K.t;
    a.dir = Math.random() < 0.5 ? 1 : -1;
  }, tick(K, a) {
    const dim = K.dim;
    const b = beamOf(K);
    const m = K.at("mouth");
    if (a.t < BEAM_FIRE) {
      // it locks on, then turns to where the sweep starts while the light gathers
      if (a.t === 18) {
        const sweep = K.phase >= 2 ? 45 : 35;
        a.yaw0 = wrapDeg(yawTo(K.pos, K.targetPos()) - sweep * a.dir);
        a.sweep = sweep;
        a.reach = clamp(K.hasTarget() ? hdist(K.pos, K.target.location) : 20, 10, 30);
      }
      K.desired = { vel: V(0, 0, 0), face: a.t < 18 ? yawTo(K.pos, K.targetPos()) : a.yaw0 };
      if (a.t === 2) sound(dim, S.charge, m, 8, 1.0);
      if (a.t % 4 === 0) particle(dim, FX.chargeIn, m);
      b.set(dim, m, m, 0, (a.t / BEAM_FIRE) * 3);
      return;
    }
    if (a.t < BEAM_END) {
      const k = (a.t - BEAM_FIRE) / (BEAM_END - BEAM_FIRE);
      // stage III: out and back again
      const s = K.phase >= 3 ? Math.sin(k * Math.PI) : k;
      const yaw = wrapDeg(a.yaw0 + a.dir * a.sweep * 2 * s);
      K.desired = { vel: V(0, 0, 0), face: yaw };
      const f = dirFromYaw(K.yaw);
      const aim = V(K.pos.x + f.x * a.reach, floorY(dim, add(K.pos, mul(f, a.reach))) + 0.3, K.pos.z + f.z * a.reach);
      const d = norm(sub(aim, m));
      const L = rayDist(dim, m, d, 48);
      const end = add(m, mul(d, L));
      const width = K.phase >= 2 ? 1.3 : 1.0;
      b.set(dim, m, end, width, 2);
      if (a.t === BEAM_FIRE) { sound(dim, S.beam, m, 10, 1.0); particle(dim, FX.flare, m); }
      if ((a.t - BEAM_FIRE) % 40 === 39) sound(dim, S.beam, m, 8, 1.05);
      if (a.t % 2 === 0) { particle(dim, FX.beamSpark, end); particle(dim, FX.crack, V(end.x, end.y + 0.02, end.z)); }
      if (a.t % 6 === 0) particle(dim, FX.smoke, end);
      a.last = a.last ?? new Map();
      for (const v of foes(dim, end, L + 4)) {
        if (segDist(centerOf(v), m, end) > 1.4 + width) continue;
        if ((a.last.get(v.id) ?? -99) > a.t - 4) continue;
        a.last.set(v.id, a.t);
        if (hurt(K, v, 4, EntityDamageCause.magic, 2)) wither(v, 60, 1);
      }
      return;
    }
    if (a.t === BEAM_END) { dropBeam(K); particle(dim, FX.smoke, m); }
  }, end(K) { dropBeam(K); } },

  /** LEGION OF THE DAMNED: sigils open round his prey and wither skeletons claw out of them */
  legion: { act: ACT.legion, len: 52, turn: 1.0, start(K, a) {
    K.mem.lastLegion = K.t;
    const n = Math.max(0, Math.min([0, 2, 3, 4][K.phase] ?? 2, MINION_CAP - minions(K.dim, K.pos).length));
    const c = K.hasTarget() ? K.target.location : K.pos;
    a.spots = [];
    for (let i = 0; i < n; i++) a.spots.push(ground(K.dim, inHall(K, add(c, rotY(V(0, 0, rand(4, 7)), (i / Math.max(1, n)) * 360 + rand(-25, 25))))));
  }, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, K.targetPos()) };
    if (a.t === 6) {
      for (const s of a.spots) { spawnFx(dim, FXK.sigil, V(s.x, s.y + 0.06, s.z), rand(0, 360), 46); particle(dim, FX.warnBig, V(s.x, s.y + 0.1, s.z)); }
      sound(dim, S.summon, K.pos, 8, 0.8);
    }
    if (a.t !== LEGION_AT) return;
    particle(dim, FX.embers, K.at("orb"));
    for (const s of a.spots) {
      particle(dim, FX.rise, s);
      particle(dim, FX.column, s);
      const e = safe(() => dim.spawnEntity("minecraft:wither_skeleton", V(s.x, s.y + 0.1, s.z)));
      if (!e) continue;
      tagSummon(e, WL);
      if (K.hasTarget()) safe(() => e.setRotation({ x: 0, y: yawTo(s, K.target.location) }));
    }
    sound(dim, S.summon, K.pos, 10, 1.0);
  } },

  /** WITHER MIST (stage II+): all three skulls exhale; fields of wither mist settle round his prey */
  mist: { act: ACT.mist, len: 52, turn: 1.0, start(K) { K.mem.lastMist = K.t; }, tick(K, a) {
    K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, K.targetPos()) };
    if (a.t === MIST_AT - 6) for (const m of ["mouth", "mouth_l", "mouth_r"]) particle(K.dim, FX.maw, K.at(m));
    if (a.t !== MIST_AT) return;
    sound(K.dim, S.mist, K.at("mouth"), 8, 0.8);
    const c = K.hasTarget() ? K.target.location : add(K.pos, mul(dirFromYaw(K.yaw), 10));
    const n = K.phase >= 3 ? 5 : 3;
    mistField(K, inHall(K, c));
    for (let i = 1; i < n; i++) mistField(K, inHall(K, add(c, rotY(V(0, 0, rand(5, 11)), (i / (n - 1)) * 360 + rand(-30, 30)))));
  } },

  /** CHAINS OF THE DAMNED (stage II+): a soul mark under his prey; whoever still stands on it is chained and hauled in */
  grip: { act: ACT.grip, len: 44, turn: 1.4, start(K, a) {
    K.mem.lastGrip = K.t;
    a.victim = K.hasTarget() ? K.target : undefined;
  }, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: a.t < 12 ? yawTo(K.pos, K.targetPos()) : undefined };
    const v = a.victim;
    if (a.t === 4 && valid(v)) {
      a.mark = ground(dim, v.location);
      particle(dim, FX.warnBig, V(a.mark.x, a.mark.y + 0.1, a.mark.z));
      sound(dim, S.summon, a.mark, 3, 1.6);
    }
    if (a.t === GRIP_AT && a.mark && valid(v)) {
      const palm = K.at("palm");
      const free = rayDist(dim, palm, norm(sub(centerOf(v), palm)), dist(palm, centerOf(v)));
      a.caught = hdist(v.location, a.mark) < 2.6 && free >= dist(palm, centerOf(v)) - 1.5;
      sound(dim, S.swing, palm, 6, 1.3);
      if (a.caught) {
        sound(dim, "random.anvil_land", centerOf(v), 1, 0.6);
        safe(() => v.addEffect("slowness", 14, { amplifier: 4 }));
      } else particle(dim, FX.chainSpark, add(a.mark, V(0, 1, 0)));
    }
    if (a.caught && valid(v) && a.t >= GRIP_AT && a.t <= GRIP_PULL) {
      const palm = K.at("palm");
      segment(dim, FX.chain, palm, centerOf(v), 1);
      if (a.t % 3 === 0) particle(dim, FX.chainSpark, centerOf(v));
    }
    if (a.t === GRIP_PULL && a.caught && valid(v)) {
      const to = norm(V(K.pos.x - v.location.x, 0, K.pos.z - v.location.z));
      const d = hdist(K.pos, v.location);
      const h = clamp(d * 0.11, 0.8, 2.6);
      if (v.typeId === "minecraft:player") safe(() => v.applyKnockback({ x: to.x * h, z: to.z * h }, 0.45));
      else safe(() => v.applyImpulse(V(to.x * h * 0.6, 0.3, to.z * h * 0.6)));
      if (hurt(K, v, 8)) wither(v, 60, 0);
      sound(dim, S.swing, K.at("palm"), 6, 0.8);
    }
  } },

  /** THE ECLIPSE (stage III): he rises, a black sun eats the light, soul pillars rain; when it breaks, only a
   *  Soul Well's light (or a roof) shelters you */
  eclipse: { act: ACT.eclipse, len: 120, turn: 0.6, start(K, a) {
    K.mem.lastEclipse = K.t;
    a.c = hallLord(K) ? CENTER : K.pos;
  }, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: undefined };
    if (a.t === 4) { roar(K, 0.75); particle(dim, FX.embers, K.at("crown")); }
    if (a.t === ECL_RISE) {
      sound(dim, S.eclipse, a.c, 10, 1.0);
      spawnFx(dim, FXK.eclipse, add(a.c, V(0, 34, 0)), 0, ECL_FALL - ECL_RISE + 8);
      particle(dim, FX.corona, add(a.c, V(0, 34, 0)));
      titleAll(dim, a.c, 90, "§5§lECLIPSE", "§dFind a Soul Well's light - or a roof!", 40);
      for (const p of safe(() => dim.getPlayers({ location: a.c, maxDistance: 70 })) ?? []) safe(() => p.addEffect("darkness", ECL_FALL - ECL_RISE + 30, { amplifier: 0 }));
    }
    if (a.t > ECL_RISE && a.t < ECL_FALL) {
      if (a.t % 10 === 0) for (const w of HALL_WELLS) { particle(dim, FX.wellBurst, V(w.x, w.y + 0.1, w.z)); particle(dim, FX.cleanseRing, V(w.x, w.y + 0.1, w.z)); }
      if (a.t % 6 === 0) particle(dim, FX.motes, add(a.c, V(rand(-20, 20), rand(6, 20), rand(-20, 20))));
      if (a.t % 12 === 4) {
        const ps = (safe(() => dim.getPlayers({ location: a.c, maxDistance: 60 })) ?? []).filter(isTargetablePlayer);
        const p = ps[randInt(0, Math.max(0, ps.length - 1))];
        soulPillar(K, p ? p.location : inHall(K, add(a.c, rotY(V(0, 0, rand(6, 30)), rand(0, 360)))), 9);
        soulPillar(K, inHall(K, add(a.c, rotY(V(0, 0, rand(6, 34)), rand(0, 360)))), 9);
      }
    }
    if (a.t === ECL_FALL) {
      sound(dim, S.boom, a.c, 10, 0.5);
      sound(dim, S.eclipse, a.c, 10, 0.6);
      shake(dim, a.c, 90, 0.9, 2.0);
      const g = ground(dim, K.pos);
      blast(dim, g, true);
      spawnFx(dim, FXK.ring, V(g.x, g.y + 0.2, g.z), 0, 18);
      for (const v of foes(dim, a.c, 60)) {
        if (sheltered(dim, v)) {
          if (v.typeId === "minecraft:player") particle(dim, FX.cleanse, add(v.location, V(0, 1, 0)));
          continue;
        }
        if (hurt(K, v, 12, EntityDamageCause.magic)) { wither(v, 120, 1); knock(v, K.pos, 1.2, 0.6); }
      }
    }
  } },
};
/** a Soul Well's light (stand within 3 blocks of a hall well) or a roof overhead keeps the eclipse off you */
export function sheltered(dim, v) {
  const l = v.location;
  if (HALL_WELLS.some((w) => hdist(l, w) < 3.2 && Math.abs(l.y - w.y) < 3)) return true;
  return rayDist(dim, add(l, V(0, 2, 0)), V(0, 1, 0), 24) < 23.5;
}

// ---------------------------------------------------------------- choosing
function choose(K, d, add_) {
  const tp = K.targetPos();
  const ang = Math.abs(K.angleTo(tp));
  const f = K.frameOf(tp);
  if (ang < 65 && f.ahead > 1 && f.ahead < 11 && f.side < 9) add_("reap", 5);
  if (d < 10) add_("slam", 4);
  if (d > 7 && d < 46 && ang < 80) add_("skulls", 4);
  if (d > 12 && d < 40 && ang < 50 && K.t - (K.mem.lastBeam ?? -9999) > 280) add_("beam", 3);
  if (K.t - (K.mem.lastLegion ?? -9999) > 520 && minions(K.dim, K.pos).length < MINION_CAP - 1) add_("legion", 1 + K.phase);
  if (K.phase >= 2 && d < 40 && K.t - (K.mem.lastMist ?? -9999) > 340) add_("mist", 3);
  if (K.phase >= 2 && d > 8 && d < 30 && ang < 55 && K.t - (K.mem.lastGrip ?? -9999) > 220) add_("grip", 3);
  if (K.phase >= 3 && K.t - (K.mem.lastEclipse ?? -9999) > 520) add_("eclipse", 6);
  if (K.t - K.lastRoar > 700 && ang < 70) add_("roar", 1);
}
function fallback(K, d) { return d < 46 ? "skulls" : undefined; }

// ---------------------------------------------------------------- stages + passive
function onStage(K, ph) {
  roar(K, ph === 3 ? 0.7 : 0.85);
  const dim = K.dim;
  shake(dim, K.pos, 90, 0.8, 2.2);
  particle(dim, FX.flare, K.at("crown"));
  particle(dim, FX.flare, K.at("heart"));
  for (const m of ["mouth", "mouth_l", "mouth_r"]) particle(dim, FX.wail, K.at(m));
  const g = ground(dim, K.pos);
  particle(dim, FX.ringBig, V(g.x, g.y + 0.3, g.z));
  spawnFx(dim, FXK.ring, V(g.x, g.y + 0.2, g.z), 0, 18);
  sound(dim, S.aura, K.pos, 8, ph === 3 ? 0.7 : 0.9);
}
function transitionTick(K, t) {
  if (t > 10 && t < 54 && t % 4 === 0) {
    particle(K.dim, FX.embers, K.at(["crown", "heart", "mouth_l", "mouth_r", "orb"][randInt(0, 4)]));
    particle(K.dim, FX.aura, K.at("core"));
  }
  if (t === 30 && K.phase >= 3) { particle(K.dim, FX.column, ground(K.dim, K.pos)); particle(K.dim, FX.corona, K.at("crown")); }
}
function passive(K) {
  if (K.t % 12 === 0) particle(K.dim, FX.aura, K.at("core"));
  if (K.phase >= 2 && K.t % 20 === 0) particle(K.dim, FX.embers, K.at(K.t % 40 ? "mouth_l" : "mouth_r"));
  if (K.phase >= 3 && K.t % 8 === 0) particle(K.dim, FX.motes, add(K.at("crown"), V(rand(-3, 3), rand(0, 3), rand(-3, 3))));
  if (K.t % 240 === 0) sound(K.dim, S.aura, K.pos, 4, 0.8 + K.phase * 0.08);
}
function onPartHit(K, def, part) {
  if (!def) return;
  if (def.name === "heart") {
    particle(K.dim, FX.flareSmall, centerOf(part));
    particle(K.dim, FX.embers, centerOf(part));
    sound(K.dim, S.hurt, centerOf(part), 4, 1.4);
  } else if (def.mult < 1 && K.t - (K.mem.lastClank ?? -99) > 6) {
    K.mem.lastClank = K.t;
    particle(K.dim, FX.sparks, centerOf(part));
    sound(K.dim, "random.anvil_land", centerOf(part), 0.4, 1.5);
  }
}

// ---------------------------------------------------------------- the throne: waiting, waking, returning
/** seat a Lord on the throne, cold and asleep (the guardian before the first fight, or after a wipe) */
export function goDormant(K, reset = false) {
  if (K.attack) K.endAttack(true);
  if (K.intro && K.intro.players) releaseAll(K.intro.players, K.intro.owner);
  dropBeam(K);
  const hall = hallLord(K);
  const L = hall ? THRONE : K.home;
  const yaw = hall ? THRONE_YAW : K.yaw;
  safe(() => K.e.addTag(DORMANT));
  beginIntro(K, { dormant: true, L, fwd: dirFromYaw(yaw), R: rotY(dirFromYaw(yaw), 90), players: [], owner: undefined });
  K.setMode(MODE.dormant);
  K.setAction(0);
  K.yaw = yaw;
  K.target = undefined;
  K.aggro.clear();
  K.mem.alone = 0;
  safe(() => K.e.teleport(L, { rotation: { x: 0, y: yaw }, keepVelocity: false }));
  if (reset) {
    safe(() => K.e.getComponent("minecraft:health")?.resetToMaxValue());
    clearMinions(K.dim, K.pos);
    particle(K.dim, FX.flare, add(L, V(0, 6, 0)));
    particle(K.dim, FX.smokeBig, add(L, V(0, 4, 0)));
    sound(K.dim, S.aura, L, 8, 0.6);
  }
}
/** the hall's survivors (the ones who can wake him / keep him fighting) */
function survivors(dim, c, r) {
  return (safe(() => dim.getPlayers({ location: c, maxDistance: r + 30 })) ?? [])
    .filter((p) => isTargetablePlayer(p) && hdist(p.location, c) < r && p.location.y > c.y - 6 && p.location.y < c.y + 40);
}
function tickDormant(K, I) {
  const t = ++I.t;
  const dim = K.dim;
  safe(() => K.e.clearVelocity());
  if (t % 40 === 0 && hdist(K.pos, I.L) > 1.5) safe(() => K.e.teleport(I.L, { rotation: { x: 0, y: K.yaw }, keepVelocity: false }));
  if (t % 30 === 0) particle(dim, FX.smoke, K.at("crown"));
  if (t % 50 === 0) particle(dim, FX.motes, add(K.at("core"), V(rand(-1, 1), rand(-1, 1), rand(-1, 1))));
  if (t % 5 !== 0) return;
  const c = hallLord(K) ? CENTER : I.L;
  if (survivors(dim, c, WAKE_R).length) awaken(K);
}
/** a survivor walked into the hall: the soul fire kindles and he rises from the throne */
export function awaken(K) {
  const I = K.intro;
  if (!I) return;
  safe(() => K.e.removeTag(DORMANT));
  const c = hallLord(K) ? CENTER : I.L;
  const players = cinePlayers(K.dim, c, 90);
  const owner = `wl_wake:${K.id}:${system.currentTick}`;
  for (const p of players) lockPlayer(p, owner);
  Object.assign(I, { dormant: false, t: 0, players, owner });
  K.setMode(MODE.idle);
  K.setAction(ACT.awaken);
  sound(K.dim, S.quake, I.L, 10, 0.6);
}
const WAKE_EYES = 20, WAKE_ROAR = 72, WAKE_END = 134;   // wl_anims AWAKEN_EYES / AWAKEN_ROAR (1.0 s / 3.6 s)
function tickIntro(K) {
  const I = K.intro;
  if (I.dormant) return tickDormant(K, I);
  const t = ++I.t;
  const { L, fwd, R, players, owner } = I;
  const dim = K.dim;
  skipCheck(players, owner, t, 10);
  safe(() => K.e.clearVelocity());
  if (I.rise && t <= 24) {
    if (t === 1) { spawnFx(dim, FXK.pillar, V(L.x, L.y + 0.05, L.z), 0, 32); particle(dim, FX.column, L); sound(dim, S.summon, L, 10, 0.7); }
    if (t % 3 === 0) particle(dim, FX.rise, add(L, rotY(V(0, 0.2, rand(1, 5)), rand(0, 360))));
  }
  if (t === 1) {
    if (!I.rise) K.setAction(ACT.awaken);
    cam(players, camAt(dim, add(add(add(L, mul(fwd, 30)), mul(R, -12)), V(0, 4, 0))), add(L, V(0, 7, 0)), 0.01);
  }
  if (t === 3) cam(players, camAt(dim, add(add(add(L, mul(fwd, 22)), mul(R, -7)), V(0, 6, 0))), add(L, V(0, 8, 0)), 2.6, EasingType.Linear);
  if (I.rise && t === 2) K.setAction(ACT.awaken);
  if (t === WAKE_EYES) {
    // the soul fire kindles in his eyes and heart
    K.setPhase(1);
    particle(dim, FX.flareSmall, K.at("eyes"));
    particle(dim, FX.embers, K.at("heart"));
    sound(dim, S.awaken, K.at("mouth"), 10, 1.0);
  }
  // the hall's wells flare one by one
  if (hallLord(K)) HALL_WELLS.forEach((w, i) => {
    if (t !== 26 + i * 5) return;
    particle(dim, FX.wellBurst, V(w.x, w.y + 0.1, w.z));
    sound(dim, S.well, w, 4, 0.7 + i * 0.1);
  });
  if (t === 50) cam(players, camAt(dim, add(add(add(L, mul(fwd, 13)), mul(R, 4)), V(0, 9, 0))), K.part("head"), 1.1, EasingType.OutCubic);
  if (t === WAKE_ROAR) {
    roar(K, 0.8);
    shake(dim, L, 110, 0.9, 2.2);
    for (const m of ["mouth", "mouth_l", "mouth_r"]) particle(dim, FX.wail, K.at(m));
    particle(dim, FX.flare, K.at("crown"));
    const g = ground(dim, L);
    particle(dim, FX.wailRing, V(g.x, g.y + 0.3, g.z));
    spawnFx(dim, FXK.ring, V(g.x, g.y + 0.2, g.z), 0, 18);
  }
  if (t === WAKE_ROAR + 4) {
    const m = K.at("mouth");
    cam(players, camAt(dim, add(add(add(m, mul(fwd, 9)), mul(R, -3)), V(0, -1, 0))), m, 0.5, EasingType.OutQuad);
  }
  if (t === WAKE_ROAR + 10) {
    titleAll(dim, L, 128, "§3§lTHE WITHER LORD", "§bGuardian of the Soulspire", 70);
    sound(dim, S.boom, L, 8, 0.5);
  }
  if (t === 104) cam(players, camAt(dim, add(add(add(L, mul(fwd, 40)), mul(R, 16)), V(0, 14, 0))), add(L, V(0, 6, 0)), 1.6);
  if (t === 120) K.setAction(0);
  if (t >= WAKE_END) {
    finishIntro(K);
    if (hallLord(K)) { K.home = CENTER; safe(() => K.e.setDynamicProperty("vtx:home", CENTER)); }
    K.nextAttack = 20;
  }
}
/** spawn egg / summon command / reload in the entrance (kaiju_core): the dormant guardian goes back to its seat;
 *  anything else rises out of a pillar of soul fire */
function startIntro(K, L, fwd, players, owner) {
  if (safe(() => K.e.hasTag(DORMANT))) { releaseAll(players, owner); goDormant(K); return; }
  beginIntro(K, { L, fwd, R: rotY(fwd, 90), players, owner, rise: true });
  K.yaw = yawTo(L, add(L, fwd));
  K.setMode(MODE.dormant);
  safe(() => K.e.teleport(L, { rotation: { x: 0, y: K.yaw }, keepVelocity: false }));
}
/** the guardian on its throne (soulspire.js calls this when the hall is built, globalTick if it is ever missing) */
export function spawnGuardian(dim) {
  const e = safe(() => dim.spawnEntity(WL, THRONE));
  if (!e) return undefined;
  safe(() => e.addTag("vtx_rise"));
  safe(() => e.addTag(DORMANT));
  safe(() => e.addTag(GUARDIAN));
  safe(() => e.setRotation({ x: 0, y: THRONE_YAW }));
  const K = adopt(e);
  if (K) goDormant(K);
  return K;
}
function lordNear(dim, at, r) {
  return (safe(() => dim.getEntities({ type: WL, location: at, maxDistance: r })) ?? []).length > 0
    || (safe(() => dim.getEntities({ type: CORPSE, location: at, maxDistance: r })) ?? []).length > 0;
}
// (seated at once, while the placement's ticking area still holds the hall's chunks loaded)
onSoulPlaced((dim, struct) => {
  if (struct !== HALL.struct || slainCount("witherlord") > 0) return;
  if (!lordNear(dim, CENTER, 160)) spawnGuardian(dim);
});

// ---------------------------------------------------------------- death: the soul fire leaves him, skull by skull
/** @type {Array<[string, number]>} */
const WAIL_AT = [["mouth_l", 34], ["mouth_r", 56], ["mouth", 84]];
function deathTick(ctx) {
  const { t, dim, players } = ctx;
  const c = ctx.c;
  const core = ctx.pt("core");
  if (t === 1) {
    cam(players, camAt(dim, ctx.orbit(-35, 30, 8)), add(core, V(0, 2, 0)), 0.01);
    cam(players, camAt(dim, ctx.orbit(15, 26, 7)), add(core, V(0, 2, 0)), 2.4, EasingType.Linear);
    sound(dim, S.death, ctx.pt("mouth"), 10, 1.0);
    sound(dim, S.roar, ctx.pt("mouth"), 10, 0.6);
    safe(() => ctx.corpse.setProperty(P_CHARGE, 8));
    clearMinions(dim, c);
  }
  for (const [m, at] of WAIL_AT) {
    if (t !== at) continue;
    const p = ctx.pt(m);
    particle(dim, FX.wail, p);
    particle(dim, FX.flareSmall, p);
    particle(dim, FX.smoke, p);
    sound(dim, S.hurt, p, 8, 0.6 + at / 200);
  }
  // the soul fire gutters and goes out
  if (t >= 16 && t < 120 && t % 3 === 0) {
    const on = Math.random() > (t - 16) / 104;
    safe(() => ctx.corpse.setProperty(P_CHARGE, on ? 8 : 0));
    const p = ctx.pt(["crown", "heart", "mouth_l", "mouth_r", "orb", "core"][randInt(0, 5)]);
    particle(dim, on ? FX.embers : FX.smoke, p);
  }
  if (t === 120) safe(() => ctx.corpse.setProperty(P_CHARGE, 0));
  if (t === 60) cam(players, camAt(dim, ctx.orbit(70, 22, 10)), core, 2.0, EasingType.Linear);
  if (t === 100) cam(players, camAt(dim, add(add(ctx.pt("mouth"), mul(ctx.fwd, 11)), V(0, 2, 0))), core, 1.4, EasingType.OutCubic);
  if (t > 100 && t < 140 && t % 5 === 0) particle(dim, FX.rise, add(core, V(rand(-2, 2), rand(-2, 4), rand(-2, 2))));
  if (t === 140) {
    // the stolen souls burst free
    particle(dim, FX.flare, core);
    particle(dim, FX.ringBig, ground(dim, core));
    particle(dim, FX.column, ground(dim, core));
    for (let k = 0; k < 10; k++) particle(dim, FX.smokeBig, add(core, V(rand(-5, 5), rand(-2, 6), rand(-5, 5))));
    for (const w of HALL_WELLS) if (hdist(w, c) < 80) particle(dim, FX.wellBurst, V(w.x, w.y + 0.1, w.z));
    sound(dim, S.boom, core, 10, 0.5);
    sound(dim, S.eclipse, core, 10, 1.4);
    shake(dim, c, 100, 0.7, 1.8);
    for (const p of players) safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.1, holdTime: 0.4, fadeOutTime: 1.4 }, fadeColor: { red: 0.25, green: 0.85, blue: 0.82 } }));
  }
  if (t === 146) {
    dropLoot(dim, c);
    safe(() => ctx.corpse.remove());
    titleAll(dim, c, 128, "§3§lTHE WITHER LORD HAS FALLEN", "§bThe court's souls are free", 80);
    cam(players, camAt(dim, ctx.orbit(160, 26, 10)), c, 0.01);
    cam(players, camAt(dim, ctx.orbit(176, 22, 8)), c, 1.5, EasingType.OutSine);
  }
  return t >= 180;
}

// ---------------------------------------------------------------- loot: the richest hoard of the five realms
export const PIECES = ["helmet", "chestplate", "leggings", "boots"].map((p) => `${NS}:witherlord_${p}`);
function dropLoot(dim, at) {
  const first = slainCount("witherlord") === 0;
  const piece = first ? PIECES[0] : PIECES[randInt(0, PIECES.length - 1)];
  const items = [
    safe(() => new ItemStack(`${NS}:dread_plate`, randInt(8, 12))),
    safe(() => new ItemStack(`${NS}:soul_ember`, randInt(16, 24))),
    safe(() => new ItemStack(piece, 1)),
    safe(() => new ItemStack("minecraft:nether_star", 1)),
    safe(() => new ItemStack("minecraft:netherite_ingot", randInt(2, 3))),
    safe(() => new ItemStack("minecraft:enchanted_golden_apple", 1)),
  ];
  lootFountain(dim, at, items, 150000, FX.rise);
  safe(() => dropHatchEgg(dim, at, `${NS}:soul_egg`));   // the Wither Lord hatchling's egg (every kill)
  markSlain("witherlord");
  for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 96 })) ?? []) {
    safe(() => p.sendMessage("§3§oHis court's souls rise free... Dread Plate forges the Wither Lord armor. "
      + "A Hollow Crown, set on the altar before the throne, will call him back."));
  }
}

// ---------------------------------------------------------------- the Hollow Crown: call him back to his throne
const useCooldown = new Map();
/** the Hollow Crown used near the altar of the Throne Hall (once he has fallen) */
export function summonWitherLord(player) {
  if (!valid(player)) return;
  const now = system.currentTick;
  if ((useCooldown.get(player.id) ?? -999) > now - 40) return;
  useCooldown.set(player.id, now);
  const dim = player.dimension;
  if (dim.id !== SOUL) {
    player.sendMessage("§3The Hollow Crown only answers at the §lThrone Hall§r§3, deep in the Soulspire Expanse.");
    return;
  }
  if (safe(() => world.getDifficulty()) === Difficulty.Peaceful) {
    player.sendMessage("§cThe Hollow Crown stays cold... (switch off Peaceful difficulty)");
    return;
  }
  const d = hdist(player.location, ALTAR);
  if (d > ALTAR_R) {
    player.sendMessage(`§3Set the crown on the altar before the throne - in the Throne Hall around ${Math.floor(ALTAR.x)}, ${Math.floor(ALTAR.y)}, ${Math.floor(ALTAR.z)} (${Math.round(d)} blocks away).`);
    return;
  }
  for (const K of kaijus.values()) {
    if (K.D.id === WL && valid(K.e) && K.state !== "dead" && K.dim.id === dim.id && dist(K.pos, CENTER) < 220) {
      player.sendMessage(K.state === "intro" && K.intro?.dormant
        ? "§3He still sits on his throne. Walk into the hall and face him."
        : "§3The Wither Lord already holds his hall. Defeat him first.");
      return;
    }
  }
  if (slainCount("witherlord") < 1 && lordNear(dim, CENTER, 160)) {
    player.sendMessage("§3He still sits on his throne. Walk into the hall and face him.");
    return;
  }
  if (!rivalryOn() && safe(() => titanNear(dim, CENTER, 120))) {
    player.sendMessage("§3Gorgauth's tremors drown out the crown. Defeat the colossus first.");
    return;
  }
  if (summonBlocked(dim, CENTER, 120) || (!rivalryOn() && safe(() => bossNear(dim, CENTER, 120)))) {
    player.sendMessage("§3Another titan fights nearby - the throne will not answer while it lives.");
    return;
  }
  if (inAnyCinematic(player)) return;
  if (!consumeHeld(player, CROWN)) return;
  world.sendMessage(`§3§o...the Hollow Crown settles on the altar, and the throne remembers its king...`);
  startSummon(player);
}
function startSummon(player) {
  const dim = player.dimension;
  const players = cinePlayers(dim, CENTER, 120);
  const owner = `wl_summon:${system.currentTick}`;
  for (const p of players) lockPlayer(p, owner);
  const fwd = dirFromYaw(THRONE_YAW);
  let t = 0;
  const id = system.runInterval(() => {
    t++;
    try {
      skipCheck(players, owner, t, 20);
      if (t === 1) {
        cam(players, add(player.location, V(0, 1.6, 0)), add(ALTAR, V(0, 0.5, 0)), 0);
        cam(players, camAt(dim, add(add(THRONE, mul(fwd, 26)), V(-8, 8, 0))), add(THRONE, V(0, 5, 0)), 2.0);
        particle(dim, FX.flare, add(ALTAR, V(0, 1, 0)));
        particle(dim, FX.ring, V(ALTAR.x, ALTAR.y + 0.2, ALTAR.z));
        sound(dim, S.charge, ALTAR, 6, 0.6);
      }
      if (t % 4 === 0) particle(dim, FX.rise, add(THRONE, rotY(V(0, 0.2, rand(0, 4)), rand(0, 360))));
      if (t % 15 === 0) { sound(dim, S.quake, THRONE, 10, 0.5 + t / 120); shake(dim, THRONE, 100, 0.15 + t / 200, 1.0); }
      if (t === 40) {
        const e = safe(() => dim.spawnEntity(WL, THRONE));
        if (e) {
          safe(() => e.addTag("vtx_rise"));
          safe(() => e.setRotation({ x: 0, y: THRONE_YAW }));
          const K = adopt(e);
          if (K) startIntro(K, THRONE, fwd, players, owner);
          else releaseAll(players, owner);
        } else releaseAll(players, owner);
        system.clearRun(id);
      }
    } catch (err) {
      system.clearRun(id);
      releaseAll(players, owner);
    }
  }, 1);
}
world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== CROWN) return;
  const p = ev.source;
  system.run(() => summonWitherLord(p));
});

// ---------------------------------------------------------------- every tick: orphans, the guardian's watch
let gTick = 0;
let missing = 0;
function globalTick() {
  gTick++;
  const now = system.currentTick;
  for (const [id, b] of [...beams]) if (now - b.touched > 10) { b.remove(); beams.delete(id); }
  if (gTick % 40 === 11) {
    for (const d of DIMS) {
      const dim = safe(() => world.getDimension(d));
      if (!dim) continue;
      for (const e of safe(() => dim.getEntities({ type: FX_ID })) ?? []) if (!fxLive.has(e.id)) safe(() => e.remove());
      for (const e of safe(() => dim.getEntities({ type: BEAM_ID })) ?? []) if (!fxLive.has(e.id)) safe(() => e.remove());
    }
  }
  const soul = safe(() => world.getDimension(SOUL));
  // a dormant guardian loaded again (a reload): straight back to its seat, no cinematic
  if (gTick % 40 === 3 && soul) {
    for (const e of safe(() => soul.getEntities({ type: WL, tags: [DORMANT] })) ?? []) {
      if (kaijus.has(e.id)) continue;
      const K = adopt(e);
      if (K) goDormant(K);
    }
  }
  if (gTick % 5 !== 0) return;
  for (const K of kaijus.values()) {
    if (K.D.id !== WL || !valid(K.e)) continue;
    if (K.state !== "intro" && safe(() => K.e.hasTag(DORMANT))) { goDormant(K); continue; }
    // nobody left to fight in the hall: back to the throne, wounds closed
    if ((K.state === "fight" || K.state === "transition") && hallLord(K)) {
      if (survivors(K.dim, CENTER, 70).length) K.mem.alone = 0;
      else if ((K.mem.alone = (K.mem.alone ?? 0) + 5) >= ALONE_TICKS && K.state === "fight") goDormant(K, true);
    }
  }
  // the guardian must be on his throne until he has fallen once (structure placed while nobody was near,
  // a /kill, a lost entity): watched only while someone stands in or near the hall
  if (gTick % 20 === 0 && soul && slainCount("witherlord") < 1) {
    const near = (safe(() => soul.getPlayers({ location: CENTER, maxDistance: 60 })) ?? []).length > 0;
    const placed = !!safe(() => world.getDynamicProperty(`vtx:site:${HALL.struct}`));
    if (near && placed && !lordNear(soul, CENTER, 160)) missing += 20;
    else missing = 0;
    if (missing >= 100) { missing = 0; spawnGuardian(soul); }
  }
}

// ---------------------------------------------------------------- register
registerKaiju({
  id: WL, part: PART_ID, corpse: CORPSE, data: DATA,
  name: "Wither Lord", nameColor: "§3", maxHp: MAX_HP, hasCharge: false,
  stageNames: ["", "§3Guardian of the Soulspire", "§bStage II", "§5Stage III"],
  stageTitles: { 2: ["§b§lSTAGE II", "§3The Court of Ash Answers"], 3: ["§5§lSTAGE III", "§dThe Eclipse of the Hollow Crown"] },
  bodyPart: "chest", headPart: "head", snoutPart: "heart",
  speed: [0.10, 0.10, 0.12, 0.14], walkCycle: 40, footfalls: {},
  closeIn: 7, leash: LEASH, stepUp: 3, stepDown: 6, probe: [3, 5], footprint: [-1.5, 0, 1.5], footprintSpread: 1.2, turn: 2.4,
  stompRadius: 3, stompDamage: 6,
  cooldown: { 1: [34, 56], 2: [26, 44], 3: [20, 34] },
  attacks: ATTACKS, choose, fallback,
  onStage, transitionTick, afterStage: (K, ph) => (ph === 2 ? "legion" : "eclipse"),
  passive, onPartHit,
  onDeath: (K) => { dropBeam(K); clearMinions(K.dim, K.pos); },
  sounds: { hurt: S.hurt },
  startIntro, tickIntro, deathTick, dropLoot, deathResumeAt: 120, globalTick,
});
registerArena({ name: "Throne Hall", dim: SOUL, boss: WL, from: { x: -64, z: 280 }, to: { x: 63, z: 407 } });
registerBossWaypoint(WL, { icon: "textures/ui/vorthanax/wp_witherlord", color: { red: 0.24, green: 0.78, blue: 0.75 } });

// ---------------------------------------------------------------- the codex page (after the other kaiju)
const at3 = (v) => `${Math.floor(v.x)}, ${Math.floor(v.y)}, ${Math.floor(v.z)}`;
registerCodexPage("bosses", { id: "boss:witherlord", order: 10, title: "The Wither Lord", icon: "textures/ui/vorthanax/wp_witherlord", body: () =>
  `§3§lThe Wither Lord§r §7- ${String(MAX_HP).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} health, three stages. The last emperor of the `
  + "Hollow Crown, who drank his court's soul fire: a hovering three-skulled monarch of black bone and plate, with a heart "
  + "of soul fire in an open cage of ribs.\n\n"
  + `§f§lWhere:§r§7 the §3Throne Hall§7 at the end of the Soulspire causeway (around ${at3(CENTER)}).\n`
  + "§f§lThe first time:§r§7 he is already there, cold on his throne. Walk into the hall (not in Creative) and he wakes. "
  + "If everyone leaves or falls, he returns to his throne and his wounds close.\n"
  + `§f§lAfter that:§r§7 use a §3Hollow Crown§7 within ${ALTAR_R} blocks of the altar before the throne (not on Peaceful).\n\n`
  + "§f§lHis attacks:§r\n"
  + "§3- Skull Barrage§7: left skull, right skull, then the crown spit wither skulls - keep moving sideways.\n"
  + "§3- Reaping Sweep§7: the scepter sweeps a wide arc in front of him.\n"
  + "§3- Grave Slam§7: his claw hits the floor and a shockwave rolls out - jump it.\n"
  + "§3- Soulfire Beam§7: the crowned skull draws the light in, then a beam rakes the floor in an arc.\n"
  + "§3- Legion§7: sigils open round you and wither skeletons climb out.\n"
  + "§b- Wither Mist§7 (II): mist settles round you. A Soul Well's ward burns it away.\n"
  + "§b- Chains§7 (II): a soul mark under your feet - step off it before the chain comes.\n"
  + "§5- Eclipse§7 (III): the hall goes dark and soul pillars rain. When the black sun breaks, stand in one of the "
  + "hall's four §3Soul Wells§7 - or under a roof.\n\n"
  + "§f§lTips:§r§7 the soul-fire heart takes double damage, the side skulls a little extra; the plate and pauldrons less. "
  + "Drink at the hall's wells: the Soulflame Ward stops his Wither.\n"
  + "§f§lDrops:§r§7 8-12 §3Dread Plate§7 (the Wither Lord armor), 16-24 Soul Embers, a piece of the Wither Lord armor "
  + "(the Crown-Helm the first time), a Nether Star, 2-3 Netherite Ingots, an Enchanted Golden Apple and 150,000 XP." });
