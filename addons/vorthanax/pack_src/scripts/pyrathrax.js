// PYRATHRAX, THE CALDERA HYDRA - the boss of the Ember Abyss.
// A low, six-legged volcanic hydra: a domed basalt shell with a smoking crown vent and two chimney vents,
// three long necks and a stubby tail. It never flies - it walks the Caldera floor, spits magma bombs, rakes
// the ground with a molten breath beam, calls up lava geysers and (later) a crown-borne meteor shower,
// burrows through the floor to burst up under its prey, and in stage III slams out a rolling lava wave.
// Every big attack is telegraphed by the magma glow climbing its necks (the glow overlay model:
// vorthanax:charge = how far it has climbed, vorthanax:heads = which necks / the crown, vorthanax:beam =
// how many segments of the breath beam are drawn). Bombs, meteors, geyser pillars, shockwave rings and the
// lava wave are drawn by the vorthanax:py_fx entity (geometry), layered with the py_* particles.
// Woken by an Abyssal Hydra Egg used at the altar of the Caldera (main.js routes the egg here).
// Runs on kaiju_core.js (movement, hitboxes, hazards, cinematics).
import { world, system, ItemStack, EntityDamageCause, EasingType, Difficulty } from "@minecraft/server";
import {
  NS, ABYSS, DIMS, SITES, V, add, sub, mul, len, norm, dist, hdist, lerpV, clamp, rand, randInt, wrapDeg, yawTo, dirFromYaw,
  rotY, safe, valid, particle, sound, rayDist, victims, centerOf, shake, consumeHeld, titleAll, markSlain, rivalryOn, groundBelow,
} from "./lib.js";
import {
  registerKaiju, adopt, kaijus, hurt, knock, solidAt, groundAt, segDist, addHazard,
  cinePlayers, lockPlayer, releaseAll, cam, skipCheck, easeInOut, beginIntro, finishIntro, lootFountain,
  summonBlocked, inAnyCinematic,
} from "./kaiju_core.js";
import { PYRATHRAX_DATA as DATA } from "./pyrathrax_pose_data.js";
import { bossNear } from "./main.js";
import { titanNear } from "./titan.js";
import { registerCodexPage } from "./codex.js";

const PYX = `${NS}:pyrathrax`;
const OLD = `${NS}:ember_hydra`;           // the retired Cinder Hydra (kept loadable for old worlds)
const OLD_CORPSE = `${NS}:corpse`;
const EGG = `${NS}:abyssal_egg`;
const FX_ID = `${NS}:py_fx`;
const ACT = DATA.actions;
const P_HEADS = `${NS}:heads`;
const P_BEAM = `${NS}:beam`;
const P_FX = `${NS}:fx`;
const P_CHARGE = `${NS}:charge`;
const FXK = { bomb: 1, meteor: 2, pillar: 3, ring: 4, wave: 5, flare: 6 };
const BEAM_SEG = 4.125;      // blocks per drawn beam segment (24 px at scale 2.75)
const BEAM_N = 14;
const BEAM_MAX = 56;
const MAX_HP = 3200;
const LEASH = 34;            // it never strays further than this from the lake it rose from
const ALTAR_R = 20;          // the egg works this close to the altar
const RISE_DEPTH = 12;
const RISE_TICKS = 70;       // py_anims.RISE (3.5 s)
const NECK_AT = [[1, 74], [2, 86], [0, 100]];   // py_anims.NECK_RISE: left, right, centre
const ROAR_AT = 116;         // py_anims.EMERGE_ROAR (5.8 s)
const FX = {
  flare: `${NS}:py_flare`, flareSmall: `${NS}:py_flare_small`, flash: `${NS}:py_flash`, ring: `${NS}:py_ring`,
  ringBig: `${NS}:py_ring_big`, embers: `${NS}:py_embers`, sparks: `${NS}:py_sparks`, smoke: `${NS}:py_smoke`,
  smokeBig: `${NS}:py_smoke_big`, debris: `${NS}:py_debris`, splash: `${NS}:py_splash`, dust: `${NS}:py_dust`,
  chargeIn: `${NS}:py_charge_in`, flameBurst: `${NS}:py_flame_burst`, heat: `${NS}:py_heat`, heatRing: `${NS}:py_heat_ring`,
  crack: `${NS}:py_crack`, warn: `${NS}:py_warn`, warnBig: `${NS}:py_warn_big`, pool: `${NS}:py_pool`,
  poolFlame: `${NS}:py_pool_flame`, column: `${NS}:py_column`, trail: `${NS}:py_trail`, trailSmoke: `${NS}:py_trail_smoke`,
  beamSpark: `${NS}:py_beam_spark`, cinders: `${NS}:py_cinders`,
};
const S = {
  roar: "vorthanax.py.roar", growl: "vorthanax.py.growl", hurt: "vorthanax.py.hurt", death: "vorthanax.py.death",
  charge: "vorthanax.py.charge", breath: "vorthanax.py.breath_loop", spit: "vorthanax.py.spit", impact: "vorthanax.py.impact",
  geyser: "vorthanax.py.geyser", step: "vorthanax.py.step", burrow: "vorthanax.py.burrow", emerge: "vorthanax.py.emerge",
  quake: "vorthanax.quake", boom: "vorthanax.boom",
};
const TRIPOD = { foot_l0: ["foot_l0", "foot_r1", "foot_l2"], foot_r0: ["foot_r0", "foot_l1", "foot_r2"] };

// ---------------------------------------------------------------- small helpers
function setHeads(K, n) {
  if (K.mem.heads !== n) { K.mem.heads = n; safe(() => K.e.setProperty(P_HEADS, n)); }
}
function setBeam(K, n) {
  n = clamp(Math.round(n), 0, BEAM_N);
  if (K.mem.beam !== n) { K.mem.beam = n; safe(() => K.e.setProperty(P_BEAM, n)); }
}
function calm(K) { setBeam(K, 0); setHeads(K, 0); K.setCharge(0); }
/** the ground (or lava surface) under a point */
function floorY(dim, p) {
  return groundAt(dim, p, 8, 30) ?? solidAt(dim, p, 8, 30) ?? p.y;
}
function ground(dim, p) { return V(p.x, floorY(dim, p), p.z); }
/** one of the effect models (bomb, meteor, geyser pillar, shockwave ring, lava wave, flare); removed after `life` ticks
 *  (any left over from before a reload are swept up by globalTick) */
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
function roar(K, pitch = 1.0) {
  const m = K.at("mouth0");
  sound(K.dim, S.roar, m, 10, pitch);
  sound(K.dim, S.growl, m, 6, pitch * 0.8);
  K.lastRoar = K.t;
}
/** a cinematic camera spot, lifted clear of the terraces */
function camAt(dim, p, clear = 2.5) {
  const g = groundAt(dim, p, 40, 60);
  return g !== undefined && p.y < g + clear ? V(p.x, g + clear, p.z) : p;
}
/** keep a point on the Caldera floor (within reach of its home) */
function inArena(K, p, r = LEASH + 6) {
  const off = V(p.x - K.home.x, 0, p.z - K.home.z);
  const d = len(off);
  return d > r ? V(K.home.x + off.x * (r / d), p.y, K.home.z + off.z * (r / d)) : p;
}
/** layered impact: flare, shockwave ring, sparks, embers, smoke and rock */
function blast(dim, g, big = false) {
  const at = V(g.x, g.y + 0.2, g.z);
  particle(dim, big ? FX.flare : FX.flareSmall, add(at, V(0, 1, 0)));
  particle(dim, FX.flash, add(at, V(0, 1, 0)));
  particle(dim, big ? FX.ringBig : FX.ring, at);
  particle(dim, FX.embers, at);
  particle(dim, FX.sparks, add(at, V(0, 0.6, 0)));
  particle(dim, FX.splash, at);
  particle(dim, FX.debris, at);
  particle(dim, big ? FX.smokeBig : FX.smoke, add(at, V(0, 1, 0)));
}
/** a patch of burning ground left by the bombs, the breath and the meteors */
function burnGround(K, g, life = 60, r = 2.6, dmg = 4) {
  return addHazard({ K, dim: K.dim, g, tick(h) {
    if (h.t % 5 === 1) {
      particle(h.dim, FX.pool, V(h.g.x, h.g.y + 0.08, h.g.z));
      particle(h.dim, FX.poolFlame, V(h.g.x, h.g.y + 0.1, h.g.z));
    }
    if (h.t % 10 === 0) {
      for (const v of victims(h.dim, h.g, r + 1.5)) {
        if (hdist(v.location, h.g) > r || Math.abs(v.location.y - h.g.y) > 2) continue;
        hurt(h.K, v, dmg, EntityDamageCause.fire, 2);
      }
    }
    return h.t >= life;
  } });
}

// ---------------------------------------------------------------- magma bombs (the volley)
function lob(K, from, to, dmg) {
  const dim = K.dim;
  const D = hdist(from, to);
  const T = Math.round(clamp(12 + D * 0.4, 14, 32));
  const apex = 4 + D * 0.22;
  particle(dim, FX.warn, V(to.x, to.y + 0.1, to.z));
  const e = spawnFx(dim, FXK.bomb, from, rand(0, 360), T + 4);
  return addHazard({ K, dim, e, from, to, T, apex, hit: new Set(), tick(h) {
    const k = h.t / h.T;
    if (h.t < h.T) {
      const p = add(lerpV(h.from, h.to, k), V(0, h.apex * 4 * k * (1 - k), 0));
      if (valid(h.e)) safe(() => h.e.teleport(p, { dimension: h.dim, keepVelocity: false, checkForBlocks: false }));
      particle(h.dim, FX.trail, p);
      if (h.t % 2 === 0) particle(h.dim, FX.trailSmoke, p);
      if (h.t === Math.floor(h.T / 2)) particle(h.dim, FX.warn, V(h.to.x, h.to.y + 0.1, h.to.z));
      return false;
    }
    if (valid(h.e)) safe(() => h.e.remove());
    const g = h.to;
    blast(h.dim, g);
    spawnFx(h.dim, FXK.flare, V(g.x, g.y + 0.5, g.z), rand(0, 360), 12);
    sound(h.dim, S.impact, g, 8, rand(0.9, 1.1));
    shake(h.dim, g, 26, 0.35, 0.5);
    for (const v of victims(h.dim, g, 4.5)) {
      if (h.hit.has(v.id) || v.location.y > g.y + 4) continue;
      h.hit.add(v.id);
      hurt(h.K, v, dmg, EntityDamageCause.fire, 4);
      knock(v, g, 1.2, 0.5);
    }
    burnGround(h.K, g, 60);
    return true;
  } });
}

// ---------------------------------------------------------------- lava geysers
const GEY_WARN = 18;
function geyser(K, at, delay, from, dmg) {
  return addHazard({ K, dim: K.dim, at, delay, from, dmg, hit: new Set(), tick(h) {
    const t = h.t - h.delay;
    const dim = h.dim;
    if (t < 1) return false;
    if (t === 1) {
      h.g = ground(dim, h.at);
      sound(dim, "random.fizz", h.g, 3, 0.6);
    }
    if (t <= GEY_WARN) {
      // a glowing crack races from its feet to the spot, then the spot boils
      if (t % 2 === 1) {
        const c = lerpV(h.from, h.g, Math.min(1, (t / GEY_WARN) * 1.5));
        particle(dim, FX.crack, V(c.x, floorY(dim, c) + 0.1, c.z));
      }
      if (t % 6 === 1) particle(dim, FX.warn, V(h.g.x, h.g.y + 0.1, h.g.z));
      if (t === GEY_WARN - 4) particle(dim, FX.embers, h.g);
      return false;
    }
    const g = h.g;
    if (t === GEY_WARN + 1) {
      spawnFx(dim, FXK.pillar, g, rand(0, 360), 32);
      particle(dim, FX.flare, add(g, V(0, 1.5, 0)));
      particle(dim, FX.splash, add(g, V(0, 0.5, 0)));
      particle(dim, FX.smokeBig, add(g, V(0, 4, 0)));
      particle(dim, FX.ring, V(g.x, g.y + 0.2, g.z));
      sound(dim, S.geyser, g, 8, rand(0.85, 1.1));
      shake(dim, g, 24, 0.4, 0.6);
    }
    if (t % 3 === 0) particle(dim, FX.column, V(g.x, g.y + 0.2, g.z));
    if (t % 5 === 0) particle(dim, FX.embers, add(g, V(0, 3, 0)));
    for (const v of victims(dim, add(g, V(0, 4, 0)), 7)) {
      if (h.hit.has(v.id) || hdist(v.location, g) > 2.4 || v.location.y < g.y - 1 || v.location.y > g.y + 10) continue;
      h.hit.add(v.id);
      hurt(h.K, v, h.dmg, EntityDamageCause.fire, 4);
      if (v.typeId === "minecraft:player") safe(() => v.applyKnockback({ x: rand(-0.3, 0.3), z: rand(-0.3, 0.3) }, 1.2));
      else knock(v, add(g, V(rand(-1, 1), 0, rand(-1, 1))), 0.3, 1.4);
    }
    return t >= GEY_WARN + 28;
  } });
}

// ---------------------------------------------------------------- meteors from the crown
const MET_WARN = 30, MET_FALL = 12, MET_H = 40;
function meteor(K, at, dmg) {
  return addHazard({ K, dim: K.dim, at, dmg, hit: new Set(), tick(h) {
    const dim = h.dim;
    if (h.t === 1) {
      h.g = ground(dim, h.at);
      h.drift = rotY(V(0, 0, 9), rand(0, 360));
    }
    const g = h.g;
    if (h.t < MET_WARN && h.t % 6 === 1) particle(dim, FX.warnBig, V(g.x, g.y + 0.1, g.z));
    const t0 = MET_WARN - MET_FALL;
    if (h.t === t0) {
      h.e = spawnFx(dim, FXK.meteor, add(g, add(h.drift, V(0, MET_H, 0))), rand(0, 360), MET_FALL + 4);
      sound(dim, "vorthanax.py.spit", add(g, V(0, 20, 0)), 6, 0.5);
    }
    if (h.t > t0 && h.t < MET_WARN) {
      const k = (h.t - t0) / MET_FALL;
      const p = add(g, add(mul(h.drift, 1 - k), V(0, MET_H * (1 - k), 0)));
      if (valid(h.e)) safe(() => h.e.teleport(p, { dimension: dim, keepVelocity: false, checkForBlocks: false }));
      particle(dim, FX.trail, p);
      particle(dim, FX.trailSmoke, add(p, V(0, 1.5, 0)));
      return false;
    }
    if (h.t < MET_WARN) return false;
    if (valid(h.e)) safe(() => h.e.remove());
    blast(dim, g, true);
    spawnFx(dim, FXK.flare, V(g.x, g.y + 0.5, g.z), rand(0, 360), 14);
    spawnFx(dim, FXK.ring, V(g.x, g.y + 0.15, g.z), 0, 16);
    sound(dim, S.impact, g, 10, rand(0.7, 0.85));
    sound(dim, S.boom, g, 8, rand(0.8, 1.0));
    shake(dim, g, 40, 0.6, 0.8);
    for (const v of victims(dim, g, 5.5)) {
      if (h.hit.has(v.id) || hdist(v.location, g) > 5 || v.location.y > g.y + 5) continue;
      h.hit.add(v.id);
      hurt(h.K, v, h.dmg, EntityDamageCause.fire, 5);
      knock(v, g, 1.6, 0.8);
    }
    burnGround(h.K, g, 80, 3.2);
    return true;
  } });
}

// ---------------------------------------------------------------- the lava wave (stage III)
const WAVE_R0 = 3, WAVE_MAX = 41;
function lavaWave(K, g, hit) {
  return addHazard({ K, dim: K.dim, g, r: WAVE_R0, hit, tick(h) {
    h.r += 1.0;
    if (h.t % 2 === 0) {
      const n = Math.min(22, 8 + Math.floor(h.r / 2));
      for (let k = 0; k < n; k++) {
        const p = add(h.g, rotY(V(0, 0, h.r), (k / n) * 360 + h.t * 5));
        const gy = groundAt(h.dim, p, 4, 8);
        if (gy === undefined) continue;
        particle(h.dim, k % 2 ? FX.splash : FX.embers, V(p.x, gy + 0.2, p.z));
      }
    }
    for (const v of victims(h.dim, h.g, h.r + 2)) {
      if (h.hit.has(v.id)) continue;
      const d = hdist(v.location, h.g);
      if (Math.abs(d - h.r) > 1.6 || Math.abs(v.location.y - h.g.y) > 3) continue;
      if (v.typeId === "minecraft:player" && !safe(() => v.isOnGround)) continue;   // jump it
      h.hit.add(v.id);
      hurt(h.K, v, 20, EntityDamageCause.fire, 4);
      knock(v, h.g, 1.6, 0.7);
    }
    return h.r >= WAVE_MAX;
  } });
}

// ---------------------------------------------------------------- burrowing
const BURROW_DEPTH = 12;
function place(K, p, yaw) {
  K.yaw = yaw;
  safe(() => K.e.teleport(p, { dimension: K.dim, rotation: { x: 0, y: yaw }, keepVelocity: false, checkForBlocks: false }));
}
function burrowGoal(K) {
  const g = inArena(K, K.lead(16), LEASH);
  return V(g.x, K.pos.y, g.z);
}

// ---------------------------------------------------------------- attacks
const ROAR_BLAST = 12;                                   // py_anims roar: 0.6 s
const BITES = [[0, 10], [1, 16], [2, 22]];                // py_anims.BITE_AT (+1 tick for the lunge to land)
const VOLLEY = [[1, 16], [0, 30], [2, 44]];               // py_anims.VOLLEY_AT
const VOLLEY_CHG = 11;                                    // py_anims.VOLLEY_CHARGE
const SW_CHARGE = 48, SW_FIRE = 104;                      // py_anims.SWEEP_CHARGE / SWEEP_FIRE
const GEY_SLAM = 22;                                      // py_anims.GEYSER_SLAM
const WAVE_SLAM = 35;                                     // py_anims.WAVE_SLAM
const MET_AT = [24, 36, 48];                              // py_anims.METEOR_AT

const ATTACKS = {
  /** rears all three heads and bellows a blast of heat: everything near is staggered and singed */
  roar: { act: ACT.roar, len: 52, turn: 1.0, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, K.targetPos()) };
    if (a.t === 3) sound(dim, S.growl, K.at("mouth0"), 6, 0.8);
    if (a.t < ROAR_BLAST) { setHeads(K, 15); K.setCharge(Math.min(6, 1 + Math.floor(a.t / 2))); }
    if (a.t === ROAR_BLAST) {
      roar(K, 0.95);
      K.setCharge(8);
      shake(dim, K.pos, 80, 0.6, 2.0);
      for (let h = 0; h < 3; h++) { particle(dim, FX.heatRing, K.at(`mouth${h}`)); particle(dim, FX.heat, K.at(`mouth${h}`)); }
      const g = ground(dim, K.at("chest"));
      spawnFx(dim, FXK.ring, V(g.x, g.y + 0.2, g.z), 0, 18);
      particle(dim, FX.ringBig, V(g.x, g.y + 0.2, g.z));
      for (const v of victims(dim, K.pos, 32)) {
        safe(() => v.addEffect("slowness", 80, { amplifier: 1 }));
        if (dist(v.location, K.pos) < 18) { knock(v, K.pos, 1.6, 0.5); hurt(K, v, 6, EntityDamageCause.fire, 3); }
      }
    }
    if (a.t > ROAR_BLAST && a.t < 40 && a.t % 4 === 0) particle(dim, FX.smoke, K.at(`mouth${a.t % 3}`));
    if (a.t === 44) calm(K);
  }, end(K) { calm(K); } },

  /** TRIPLE SNAP: centre, left and right heads lunge down one after another at whatever stands ahead */
  bite: { act: ACT.bite, len: 36, turn: 1.6, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: a.t < 8 ? yawTo(K.pos, K.targetPos()) : undefined };
    if (a.t === 2) sound(dim, S.growl, K.at("mouth0"), 6, 1.1);
    for (const [h, at] of BITES) {
      if (a.t === at - 4) sound(dim, S.growl, K.at(`mouth${h}`), 4, 1.4);
      if (a.t !== at) continue;
      const m = K.at(`mouth${h}`);
      const gy = floorY(dim, m);
      sound(dim, S.impact, m, 6, 1.6);
      particle(dim, FX.flameBurst, m);
      particle(dim, FX.sparks, m);
      particle(dim, FX.flareSmall, m);
      if (m.y - gy < 9) { particle(dim, FX.dust, V(m.x, gy + 0.1, m.z)); particle(dim, FX.debris, V(m.x, gy + 0.2, m.z)); }
      for (const v of victims(dim, V(m.x, gy + 2, m.z), 12)) {
        const c = centerOf(v);
        if (a.hit.has(`${h}:${v.id}`) || hdist(c, m) > 4.5 || c.y > m.y + 2.5 || c.y < gy - 1.5) continue;
        a.hit.add(`${h}:${v.id}`);
        hurt(K, v, 18, EntityDamageCause.entityAttack, 2);
        knock(v, K.pos, 1.4, 0.45);
        particle(dim, FX.flash, c);
      }
    }
  } },

  /** MAGMA VOLLEY: the glow climbs one neck at a time and each head lobs a magma bomb (left, centre, right) */
  volley: { act: ACT.volley, len: 60, turn: 1.2, start(K, a) {
    a.shot = 0;
    sound(K.dim, S.growl, K.at("mouth0"), 6, 0.9);
  }, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, K.targetPos()) };
    for (const [h, ft] of VOLLEY) {
      if (a.t > ft - VOLLEY_CHG && a.t < ft) {
        setHeads(K, 1 << h);
        K.setCharge(Math.min(7, 1 + Math.floor(((a.t - (ft - VOLLEY_CHG)) * 7) / VOLLEY_CHG)));
        if (a.t % 3 === 0) particle(dim, FX.chargeIn, K.at(`mouth${h}`));
      }
      if (a.t === ft - VOLLEY_CHG + 1) sound(dim, S.charge, K.at(`mouth${h}`), 5, 1.5);
      if (a.t === ft) {
        const m = K.at(`mouth${h}`);
        K.setCharge(8);
        sound(dim, S.spit, m, 8, rand(0.9, 1.1));
        particle(dim, FX.flameBurst, m);
        particle(dim, FX.flareSmall, m);
        particle(dim, FX.smoke, m);
        // the first bomb goes where the target is heading, the others bracket it
        const lead = K.lead(18);
        const f = norm(V(lead.x - m.x, 0, lead.z - m.z));
        const side = V(f.z, 0, -f.x);
        const off = a.shot === 0 ? V(0, 0, 0) : mul(side, (a.shot === 1 ? -1 : 1) * rand(3, 5.5));
        const to = ground(dim, inArena(K, add(lead, add(off, mul(f, rand(-2, 2))))));
        lob(K, m, to, 16);
        a.shot++;
      }
      if (a.t === ft + 3) { K.setCharge(0); setHeads(K, 0); }
    }
  }, end(K) { calm(K); } },

  /** MOLTEN BREATH: the glow climbs the centre neck (2.4 s), then a beam of molten fire rakes the ground */
  sweep: { act: ACT.sweep, len: 120, turn: 0.7, start(K, a) {
    a.aim = K.lead(20);
    a.lit = 0;
    sound(K.dim, S.charge, K.at("mouth0"), 10, 0.9);
    sound(K.dim, S.growl, K.at("mouth0"), 6, 0.7);
  }, tick(K, a) {
    const dim = K.dim;
    if (a.t < SW_CHARGE) {
      if (K.hasTarget()) a.aim = lerpV(a.aim, K.lead(16), 0.15);
      K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, a.aim) };
      setHeads(K, 1);
      const lvl = Math.min(7, 1 + Math.floor((a.t * 7) / (SW_CHARGE - 6)));
      K.setCharge(lvl);
      while (a.lit < lvl) {
        a.lit++;
        const p = lerpV(K.at("chest"), K.at("mouth0"), a.lit / 7);
        particle(dim, FX.flareSmall, p);
        sound(dim, "random.fizz", p, 1.5, 0.6 + a.lit * 0.1);
      }
      if (a.t > 24 && a.t % 3 === 0) particle(dim, FX.chargeIn, K.at("mouth0"));
      if (a.t % 12 === 0) shake(dim, K.pos, 40, 0.1 + a.t / 300, 0.6);
      return;
    }
    K.desired = { vel: V(0, 0, 0), face: undefined };
    if (a.t === SW_CHARGE) {
      const m = K.at("mouth0");
      setHeads(K, 9);
      K.setCharge(8);
      sound(dim, S.breath, m, 10, 1.0);
      sound(dim, S.roar, m, 8, 1.2);
      sound(dim, S.boom, m, 6, 1.1);
      shake(dim, K.pos, 80, 0.6, 2.6);
      particle(dim, FX.flare, m);
      particle(dim, FX.flash, m);
    }
    if (a.t <= SW_FIRE) {
      const m = K.at("mouth0");
      let dir = norm(sub(K.at("aim0"), m));
      if (len(dir) < 0.5) dir = dirFromYaw(K.yaw);
      const L = rayDist(dim, m, dir, BEAM_MAX);
      const end = add(m, mul(dir, L));
      setBeam(K, Math.ceil(L / BEAM_SEG));
      particle(dim, FX.beamSpark, lerpV(m, end, Math.random()));
      if (a.t % 2 === 0) { particle(dim, FX.flareSmall, end); particle(dim, FX.sparks, end); }
      if (a.t % 4 === 0) { particle(dim, FX.splash, end); particle(dim, FX.embers, end); particle(dim, FX.flameBurst, m); }
      if (a.t % 6 === 0) {
        particle(dim, FX.smoke, add(end, V(0, 1, 0)));
        const g = ground(dim, end);
        if (L < BEAM_MAX - 0.5 && (!a.lastPool || hdist(a.lastPool, g) > 2.2)) { a.lastPool = g; burnGround(K, g, 70); }
      }
      if (a.t % 20 === 8) sound(dim, S.breath, m, 9, 1.0);
      if (a.t % 4 === 0) {
        for (const v of victims(dim, lerpV(m, end, 0.5), L / 2 + 3)) {
          const c = centerOf(v);
          if (segDist(c, m, end) < 2.4) hurt(K, v, 8, EntityDamageCause.fire, 4);
          else if (dist(c, end) < 3.5) hurt(K, v, 5, EntityDamageCause.fire, 3);
        }
      }
    }
    if (a.t === SW_FIRE + 1) {
      setBeam(K, 0);
      setHeads(K, 1);
      K.setCharge(3);
      particle(dim, FX.smoke, K.at("mouth0"));
      sound(dim, S.growl, K.at("mouth0"), 6, 0.7);
    }
    if (a.t === SW_FIRE + 6) calm(K);
  }, end(K) { calm(K); } },

  /** LAVA GEYSERS: rears and slams both front feet down - glowing cracks race out and lava columns erupt */
  geysers: { act: ACT.geysers, len: 44, turn: 1.4, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: a.t < 12 ? yawTo(K.pos, K.targetPos()) : undefined };
    if (a.t === 3) sound(dim, S.growl, K.at("mouth0"), 6, 0.85);
    if (a.t < GEY_SLAM) { setHeads(K, 8); K.setCharge(Math.min(4, 1 + Math.floor(a.t / 5))); }
    if (a.t === GEY_SLAM) {
      const fl = ground(dim, K.at("foot_l0")), fr = ground(dim, K.at("foot_r0"));
      const mid = lerpV(fl, fr, 0.5);
      for (const g of [fl, fr]) {
        particle(dim, FX.ring, V(g.x, g.y + 0.2, g.z));
        particle(dim, FX.dust, g);
        particle(dim, FX.debris, g);
        particle(dim, FX.crack, V(g.x, g.y + 0.1, g.z));
      }
      spawnFx(dim, FXK.ring, V(mid.x, mid.y + 0.2, mid.z), 0, 18);
      sound(dim, S.impact, mid, 10, 0.75);
      sound(dim, S.quake, mid, 10, 0.8);
      shake(dim, mid, 60, 0.8, 1.2);
      for (const v of victims(dim, mid, 7)) { if (!a.hit.has(v.id)) { a.hit.add(v.id); hurt(K, v, 14); knock(v, mid, 1.6, 0.7); } }
      const n = 3 + 2 * K.phase;
      const tp = K.targetPos();
      for (let i = 0; i < n; i++) {
        const at = i === 0 ? K.lead(14) : add(tp, rotY(V(0, 0, rand(4, 11)), rand(0, 360)));
        geyser(K, inArena(K, at), i * 4, mid, 16);
      }
    }
    if (a.t === GEY_SLAM + 8) calm(K);
  }, end(K) { calm(K); } },

  /** stage III - LAVA WAVE: the whole shell glows, rears and crashes down: a ring of lava rolls out (jump it) */
  wave: { act: ACT.wave, len: 60, turn: 0.8, start(K) {
    K.mem.lastWave = K.t;
    sound(K.dim, S.charge, K.at("chest"), 10, 0.7);
  }, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: a.t < 16 ? yawTo(K.pos, K.targetPos()) : undefined };
    if (a.t < WAVE_SLAM) {
      setHeads(K, 8);
      K.setCharge(Math.min(8, 1 + Math.floor((a.t * 8) / (WAVE_SLAM - 4))));
      if (a.t % 4 === 0) particle(dim, FX.embers, K.at(a.t % 8 ? "chim1" : "chim2"));
      if (a.t % 10 === 0) shake(dim, K.pos, 50, 0.2 + a.t / 120, 0.6);
      if (a.t === 10) sound(dim, S.growl, K.at("mouth0"), 8, 0.7);
    }
    if (a.t === WAVE_SLAM) {
      const g = ground(dim, K.pos);
      sound(dim, S.impact, g, 10, 0.6);
      sound(dim, S.quake, g, 10, 0.6);
      sound(dim, S.boom, g, 10, 0.55);
      sound(dim, S.roar, K.at("mouth0"), 8, 1.25);
      shake(dim, K.pos, 100, 1.0, 2.0);
      spawnFx(dim, FXK.wave, V(g.x, g.y + 0.1, g.z), K.yaw, 40);
      particle(dim, FX.ringBig, V(g.x, g.y + 0.3, g.z));
      particle(dim, FX.flare, K.at("chest"));
      particle(dim, FX.smokeBig, K.at("crown"));
      for (const v of victims(dim, K.pos, 9)) { if (!a.hit.has(v.id)) { a.hit.add(v.id); hurt(K, v, 16, EntityDamageCause.fire, 3); knock(v, K.pos, 2.0, 0.8); } }
      lavaWave(K, g, a.hit);
    }
    if (a.t === WAVE_SLAM + 10) calm(K);
  }, end(K) { calm(K); } },

  /** stage II+ - CROWN ERUPTION: the volcanic crown erupts three times and burning rocks rain down on marked spots */
  meteor: { act: ACT.meteor, len: 64, turn: 1.0, start(K) {
    K.mem.lastMeteor = K.t;
    sound(K.dim, S.charge, K.at("crown"), 10, 0.8);
  }, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, K.targetPos()) };
    setHeads(K, 8);
    if (a.t < MET_AT[0]) K.setCharge(Math.min(8, 1 + Math.floor(a.t / 3)));
    for (const at of MET_AT) {
      if (a.t !== at) continue;
      const c = K.at("crown");
      particle(dim, FX.column, c);
      particle(dim, FX.flare, add(c, V(0, 2, 0)));
      particle(dim, FX.embers, c);
      particle(dim, FX.smokeBig, add(c, V(0, 3, 0)));
      sound(dim, S.geyser, c, 10, 0.7);
      sound(dim, S.boom, c, 8, 1.2);
      shake(dim, K.pos, 60, 0.4, 0.6);
      const n = 2 + K.phase;
      const tp = K.targetPos();
      for (let i = 0; i < n; i++) {
        const p = i === 0 ? K.lead(30) : i === n - 1 && K.phase >= 3
          ? add(K.home, rotY(V(0, 0, rand(8, LEASH)), rand(0, 360))) : add(tp, rotY(V(0, 0, rand(3, 12)), rand(0, 360)));
        meteor(K, inArena(K, p), 22);
      }
    }
    if (a.t === 56) calm(K);
  }, end(K) { calm(K); } },

  /** stage II+ - BURROW: digs into the Caldera floor, tunnels under its prey (a glowing trail on the surface)
   *  and bursts up beneath it. It is invulnerable while underground. */
  burrow: { act: ACT.burrow, len: 400, turn: 0, start(K, a) {
    K.mem.lastBurrow = K.t;
    a.hold = true;
    a.stage = 0;
    a.p = V(K.pos.x, K.pos.y, K.pos.z);
    a.y0 = K.pos.y;
    a.surf = floorY(K.dim, K.pos);
    a.yaw = K.yaw;
    safe(() => K.e.setDynamicProperty("vtx:under", true));
    sound(K.dim, S.burrow, K.pos, 10, 0.9);
    sound(K.dim, S.growl, K.at("mouth0"), 6, 0.75);
  }, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: undefined };
    if (a.stage === 0) {                       // digging in
      if (a.t === 6) safe(() => K.e.triggerEvent(`${NS}:make_invulnerable`));
      const k = clamp((a.t - 4) / 28, 0, 1);
      place(K, V(a.p.x, a.y0 - BURROW_DEPTH * k * k, a.p.z), a.yaw);
      if (a.t % 2 === 0) {
        const p = add(a.p, rotY(V(0, 0, rand(4, 10)), rand(0, 360)));
        const g = ground(dim, p);
        particle(dim, a.t % 4 ? FX.dust : FX.debris, V(g.x, g.y + 0.2, g.z));
        particle(dim, FX.crack, V(g.x, g.y + 0.1, g.z));
      }
      if (a.t % 8 === 0) { sound(dim, S.quake, a.p, 8, 0.7); shake(dim, a.p, 50, 0.4, 0.5); particle(dim, FX.splash, ground(dim, a.p)); }
      if (a.t >= 32) { a.stage = 1; a.t1 = a.t; a.goal = burrowGoal(K); }
      return;
    }
    if (a.stage === 1) {                       // tunnelling: a glowing trail of cracks on the surface
      if ((a.t - a.t1) % 10 === 0) a.goal = burrowGoal(K);
      const d = hdist(a.p, a.goal);
      const dir = norm(V(a.goal.x - a.p.x, 0, a.goal.z - a.p.z));
      const step = Math.min(0.7, d);
      a.p = add(V(a.p.x, a.surf, a.p.z), mul(dir, step));
      const g = ground(dim, V(a.p.x, a.surf + 4, a.p.z));
      a.surf = g.y;
      if (len(dir) > 0.1) a.yaw = yawTo(V(0, 0, 0), dir);
      place(K, V(a.p.x, g.y - BURROW_DEPTH, a.p.z), a.yaw);
      if (a.t % 2 === 0) particle(dim, FX.crack, V(g.x + rand(-1.5, 1.5), g.y + 0.1, g.z + rand(-1.5, 1.5)));
      if (a.t % 4 === 0) { particle(dim, FX.embers, V(g.x, g.y + 0.2, g.z)); particle(dim, FX.dust, g); }
      if (a.t % 10 === 0) { sound(dim, S.quake, g, 8, 0.8); shake(dim, g, 30, 0.3, 0.6); }
      if (d < 1 || a.t - a.t1 > 70) { a.stage = 2; a.t2 = a.t; a.g = g; sound(dim, S.growl, g, 8, 0.6); }
      return;
    }
    if (a.stage === 2) {                       // the ground above it glows: get clear
      const g = a.g;
      if ((a.t - a.t2) % 4 === 0) particle(dim, FX.warnBig, V(g.x, g.y + 0.1, g.z));
      if ((a.t - a.t2) % 2 === 0) particle(dim, FX.crack, add(g, rotY(V(0, 0.1, rand(1, 6)), rand(0, 360))));
      if ((a.t - a.t2) % 6 === 0) shake(dim, g, 40, 0.5, 0.5);
      if (a.t - a.t2 >= 16) {
        a.stage = 3;
        a.t3 = a.t;
        a.yaw = yawTo(g, K.targetPos());
        K.setAction(ACT.surface);
        // ERUPTION
        blast(dim, g, true);
        spawnFx(dim, FXK.pillar, g, rand(0, 360), 32);
        spawnFx(dim, FXK.flare, V(g.x, g.y + 1, g.z), 0, 14);
        spawnFx(dim, FXK.ring, V(g.x, g.y + 0.2, g.z), 0, 18);
        sound(dim, S.emerge, g, 10, 1.0);
        sound(dim, S.boom, g, 10, 0.7);
        sound(dim, S.roar, g, 8, 1.1);
        shake(dim, g, 80, 0.9, 1.4);
        for (const v of victims(dim, add(g, V(0, 2, 0)), 8)) {
          if (a.hit.has(v.id) || hdist(v.location, g) > 7.5) continue;
          a.hit.add(v.id);
          hurt(K, v, 26, EntityDamageCause.fire, 4);
          knock(v, g, 1.8, 1.2);
        }
      }
      return;
    }
    if (a.stage === 3) {                       // bursting out
      const k = clamp((a.t - a.t3) / 10, 0, 1);
      place(K, V(a.p.x, a.g.y - BURROW_DEPTH * (1 - k) * (1 - k), a.p.z), a.yaw);
      if ((a.t - a.t3) % 3 === 0) particle(dim, FX.splash, add(a.g, rotY(V(0, 0.3, rand(2, 7)), rand(0, 360))));
      if (k >= 1) {
        a.stage = 4;
        a.hold = false;
        a.len = a.t + 30;
        safe(() => K.e.triggerEvent(`${NS}:make_vulnerable`));
        safe(() => K.e.setDynamicProperty("vtx:under", undefined));
      }
    }
  }, end(K, a) {
    if (a && a.stage !== undefined && a.stage < 4) {
      const g = a.p ? ground(K.dim, V(a.p.x, (a.surf ?? K.pos.y) + 4, a.p.z)) : ground(K.dim, K.pos);
      place(K, g, a.yaw ?? K.yaw);
    }
    safe(() => K.e.triggerEvent(`${NS}:make_vulnerable`));
    safe(() => K.e.setDynamicProperty("vtx:under", undefined));
  } },
};

// ---------------------------------------------------------------- choosing
function choose(K, d, add_) {
  const tp = K.targetPos();
  const ang = Math.abs(K.angleTo(tp));
  const f = K.frameOf(tp);
  if (ang < 45 && f.ahead > 11 && f.ahead < 28 && f.side < 10) add_("bite", 5);
  if (ang < 70 && d > 12 && d < 52) add_("volley", 3);
  if (ang < 40 && d > 18 && d < 46) add_("sweep", d > 24 ? 4 : 2);
  if (d < 44) add_("geysers", ang > 70 ? 4 : 2);
  if (K.phase >= 2 && K.t - (K.mem.lastMeteor ?? -9999) > 360) add_("meteor", 3);
  if (K.phase >= 2 && K.t - (K.mem.lastBurrow ?? -9999) > 480 && (d > 22 || ang > 100)) add_("burrow", 3);
  if (K.phase >= 3 && d < 38 && K.t - (K.mem.lastWave ?? -9999) > 300) add_("wave", 5);
  if (K.t - K.lastRoar > 600 && ang < 60) add_("roar", 1);
}
function fallback(K) {
  return hdist(K.pos, K.targetPos()) < 44 ? "geysers" : undefined;
}

// ---------------------------------------------------------------- stages + passive
function onStage(K, ph) {
  roar(K, ph === 3 ? 0.8 : 0.9);
  shake(K.dim, K.pos, 90, 0.8, 2.4);
  setHeads(K, 15);
  K.setCharge(8);
  for (let h = 0; h < 3; h++) { particle(K.dim, FX.flare, K.at(`mouth${h}`)); particle(K.dim, FX.heatRing, K.at(`mouth${h}`)); }
  particle(K.dim, FX.column, K.at("crown"));
  particle(K.dim, FX.smokeBig, K.at("crown"));
  const g = ground(K.dim, K.pos);
  particle(K.dim, FX.ringBig, V(g.x, g.y + 0.3, g.z));
  spawnFx(K.dim, FXK.ring, V(g.x, g.y + 0.2, g.z), 0, 18);
}
function transitionTick(K, t) {
  if (t > 10 && t < 50 && t % 4 === 0) {
    particle(K.dim, FX.embers, K.at(["crown", "chim1", "chim2", "chest"][randInt(0, 3)]));
    particle(K.dim, FX.smoke, add(K.body, V(rand(-6, 6), rand(0, 8), rand(-6, 6))));
  }
  if (t === 26 && K.phase >= 3) {
    particle(K.dim, FX.column, K.at("crown"));
    particle(K.dim, FX.flare, K.at("crown"));
    sound(K.dim, S.geyser, K.at("crown"), 10, 0.6);
  }
  if (t === 50) calm(K);
}
function passive(K) {
  if (K.phase >= 2 && K.t % 24 === 0) particle(K.dim, FX.smoke, K.at(K.t % 48 ? "chim1" : "chim2"));
  if (K.phase >= 3) {
    if (K.t % 6 === 0) particle(K.dim, FX.cinders, add(K.at("crown"), V(rand(-3, 3), rand(0, 3), rand(-3, 3))));
    if (K.t % 30 === 0) particle(K.dim, FX.embers, K.at("crown"));
  }
}
function onFootfall(K, p, limb) {
  sound(K.dim, S.step, p, 8, rand(0.85, 1.05));
  for (const f of TRIPOD[limb] ?? [limb]) particle(K.dim, FX.dust, ground(K.dim, K.at(f)));
}
function onPartHit(K, def, part) {
  if (!def) return;
  if (def.name.startsWith("throat")) {
    particle(K.dim, FX.flareSmall, centerOf(part));
    particle(K.dim, FX.embers, centerOf(part));
    sound(K.dim, S.hurt, centerOf(part), 4, 1.3);
  } else if (def.mult < 1 && K.t - (K.mem.lastClank ?? -99) > 6) {
    K.mem.lastClank = K.t;
    particle(K.dim, FX.sparks, centerOf(part));
    sound(K.dim, "random.anvil_land", centerOf(part), 0.4, 1.6);
  }
}

// ---------------------------------------------------------------- the entrance: it rises out of the magma lake
function startSummon(player, L, altarAt) {
  const dim = player.dimension;
  const F = norm(V(altarAt.x - L.x, 0, altarAt.z - L.z));     // it rises facing the altar
  const fwd = len(F) > 0.1 ? F : V(0, 0, 1);
  const R = rotY(fwd, 90);
  const players = cinePlayers(dim, L, 120);
  const owner = `py_summon:${system.currentTick}`;
  for (const p of players) lockPlayer(p, owner);
  let t = 0;
  const id = system.runInterval(() => {
    t++;
    try {
      skipCheck(players, owner, t, 20);
      if (t === 1) {
        cam(players, add(player.location, V(0, 1.6, 0)), add(altarAt, V(0, 0.5, 0)), 0);
        cam(players, camAt(dim, add(add(add(L, mul(fwd, 40)), mul(R, 18)), V(0, 15, 0))), add(L, V(0, 1, 0)), 3.0);
        particle(dim, FX.flare, V(altarAt.x, altarAt.y + 1, altarAt.z));
        particle(dim, FX.ring, V(altarAt.x, altarAt.y + 0.2, altarAt.z));
        sound(dim, S.charge, altarAt, 6, 0.7);
      }
      // the lake boils
      if (t % 2 === 0) {
        const p = add(L, rotY(V(0, 0, rand(0, 7 + t / 12)), rand(0, 360)));
        particle(dim, FX.splash, V(p.x, floorY(dim, p) + 0.2, p.z));
      }
      if (t % 4 === 0) particle(dim, FX.embers, add(L, rotY(V(0, 0.5, rand(0, 8)), rand(0, 360))));
      if (t > 16 && t % 5 === 0) particle(dim, FX.smoke, add(L, rotY(V(0, 1, rand(0, 9)), rand(0, 360))));
      if (t % 15 === 0) {
        sound(dim, S.quake, L, 10, 0.5 + t / 150);
        sound(dim, S.geyser, L, 8, 0.5 + t / 200);
        shake(dim, L, 110, 0.12 + t / 200, 1.0);
      }
      if (t === 30) sound(dim, S.growl, L, 10, 0.6);
      if (t === 50) {
        sound(dim, S.boom, L, 10, 0.6);
        particle(dim, FX.flare, add(L, V(0, 1, 0)));
        for (let k = 0; k < 8; k++) particle(dim, FX.splash, add(L, rotY(V(0, 0.4, rand(2, 7)), k * 45)));
      }
      if (t === 60) {
        const e = safe(() => dim.spawnEntity(PYX, V(L.x, L.y - RISE_DEPTH, L.z)));
        if (e) {
          safe(() => e.addTag("vtx_rise"));
          safe(() => e.setRotation({ x: 0, y: yawTo(L, add(L, fwd)) }));
          const K = adopt(e);
          if (K) startIntro(K, L, fwd, players, owner);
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

function startIntro(K, L, fwd, players, owner) {
  beginIntro(K, { L, fwd, R: rotY(fwd, 90), players, owner, top: L.y, lit: 0 });
  K.yaw = yawTo(L, add(L, fwd));
  K.setAction(ACT.emerge);
  setBeam(K, 0);
  setHeads(K, 0);
  K.setCharge(0);
  safe(() => K.e.teleport(V(L.x, L.y - RISE_DEPTH, L.z), { rotation: { x: 0, y: K.yaw }, checkForBlocks: false }));
  sound(K.dim, S.emerge, L, 10, 0.6);
}

function tickIntro(K) {
  const I = K.intro;
  const t = ++I.t;
  const { L, fwd, R, players, owner, top } = I;
  const dim = K.dim;
  skipCheck(players, owner, t, 10);
  const k = easeInOut(clamp(t / RISE_TICKS, 0, 1));
  safe(() => K.e.clearVelocity());
  safe(() => K.e.teleport(V(L.x, top - RISE_DEPTH * (1 - k), L.z), { dimension: dim, rotation: { x: 0, y: K.yaw }, keepVelocity: false, checkForBlocks: false }));
  if (t <= RISE_TICKS + 6) {
    if (t % 2 === 0) {
      const p = add(L, rotY(V(0, 0, rand(5, 12)), rand(0, 360)));
      particle(dim, FX.splash, V(p.x, floorY(dim, p) + 0.2, p.z));
    }
    if (t % 3 === 0) particle(dim, FX.embers, add(L, rotY(V(0, 1, rand(3, 10)), rand(0, 360))));
    if (t % 4 === 0) particle(dim, FX.smoke, add(L, rotY(V(0, 1.5, rand(4, 11)), rand(0, 360))));
    if (t % 20 === 0) { sound(dim, S.quake, L, 10, 0.6); shake(dim, L, 100, 0.5, 1.1); }
    if (t === 24 || t === 56) { sound(dim, S.emerge, L, 10, 0.7); for (let i = 0; i < 6; i++) particle(dim, FX.debris, add(L, rotY(V(0, 0.3, rand(5, 10)), i * 60))); }
  }
  // the three necks burst up out of the lava one by one, each lit by the magma inside it
  for (const [h, at] of NECK_AT) {
    if (t !== at) continue;
    I.lit |= 1 << h;
    setHeads(K, I.lit);
    K.setCharge(6);
    const m = K.at(`mouth${h}`);
    const g = ground(dim, m);
    particle(dim, FX.splash, V(m.x, g.y + 0.3, m.z));
    particle(dim, FX.flare, m);
    particle(dim, FX.flameBurst, m);
    particle(dim, FX.embers, m);
    sound(dim, S.emerge, m, 10, 1.1);
    sound(dim, S.growl, m, 8, 1.0 + h * 0.1);
    shake(dim, L, 80, 0.4, 0.6);
  }
  if (t === 1) cam(players, camAt(dim, add(add(add(L, mul(fwd, 42)), mul(R, -16)), V(0, 4, 0))), add(L, V(0, 4, 0)), 0.01);
  if (t === 3) cam(players, camAt(dim, add(add(add(L, mul(fwd, 34)), mul(R, -10)), V(0, 3, 0))), add(L, V(0, 9, 0)), 3.6, EasingType.Linear);
  if (t === 74) {
    const hd = K.part("head1");
    cam(players, camAt(dim, add(add(add(L, mul(fwd, 36)), mul(R, 14)), V(0, 6, 0))), add(hd, V(0, 2, 0)), 1.4, EasingType.OutCubic);
  }
  if (t === 100) {
    const hd = K.part("head0");
    cam(players, camAt(dim, add(add(hd, mul(fwd, 16)), add(mul(R, -6), V(0, -3, 0)))), hd, 0.8, EasingType.OutQuad);
  }
  if (t === ROAR_AT) {
    roar(K, 0.85);
    setHeads(K, 15);
    K.setCharge(8);
    shake(dim, L, 110, 1.0, 2.4);
    for (let h = 0; h < 3; h++) { particle(dim, FX.heatRing, K.at(`mouth${h}`)); particle(dim, FX.heat, K.at(`mouth${h}`)); }
    particle(dim, FX.column, K.at("crown"));
    particle(dim, FX.smokeBig, K.at("crown"));
    const m = K.at("mouth0");
    cam(players, camAt(dim, add(add(add(m, mul(fwd, 14)), mul(R, -5)), V(0, -2, 0))), m, 0.5, EasingType.OutQuad);
  }
  if (t > ROAR_AT && t < ROAR_AT + 26 && t % 3 === 0) particle(dim, FX.smoke, K.at(`mouth${t % 3}`));
  if (t === ROAR_AT + 8) {
    titleAll(dim, L, 128, "§6§lPYRATHRAX", "§cThe Caldera Hydra", 60);
    sound(dim, S.boom, L, 8, 0.5);
  }
  if (t === ROAR_AT + 32) calm(K);
  if (t === 160) {
    K.setAction(0);
    cam(players, camAt(dim, add(add(add(L, mul(fwd, 50)), mul(R, 22)), V(0, 16, 0))), add(L, V(0, 8, 0)), 1.6);
  }
  if (t >= 172) finishIntro(K);
}

// ---------------------------------------------------------------- death: the necks fall one by one, the magma cools
const HEAD_FALL = [[2, 24], [1, 48], [0, 86]];   // py_anims.death: right 1.2 s, left 2.4 s, centre 4.3 s
function deathTick(ctx) {
  const { t, dim, players } = ctx;
  const c = ctx.c;
  const body = ctx.pt("core");
  if (t === 1) {
    cam(players, camAt(dim, ctx.orbit(-40, 46, 14)), body, 0.01);
    cam(players, camAt(dim, ctx.orbit(10, 42, 11)), body, 2.2, EasingType.Linear);
    sound(dim, S.death, ctx.pt("mouth0"), 10, 1.0);
    sound(dim, S.roar, ctx.pt("mouth0"), 10, 0.7);
    safe(() => ctx.corpse.setProperty(P_CHARGE, 8));
  }
  for (const [h, at] of HEAD_FALL) {
    if (t !== at) continue;
    const m = ctx.pt(`mouth${h}`);
    const g = ground(dim, m);
    blast(dim, g);
    sound(dim, S.impact, g, 10, 0.7);
    sound(dim, S.quake, g, 8, 0.8);
    shake(dim, g, 70, h === 0 ? 0.9 : 0.5, 1.0);
  }
  // the magma in its cracks flickers and cools
  if (t >= 20 && t < 120 && t % 3 === 0) {
    const on = Math.random() > (t - 20) / 100;
    safe(() => ctx.corpse.setProperty(P_CHARGE, on ? 8 : 0));
    const p = ctx.pt(["crown", "chim1", "chim2", "chest", "mouth0", "mouth1", "mouth2"][randInt(0, 6)]);
    particle(dim, on ? FX.embers : FX.smoke, p);
    if (t % 9 === 0) sound(dim, "random.fizz", p, 3, 0.5 + (t - 20) / 120);
  }
  if (t === 120 || t === 150) safe(() => ctx.corpse.setProperty(P_CHARGE, 0));
  if (t === 44) cam(players, camAt(dim, ctx.orbit(60, 40, 9)), body, 2.0, EasingType.Linear);
  if (t === 86) cam(players, camAt(dim, add(add(ctx.pt("mouth0"), mul(ctx.fwd, 16)), V(0, 5, 0))), body, 1.4, EasingType.OutCubic);
  if (t > 90 && t < 150 && t % 6 === 0) particle(dim, FX.smoke, ctx.pt(["crown", "chim1", "chim2"][randInt(0, 2)]));
  if (t === 112) cam(players, camAt(dim, add(add(body, mul(ctx.fwd, 28)), V(0, 8, 0))), body, 1.8, EasingType.InOutSine);
  if (t === 130) {                             // the crown's last eruption
    const cr = ctx.pt("crown");
    particle(dim, FX.column, cr);
    particle(dim, FX.flare, add(cr, V(0, 2, 0)));
    particle(dim, FX.embers, cr);
    particle(dim, FX.smokeBig, add(cr, V(0, 3, 0)));
    sound(dim, S.geyser, cr, 10, 0.6);
  }
  if (t === 150) {
    particle(dim, FX.flare, body);
    particle(dim, FX.ringBig, ground(dim, body));
    for (let k = 0; k < 12; k++) particle(dim, FX.smokeBig, add(body, V(rand(-8, 8), rand(-2, 6), rand(-8, 8))));
    sound(dim, S.boom, body, 10, 0.4);
    sound(dim, S.geyser, body, 10, 0.5);
    shake(dim, c, 100, 0.8, 2.0);
    for (const p of players) safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.1, holdTime: 0.45, fadeOutTime: 1.4 }, fadeColor: { red: 1.0, green: 0.5, blue: 0.15 } }));
  }
  if (t === 156) {
    dropLoot(dim, c);
    safe(() => ctx.corpse.remove());
    titleAll(dim, c, 128, "§6§lPYRATHRAX HAS FALLEN", "§cThe Caldera finally cools...", 80);
    cam(players, camAt(dim, ctx.orbit(160, 38, 14)), c, 0.01);
    cam(players, camAt(dim, ctx.orbit(175, 32, 10)), c, 1.5, EasingType.OutSine);
  }
  return t >= 190;
}

// ---------------------------------------------------------------- loot: the old Pyrathrax's spoils, never dropped in the lava
/** solid, dry ground near a point (the corpse may lie across the magma lake) */
function dryGround(dim, at) {
  for (const r of [0, 3, 6, 9, 12, 15]) {
    for (let k = 0; k < (r ? 8 : 1); k++) {
      const p = add(at, rotY(V(0, 0, r), k * 45));
      const g = groundBelow(dim, add(p, V(0, 6, 0)), 40);
      if (g && !g.liquid) return V(Math.floor(p.x), g.y, Math.floor(p.z));
    }
  }
  return undefined;
}
function dropLoot(dim, at) {
  const spot = dryGround(dim, at);
  const lootAt = spot ? V(spot.x + 0.5, spot.y, spot.z + 0.5) : at;
  const items = [
    safe(() => new ItemStack(`${NS}:ember_scale`, randInt(28, 36))),
    safe(() => new ItemStack(`${NS}:ember_heart`, randInt(1, 2))),
    safe(() => new ItemStack(`${NS}:ember_crystal`, randInt(10, 16))),
  ];
  // the Cinder Egg rests on the ground where it fell, like the dragon egg (an item if there is no room)
  let placed = false;
  if (spot) {
    placed = !!safe(() => {
      const b = dim.getBlock(spot);
      if (!b || !b.isAir) return false;
      b.setType(`${NS}:cinder_egg`);
      return true;
    });
    if (placed) {
      particle(dim, FX.flare, add(lootAt, V(0, 0.5, 0)));
      sound(dim, "vorthanax.egg_hatch", spot, 4, 0.6);
    }
  }
  if (!placed) items.push(safe(() => new ItemStack(`${NS}:cinder_egg`, 1)));
  lootFountain(dim, lootAt, items, 90000);
  markSlain("pyrathrax");
  for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 96 })) ?? []) {
    safe(() => p.sendMessage("§6§oA Cinder Egg smoulders where the hydra fell... keep it near you and it will hatch."));
  }
}

// ---------------------------------------------------------------- summoning: the Abyssal Hydra Egg at the Caldera altar
const useCooldown = new Map();
/** main.js hands the egg over when it is used in the Ember Abyss */
export function summonPyrathrax(player, at) {
  if (!valid(player)) return;
  const now = system.currentTick;
  if ((useCooldown.get(player.id) ?? -999) > now - 40) return;
  useCooldown.set(player.id, now);
  const dim = player.dimension;
  const site = SITES.abyssCaldera;
  const altar = site.altar;
  if (dim.id !== ABYSS) {
    player.sendMessage("§6The egg only stirs at the §lCaldera§r§6, deep in the §cEmber Abyss§6.");
    return;
  }
  if (safe(() => world.getDifficulty()) === Difficulty.Peaceful) {
    player.sendMessage("§cThe Abyssal Egg stays silent... (switch off Peaceful difficulty)");
    return;
  }
  const A = V(altar.x + 0.5, altar.y, altar.z + 0.5);
  const d = hdist(player.location, A);
  if (d > ALTAR_R) {
    player.sendMessage(`§6The egg only stirs at the §lCaldera§r§6 altar - the great crater south of the arrival isle, around ${altar.x}, ${altar.y}, ${altar.z} (${Math.round(d)} blocks away).`);
    return;
  }
  const L0 = V(site.emerge.x + 0.5, site.emerge.y, site.emerge.z + 0.5);
  for (const K of kaijus.values()) {
    if (K.D.id === PYX && valid(K.e) && K.state !== "dead" && K.dim.id === dim.id && dist(K.pos, L0) < 220) {
      player.sendMessage("§6Pyrathrax already rages in the Caldera. Defeat it first.");
      return;
    }
  }
  if (!rivalryOn() && safe(() => titanNear(dim, L0, 120))) {   // (Kaiju Rivalry lifts the one-boss rule)
    player.sendMessage("§6Gorgauth's tremors drown out the egg. Defeat the colossus first.");
    return;
  }
  if (summonBlocked(dim, L0, 120) || (!rivalryOn() && safe(() => bossNear(dim, L0, 120)))) {
    player.sendMessage("§6Another titan fights nearby - the Caldera will not wake while it lives.");
    return;
  }
  if (inAnyCinematic(player)) return;
  const gy = solidAt(dim, L0, 30, 40);
  const L = V(L0.x, gy ?? L0.y, L0.z);
  if (!consumeHeld(player, EGG)) return;
  world.sendMessage(`§6§o...the Caldera begins to boil beneath ${player.name}...`);
  startSummon(player, L, A);
}

// ---------------------------------------------------------------- old worlds: the retired Cinder Hydra
function retireOld(dim, e) {
  const at = safe(() => e.location);
  if (!at) return;
  particle(dim, FX.flare, at);
  particle(dim, FX.smokeBig, at);
  particle(dim, FX.embers, at);
  sound(dim, S.growl, at, 8, 0.6);
  const near = (safe(() => dim.getPlayers({ location: at, maxDistance: 160 })) ?? []).sort((a, b) => dist(a.location, at) - dist(b.location, at));
  for (const p of near) {
    safe(() => p.sendMessage("§6§oThe old Cinder Hydra crumbles into ash... Pyrathrax now sleeps beneath the Caldera - wake it with an Abyssal Hydra Egg at the Caldera altar."));
  }
  // the egg that called it comes back to the nearest fighter
  if (near[0]) safe(() => dim.spawnItem(new ItemStack(EGG, 1), near[0].location));
  safe(() => e.remove());
}
let gTick = 0;
function globalTick() {
  if (++gTick % 40 !== 7) return;
  for (const d of DIMS) {
    const dim = safe(() => world.getDimension(d));
    if (!dim) continue;
    for (const e of safe(() => dim.getEntities({ type: OLD })) ?? []) retireOld(dim, e);
    for (const e of safe(() => dim.getEntities({ type: FX_ID })) ?? []) if (!fxLive.has(e.id)) safe(() => e.remove());
    // an old Cinder Hydra corpse left mid death scene: settle its spoils the new way
    for (const c of safe(() => dim.getEntities({ type: OLD_CORPSE, tags: ["vtxk:pyrathrax"] })) ?? []) {
      const at = safe(() => c.location);
      safe(() => c.remove());
      if (at) dropLoot(dim, at);
    }
  }
  for (const K of kaijus.values()) {
    if (K.D.id !== PYX || !valid(K.e)) continue;
    if (K.mem.heads === undefined && K.state !== "intro") calm(K);
    // a reload in the middle of a burrow: dig it back out
    if (K.state === "fight" && !K.attack && safe(() => K.e.getDynamicProperty("vtx:under"))) {
      const g = solidAt(K.dim, K.pos, BURROW_DEPTH + 6, 2);
      if (g !== undefined) place(K, V(K.pos.x, g, K.pos.z), K.yaw);
      safe(() => K.e.triggerEvent(`${NS}:make_vulnerable`));
      safe(() => K.e.setDynamicProperty("vtx:under", undefined));
    }
  }
}

// ---------------------------------------------------------------- register
registerKaiju({
  id: PYX, part: `${NS}:pyrathrax_part`, corpse: `${NS}:pyrathrax_corpse`, data: DATA,
  name: "Pyrathrax", nameColor: "§6", maxHp: MAX_HP, hasCharge: true,
  stageNames: ["", "§6The Caldera Hydra", "§cStage II", "§4Stage III"],
  stageTitles: { 2: ["§c§lSTAGE II", "§6The Crown Erupts"], 3: ["§4§lSTAGE III", "§cThe Caldera Boils Over"] },
  bodyPart: "belly", headPart: "head0", snoutPart: "snout0",
  speed: [0.15, 0.15, 0.17, 0.19], walkCycle: 32,
  footfalls: { 0: "foot_l0", 16: "foot_r0" },
  closeIn: 18, leash: LEASH, stepUp: 4, stepDown: 6, probe: [5, 9], footprint: [-3, 0, 3], footprintSpread: 3.0, turn: 2.0,
  stompRadius: 3.4, stompDamage: 9,
  cooldown: { 1: [36, 60], 2: [28, 46], 3: [20, 34] },
  attacks: ATTACKS, choose, fallback,
  onStage, transitionTick, afterStage: (K, ph) => (ph === 2 ? "meteor" : "wave"),
  passive, onFootfall, onPartHit,
  sounds: { hurt: S.hurt },
  startIntro, tickIntro, deathTick, dropLoot, deathResumeAt: 140, globalTick,
});

// ---------------------------------------------------------------- the codex page (between Vorthanax and Gorgauth)
const at3 = (v) => `${Math.floor(v.x)}, ${Math.floor(v.y)}, ${Math.floor(v.z)}`;
registerCodexPage("bosses", { id: "boss:pyrathrax", order: 0.5, title: "Pyrathrax, the Caldera Hydra",
  icon: "textures/ui/vorthanax/wp_pyrathrax", body: () =>
  `§6§lPyrathrax§r §7- ${String(MAX_HP).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} health, three stages. A six-legged hydra of basalt and magma `
  + "that never flies: it walks the Caldera floor and fights with fire from three necks and its volcanic crown.\n\n"
  + `§f§lWhere:§r§7 the §6Caldera§7 in the Ember Abyss (altar around ${at3(SITES.abyssCaldera.altar)}).\n`
  + `§f§lSummon:§r§7 use an §dAbyssal Hydra Egg§7 within ${ALTAR_R} blocks of the Caldera altar, not on Peaceful. `
  + "It rises out of the magma lake. It will not wake while Gorgauth or another kaiju fights nearby.\n\n"
  + "§f§lIts attacks:§r§7 watch the glow - before every big attack the magma climbs its necks.\n"
  + "§6- Triple Bite§7: the three heads lunge down one after another in front of it.\n"
  + "§6- Magma Volley§7: one neck after another lights up and spits a burning bomb at you.\n"
  + "§6- Molten Breath§7: the centre neck lights segment by segment, then a beam of magma sweeps the floor.\n"
  + "§6- Lava Geysers§7: it stamps; cracks race out and lava pillars burst from the glowing circles.\n"
  + "§6- Roar§7: a heat blast that slows and singes everything close.\n"
  + "§c- Crown Eruption§7 (stage II): burning rocks fall on the marked spots.\n"
  + "§c- Burrow§7 (stage II): it sinks into the floor and bursts up under you - it can't be hurt down there.\n"
  + "§4- Lava Wave§7 (stage III): a ring of lava rolls out across the floor - jump it.\n\n"
  + "§f§lTips:§r§7 the glowing throats take double damage; the basalt shell takes half. Bring Fire Resistance and "
  + "keep moving off the glowing circles.\n"
  + "§f§lDrops:§r§7 1-2 §6Ember Hearts§7 (they wake Gorgauth), 28-36 Cinder Scales, 10-16 Ember Crystals, the "
  + "§6Cinder Egg§7 (it hatches an ember companion) and 90,000 XP." });
