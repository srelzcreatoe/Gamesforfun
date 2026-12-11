// CINDERWAKE, THE REEF LEVIATHAN - the boss of the Tidewake Sea.
// A colossal four-legged ocean leviathan with reef-rock vent chimneys down its spine. Its signature
// attack, the CINDER LANCE: the vents light up tail to head, the throat sac swells, then a sweeping
// atomic beam. Rung up from the deep with the Sunken Bell at the Bell Altar of the Leviathan Reef.
// Runs on kaiju_core.js (movement on land and in deep water, hitboxes, hazards, cinematics).
import { world, system, ItemStack, EntityDamageCause, EasingType, Difficulty } from "@minecraft/server";
import {
  NS, TIDE, SITES, V, add, sub, mul, len, norm, dist, hdist, lerpV, clamp, rand, randInt, yawTo, dirFromYaw, rotY,
  safe, valid, particle, sound, beam, rayDist, victims, centerOf, shake, consumeHeld, titleAll, isKaiju, markSlain, rivalryOn,
} from "./lib.js";
import {
  registerKaiju, adopt, kaijus, hurt, knock, solidAt, waterAt, groundAt, segDist, addHazard, ringHazard, geyserHazard,
  cinePlayers, lockPlayer, releaseAll, cam, skipCheck, easeInOut, beginIntro, finishIntro, lootFountain, enchanted,
  summonBlocked, inAnyCinematic,
} from "./kaiju_core.js";
import { CINDERWAKE_DATA as DATA } from "./cinderwake_pose_data.js";
import { dropHatchEgg } from "./pet.js";
import { bossNear } from "./main.js";
import { titanNear } from "./titan.js";

const CW = `${NS}:cinderwake`;
const BELL = `${NS}:sunken_bell`;
const ACT = DATA.actions;
const BEAM_LEN = 64;
const RISE_DEPTH = 24;
const RISE_TICKS = 90;
const FX = {
  ring: `${NS}:cw_ring`, dust: `${NS}:cw_step`, splash: `${NS}:cw_splash`, steam: `${NS}:cw_steam`, wave: `${NS}:cw_wave`,
  vent: `${NS}:cw_vent`, halo: `${NS}:cw_lance_halo`, core: `${NS}:cw_lance_core`, aim: `${NS}:cw_lance_aim`,
  spark: `${NS}:cw_lance_spark`, muzzle: `${NS}:cw_lance_muzzle`, impact: `${NS}:cw_lance_impact`,
  chargeIn: `${NS}:cw_charge_in`, bubbles: `${NS}:cw_bubbles`, bell: `${NS}:cw_bell_ring`,
};
const GEYSER = { warn: `${NS}:cw_geyser_warn`, column: `${NS}:cw_geyser`, core: `${NS}:cw_geyser_core`,
  burst: `${NS}:cw_lance_impact`, sound: "vorthanax.cw.vent", warnSound: "random.fizz" };
const S = {
  roar: "vorthanax.cw.roar", growl: "vorthanax.cw.growl", hurt: "vorthanax.cw.hurt", bite: "vorthanax.cw.bite",
  charge: "vorthanax.cw.charge", fire: "vorthanax.cw.lance_fire", lance: "vorthanax.cw.lance", vent: "vorthanax.cw.vent",
  wave: "vorthanax.cw.wave", step: "vorthanax.cw.step", emerge: "vorthanax.cw.emerge", death: "vorthanax.cw.death",
  bell: "vorthanax.cw.bell",
};

function roar(K, pitch = 1.0) {
  const m = K.at("mouth");
  sound(K.dim, S.roar, m, 10, pitch);
  sound(K.dim, S.growl, m, 6, pitch * 0.8);
  K.lastRoar = K.t;
}
/** ground (or the water's surface) under a point */
function floorAt(dim, p) {
  const w = waterAt(dim, p, 8, 30);
  if (w !== undefined) return w;
  return solidAt(dim, p, 8, 30) ?? p.y;
}
function frontFeet(K) {
  const c = lerpV(K.at("foot_fl"), K.at("foot_fr"), 0.5);
  return V(c.x, floorAt(K.dim, c), c.z);
}

// ---------------------------------------------------------------- the Cinder Lance
function lanceGeometry(K, a) {
  const m = K.at("mouth");
  const aimA = K.at("aim");
  let hd = norm(V(aimA.x - m.x, 0, aimA.z - m.z));
  if (len(hd) < 0.1) hd = dirFromYaw(K.yaw);
  const reach = clamp(hdist(m, a.aim), 8, BEAM_LEN);
  const goal = add(V(m.x, a.aim.y + 1.0, m.z), mul(hd, reach));
  const dir = norm(sub(goal, m));
  const L = rayDist(K.dim, m, dir, BEAM_LEN);
  return { m, dir, L, end: add(m, mul(dir, L)), blocked: L < BEAM_LEN - 0.5 };
}

// ---------------------------------------------------------------- attacks
const CHARGE_T = 48;       // 2.4 s
const FIRE_END = 104;      // 5.2 s

const ATTACKS = {
  /** bellows: everything nearby is staggered and slowed */
  roar: { act: ACT.roar, len: 60, turn: 1.0, swimOk: true, tick(K, a) {
    K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, K.targetPos()) };
    if (a.t === 14) {
      roar(K, 0.95);
      shake(K.dim, K.pos, 70, 0.6, 2.2);
      particle(K.dim, FX.ring, K.at("mouth"));
      for (const v of victims(K.dim, K.pos, 34)) {
        safe(() => v.addEffect("slowness", 80, { amplifier: 1 }));
        safe(() => v.addEffect("weakness", 120, { amplifier: 0 }));
        if (dist(v.location, K.pos) < 18) knock(v, K.pos, 1.6, 0.5);
      }
    }
    if (a.t > 14 && a.t < 44 && a.t % 4 === 0) particle(K.dim, FX.steam, K.at("mouth"));
  } },

  /** rears up and drops its whole front half: the feet land at 1.35 s and a shockwave rolls out - jump it */
  rear_stomp: { act: ACT.rear_stomp, len: 48, turn: 1.4, tick(K, a) {
    K.desired = { vel: V(0, 0, 0), face: a.t < 14 ? yawTo(K.pos, K.targetPos()) : undefined };
    if (a.t === 6) sound(K.dim, S.growl, K.at("mouth"), 6, 0.9);
    if (a.t === 27) {
      const at = frontFeet(K);
      sound(K.dim, S.step, at, 10, 0.7);
      sound(K.dim, "vorthanax.quake", at, 10, 0.7);
      sound(K.dim, "vorthanax.stomp", at, 10, 0.6);
      shake(K.dim, at, 64, 0.9, 1.2);
      particle(K.dim, FX.ring, V(at.x, at.y + 0.2, at.z));
      particle(K.dim, `${NS}:dust_ring`, at);
      for (const f of ["foot_fl", "foot_fr"]) {
        const p = K.at(f);
        particle(K.dim, FX.splash, V(p.x, at.y, p.z));
        particle(K.dim, FX.dust, V(p.x, at.y, p.z));
      }
      for (const v of victims(K.dim, at, 7.5)) { hurt(K, v, 20); knock(v, at, 1.8, 0.9); a.hit.add(v.id); }
      ringHazard(K, at, 5, 22 + K.phase * 4, 12, { dust: FX.dust, ring: FX.ring }, a.hit);
    }
  } },

  /** coils the neck and lunges: the jaws snap shut at 0.75 s */
  bite: { act: ACT.bite, len: 32, turn: 1.6, swimOk: true, tick(K, a) {
    K.desired = { vel: V(0, 0, 0), face: a.t < 10 ? yawTo(K.pos, K.targetPos()) : undefined };
    if (a.t === 4) sound(K.dim, S.growl, K.at("mouth"), 5, 1.1);
    if (a.t === 13) sound(K.dim, S.bite, K.at("mouth"), 8, 1.0);
    if (a.t === 15) {
      const m = K.at("mouth");
      particle(K.dim, FX.splash, m);
      for (const v of victims(K.dim, m, 5.0)) {
        if (a.hit.has(v.id)) continue;
        a.hit.add(v.id);
        hurt(K, v, 24);
        knock(v, K.pos, 2.0, 0.7);
        particle(K.dim, FX.impact, centerOf(v));
      }
    }
  } },

  /** the finned tail scythes around behind it */
  tail_sweep: { act: ACT.tail_sweep, len: 44, turn: 0.4, swimOk: true, tick(K, a) {
    K.desired = { vel: V(0, 0, 0), face: undefined };
    if (a.t === 6) sound(K.dim, S.growl, K.at("mouth"), 6, 1.0);
    if (a.t >= 9 && a.t <= 22) {
      const tip = K.at("tail_tip");
      if (a.t % 2 === 0) particle(K.dim, FX.splash, V(tip.x, floorAt(K.dim, tip) + 0.3, tip.z));
      const hitAt = [[tip, 4.0, 3.0], [K.part("tail5"), 2.6, 1.8], [K.part("tail4"), 2.8, 2.0], [K.part("tail3"), 3.0, 2.2]];
      for (const [p, r, hh] of hitAt) {
        for (const v of victims(K.dim, p, r + hh + 2)) {
          const y = v.location.y;
          if (a.hit.has(v.id) || hdist(v.location, p) > r || y > p.y + hh || y + 1.8 < p.y - hh) continue;
          a.hit.add(v.id);
          hurt(K, v, 16);
          knock(v, K.pos, 3.0, 0.9);
          particle(K.dim, FX.splash, centerOf(v));
        }
      }
      if (a.t === 15) { sound(K.dim, S.wave, tip, 6, 1.5); shake(K.dim, tip, 30, 0.3, 0.5); }
    }
  } },

  /** CINDER LANCE: the vents light tail -> head (2.4 s), then a sweeping atomic beam (2.8 s) */
  breath: { act: ACT.breath, len: 120, turn: 0.55, swimOk: true, start(K, a) {
    a.aim = K.lead(24);
    a.lit = 0;
    sound(K.dim, S.charge, K.at("throat"), 10, 1.0);
    sound(K.dim, S.growl, K.at("mouth"), 6, 0.7);
  }, tick(K, a) {
    const dim = K.dim;
    if (K.hasTarget()) a.aim = lerpV(a.aim, K.lead(a.t < CHARGE_T ? 16 : 6), a.t < CHARGE_T ? 0.12 : 0.05);
    K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, a.aim) };
    if (a.t < CHARGE_T) {
      // the charge wave: vents light from the tail end to the head, then the sac and the maw
      const lvl = Math.min(8, 1 + Math.floor((a.t * 7) / CHARGE_T) + (a.t >= CHARGE_T - 3 ? 1 : 0));
      K.setCharge(lvl);
      while (a.lit < Math.min(lvl, 7)) {
        const v = K.at(`vent${6 - a.lit}`);
        particle(dim, FX.vent, v);
        particle(dim, FX.steam, v);
        sound(dim, "random.fizz", v, 1.5, 0.6 + a.lit * 0.08);
        a.lit++;
      }
      if (a.t > 18 && a.t % 3 === 0) particle(dim, FX.chargeIn, K.at("mouth"));
      if (a.t % 12 === 0) shake(dim, K.pos, 40, 0.1 + a.t / 300, 0.6);
      if (a.t >= 30 && a.t % 2 === 0) {
        const g = lanceGeometry(K, a);
        beam(dim, FX.aim, g.m, g.end, 0.6);
      }
      return;
    }
    if (a.t === CHARGE_T) {
      const m = K.at("mouth");
      sound(dim, S.fire, m, 10, 1.0);
      sound(dim, S.lance, m, 10, 1.0);
      sound(dim, S.roar, m, 8, 1.25);
      shake(dim, K.pos, 90, 0.7, 2.8);
      K.setCharge(8);
    }
    if (a.t <= FIRE_END) {
      const g = lanceGeometry(K, a);
      beam(dim, FX.halo, g.m, g.end, 4.6);
      beam(dim, FX.core, g.m, g.end, 1.7);
      if (a.t % 3 === 0) particle(dim, FX.muzzle, g.m);
      if (a.t % 2 === 0) {
        for (let i = 0; i < 3; i++) {
          const k = Math.random();
          const ang = (a.t * 40 + i * 120) * Math.PI / 180;
          const side = norm(V(-g.dir.z, 0, g.dir.x));
          const off = add(mul(side, Math.cos(ang) * 1.6), V(0, Math.sin(ang) * 1.6, 0));
          particle(dim, FX.spark, add(add(g.m, mul(g.dir, g.L * k)), off));
        }
        particle(dim, FX.impact, g.end);
      }
      if (a.t % 6 === 0) particle(dim, FX.steam, g.end);
      if (a.t % 40 === 8) sound(dim, S.lance, g.m, 9, 1.0);
      if (a.t % 4 === 0) {
        for (const v of victims(dim, lerpV(g.m, g.end, 0.5), g.L / 2 + 3)) {
          const cd = segDist(centerOf(v), g.m, g.end);
          if (cd < 2.6) {
            hurt(K, v, 8);
            safe(() => v.addEffect("slowness", 30, { amplifier: 0 }));   // (mild: the beam is meant to be escaped)
          } else if (dist(centerOf(v), g.end) < 3.5) hurt(K, v, 5);
        }
      }
      if (a.t % 10 === 0 && g.blocked) {
        sound(dim, S.vent, g.end, 4, 1.4);
        shake(dim, g.end, 24, 0.25, 0.4);
      }
    }
    if (a.t === FIRE_END + 1) {
      K.setCharge(3);
      for (let i = 0; i < 7; i++) particle(dim, FX.steam, K.at(`vent${i}`));
      particle(dim, FX.steam, K.at("mouth"));
      sound(dim, S.vent, K.at("mouth"), 6, 0.8);
    }
    if (a.t === FIRE_END + 6) K.setCharge(0);
  }, end(K) { K.setCharge(0); } },

  /** hunches over and the back vents blast scalding steam all around it, geysers erupt under its foes */
  vent_burst: { act: ACT.vent_burst, len: 52, turn: 0.8, swimOk: true, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: undefined };
    if (a.t === 2) { sound(dim, S.growl, K.at("mouth"), 6, 0.8); K.setCharge(2); }
    if (a.t === 4) {
      const n = K.phase >= 3 ? 5 : K.phase === 2 ? 4 : 3;
      const foes = victims(dim, K.pos, 56).filter((v) => v.typeId === "minecraft:player" || isKaiju(v));
      for (let i = 0; i < n; i++) {
        let p;
        if (i < foes.length) p = add(foes[i].location, V(rand(-1.5, 1.5), 0, rand(-1.5, 1.5)));
        else p = add(K.pos, rotY(V(0, 0, rand(12, 30)), rand(0, 360)));
        const gy = floorAt(dim, p);
        geyserHazard(K, V(p.x, gy, p.z), GEYSER, 9, 16, 30);
      }
    }
    if (a.t > 4 && a.t < 20 && a.t % 3 === 0) K.setCharge(2 + Math.floor((a.t - 4) / 3));
    if (a.t === 20) {
      sound(dim, S.vent, K.body, 10, 0.8);
      sound(dim, S.vent, K.at("vent3"), 10, 1.1);
      shake(dim, K.pos, 50, 0.6, 0.9);
      for (let i = 0; i < 7; i++) { particle(dim, FX.vent, K.at(`vent${i}`)); particle(dim, FX.steam, K.at(`vent${i}`)); }
      for (let k = 0; k < 10; k++) particle(dim, FX.steam, add(K.body, rotY(V(0, rand(-2, 3), rand(6, 12)), k * 36)));
      for (const v of victims(dim, K.body, 15)) {
        if (a.hit.has(v.id)) continue;
        a.hit.add(v.id);
        hurt(K, v, 10);
        knock(v, K.body, 2.4, 0.8);
      }
    }
    if (a.t === 26) K.setCharge(0);
  }, end(K) { K.setCharge(0); } },

  /** stage II+: rears up and crashes down - a tidal wave rolls out ahead of it */
  tidal_crash: { act: ACT.tidal_crash, len: 68, turn: 1.2, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: a.t < 18 ? yawTo(K.pos, K.targetPos()) : undefined };
    if (a.t === 6) roar(K, 1.1);
    if (a.t === 32) {
      const at = frontFeet(K);
      sound(dim, S.wave, at, 10, 0.8);
      sound(dim, "vorthanax.quake", at, 10, 0.6);
      shake(dim, at, 80, 1.0, 1.6);
      particle(dim, FX.ring, V(at.x, at.y + 0.2, at.z));
      for (let k = 0; k < 6; k++) particle(dim, FX.splash, add(at, rotY(V(0, 0.5, rand(1, 6)), k * 60)));
      for (const v of victims(dim, at, 8)) { hurt(K, v, 18); knock(v, at, 2.2, 1.0); a.hit.add(v.id); }
      const fwd = dirFromYaw(K.yaw);
      addHazard({ K, dim, at, fwd, r: 6, max: 46, hit: a.hit, tick(h) {
        h.r += 0.9;
        const n = 13;
        for (let k = 0; k < n && h.t % 2 === 0; k++) {
          const ang = -55 + (110 * k) / (n - 1);
          const p = add(h.at, mul(rotY(h.fwd, ang), h.r));
          particle(h.dim, FX.wave, V(p.x, floorAt(h.dim, p) + 0.2, p.z));
        }
        if (h.t % 10 === 0) sound(h.dim, S.wave, add(h.at, mul(h.fwd, h.r)), 5, 1.2);
        for (const v of victims(h.dim, h.at, h.r + 2)) {
          if (h.hit.has(v.id)) continue;
          const rel = sub(v.location, h.at);
          const d = Math.sqrt(rel.x * rel.x + rel.z * rel.z);
          if (Math.abs(d - h.r) > 1.8 || v.location.y > h.at.y + 5) continue;
          const cosA = (rel.x * h.fwd.x + rel.z * h.fwd.z) / Math.max(d, 0.01);
          if (cosA < Math.cos((58 * Math.PI) / 180)) continue;
          h.hit.add(v.id);
          hurt(h.K, v, 16);
          knock(v, add(v.location, mul(h.fwd, -1)), 2.8, 0.9);
          safe(() => v.addEffect("slowness", 40, { amplifier: 1 }));
        }
        return h.r >= h.max;
      } });
    }
  } },
};

// ---------------------------------------------------------------- choosing
function choose(K, d, add_) {
  const tp = K.targetPos();
  const ang = Math.abs(K.angleTo(tp));
  const f = K.frameOf(tp);
  const behindArc = f.ahead < -10 && f.ahead > -34 && f.side < 14;
  if (behindArc) add_("tail_sweep", 6);
  if (ang < 55) {
    if (f.ahead > 14 && f.ahead < 34) add_("bite", 4);
    if (d < 22) add_("rear_stomp", 4);
    if (d > 18 && d < 72) add_("breath", d > 32 ? 5 : 2.5);
    if (K.phase >= 2 && d < 52) add_("tidal_crash", 3);
    if (K.t - K.lastRoar > 600) add_("roar", 1);
  }
  if (d < 36) add_("vent_burst", K.phase >= 2 ? 3 : 1.5);
}

// ---------------------------------------------------------------- stages + passive
function onStage(K, ph) {
  roar(K, ph === 3 ? 0.85 : 0.95);
  shake(K.dim, K.pos, 90, 0.8, 2.4);
  for (let i = 0; i < 7; i++) { particle(K.dim, FX.vent, K.at(`vent${i}`)); particle(K.dim, FX.steam, K.at(`vent${i}`)); }
  particle(K.dim, FX.impact, K.at("mouth"));
  K.setCharge(ph === 3 ? 8 : 5);
}
function transitionTick(K, t) {
  if (t > 10 && t < 50 && t % 4 === 0) {
    particle(K.dim, FX.vent, K.at(`vent${randInt(0, 6)}`));
    particle(K.dim, FX.steam, add(K.body, V(rand(-5, 5), rand(-2, 6), rand(-5, 5))));
  }
  if (t === 50) K.setCharge(0);
}
function passive(K) {
  if (K.phase >= 3 && K.t % 10 === 0) particle(K.dim, FX.steam, K.at(`vent${randInt(0, 6)}`));
  if (K.phase >= 3 && K.t % 160 === 0 && !K.attack) {
    const foes = victims(K.dim, K.pos, 48).filter((v) => v.typeId === "minecraft:player");
    const v = foes[randInt(0, Math.max(0, foes.length - 1))];
    if (v) geyserHazard(K, V(v.location.x, floorAt(K.dim, v.location), v.location.z), GEYSER, 8, 20, 26);
  }
  if (K.swimming && K.mode === DATA.modes.swim && K.t % 8 === 0) {
    const p = K.at("chest");
    const w = waterAt(K.dim, p, 12, 30);
    if (w !== undefined) particle(K.dim, FX.splash, V(p.x + rand(-4, 4), w + 0.1, p.z + rand(-4, 4)));
  }
}
function onFootfall(K, p) {
  sound(K.dim, S.step, p, 8, rand(0.85, 1.05));
  const w = waterAt(K.dim, p, 6, 8);
  if (w !== undefined) particle(K.dim, FX.splash, V(p.x, w + 0.1, p.z));
}
function onPartHit(K, def, part) {
  if (def && def.name === "throat") {
    particle(K.dim, FX.impact, centerOf(part));
    sound(K.dim, S.hurt, centerOf(part), 4, 1.25);
  }
}

// ---------------------------------------------------------------- the entrance: rung up from the deep
function startSummon(player, L, bellAt) {
  const dim = player.dimension;
  const F = norm(V(player.location.x - L.x, 0, player.location.z - L.z));
  const fwd = len(F) > 0.1 ? F : V(0, 0, 1);
  const R = rotY(fwd, 90);
  const players = cinePlayers(dim, L, 100);
  const owner = `cw_summon:${system.currentTick}`;
  for (const p of players) lockPlayer(p, owner);
  let t = 0;
  const id = system.runInterval(() => {
    t++;
    try {
      skipCheck(players, owner, t, 20);
      if (t === 1) {
        cam(players, add(player.location, V(0, 1.6, 0)), bellAt, 0);
        cam(players, add(add(add(L, mul(fwd, 48)), mul(R, 18)), V(0, 14, 0)), add(L, V(0, 4, 0)), 3.2);
      }
      if (t === 1 || t === 26 || t === 51) {
        sound(dim, S.bell, bellAt, 10, t === 51 ? 0.8 : 0.9);
        particle(dim, FX.bell, V(bellAt.x, bellAt.y + 1, bellAt.z));
        particle(dim, FX.bell, V(L.x, floorAt(dim, L) + 0.3, L.z));
      }
      if (t > 14 && t % 3 === 0) {
        const p = add(L, rotY(V(0, 0, rand(1, 6 + t / 8)), rand(0, 360)));
        particle(dim, FX.bubbles, V(p.x, floorAt(dim, p) - 0.4, p.z));
      }
      if (t % 15 === 0) {
        sound(dim, "vorthanax.quake", L, 10, 0.5 + t / 200);
        shake(dim, L, 80, 0.12 + t / 160, 1.0);
      }
      if (t === 40) sound(dim, S.growl, L, 10, 0.6);
      if (t === 64) {
        const e = safe(() => dim.spawnEntity(CW, V(L.x, L.y - RISE_DEPTH, L.z)));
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
  // in open water it surfaces to swimming depth, on the reef it climbs out onto the rock
  const w = waterAt(K.dim, L, 30, 40);
  const top = w !== undefined && w - L.y > K.D.swimDepth ? w - K.D.swimDepth : L.y;
  beginIntro(K, { L, fwd, R: rotY(fwd, 90), players, owner, top });
  K.yaw = yawTo(L, add(L, fwd));
  K.setAction(ACT.emerge);
  safe(() => K.e.teleport(V(L.x, top - RISE_DEPTH, L.z), { rotation: { x: 0, y: K.yaw }, checkForBlocks: false }));
  sound(K.dim, S.emerge, L, 10, 1.0);
}

function tickIntro(K) {
  const I = K.intro;
  const t = ++I.t;
  const { L, fwd, R, players, owner, top } = I;
  const dim = K.dim;
  skipCheck(players, owner, t, 10);
  const k = easeInOut(clamp(t / RISE_TICKS, 0, 1));
  const y = top - RISE_DEPTH * (1 - k);
  safe(() => K.e.clearVelocity());
  safe(() => K.e.teleport(V(L.x, y, L.z), { dimension: dim, rotation: { x: 0, y: K.yaw }, keepVelocity: false, checkForBlocks: false }));
  const surf = floorAt(dim, L);
  if (t <= RISE_TICKS + 10) {
    if (t % 2 === 0) {
      const p = add(L, rotY(V(0, 0, rand(2, 16)), rand(0, 360)));
      particle(dim, t > 40 ? FX.splash : FX.bubbles, V(p.x, surf + 0.1, p.z));
    }
    if (t > 40 && t % 4 === 0) {
      particle(dim, FX.wave, add(L, rotY(V(0, surf - L.y + 0.2, rand(8, 18)), rand(0, 360))));
      particle(dim, FX.steam, add(K.body, V(rand(-6, 6), rand(0, 6), rand(-6, 6))));
    }
    if (t % 20 === 0) {
      sound(dim, "vorthanax.quake", L, 10, 0.6);
      shake(dim, L, 80, 0.5, 1.1);
    }
    if (t === 52) { sound(dim, S.wave, L, 10, 0.7); for (let i = 0; i < 8; i++) particle(dim, FX.splash, add(L, rotY(V(0, surf - L.y + 0.5, rand(4, 12)), i * 45))); }
  }
  if (t === 1) cam(players, add(add(add(L, mul(fwd, 46)), mul(R, -14)), V(0, surf - L.y + 3, 0)), add(L, V(0, surf - L.y + 6, 0)), 0.01);
  if (t === 3) cam(players, add(add(add(L, mul(fwd, 40)), mul(R, -10)), V(0, surf - L.y + 2.5, 0)), add(L, V(0, surf - L.y + 12, 0)), 4.2, EasingType.Linear);
  if (t === 84) {
    const hd = K.part("head");
    cam(players, add(add(add(hd, mul(fwd, 16)), mul(R, 7)), V(0, -2, 0)), hd, 1.2, EasingType.OutCubic);
  }
  if (t === 92) {
    roar(K, 0.9);
    shake(dim, L, 100, 1.0, 2.4);
    particle(dim, FX.ring, K.at("mouth"));
    for (let i = 0; i < 7; i++) particle(dim, FX.vent, K.at(`vent${i}`));
    K.setCharge(8);
    const m = K.at("mouth");
    cam(players, add(add(add(m, mul(fwd, 12)), mul(R, -5)), V(0, -1.5, 0)), m, 0.5, EasingType.OutQuad);
  }
  if (t > 92 && t < 116 && t % 3 === 0) particle(dim, FX.steam, K.at("mouth"));
  if (t === 108) {
    titleAll(dim, L, 128, "§b§lCINDERWAKE", "§3The Reef Leviathan §7- §bTerror of the Tidewake Sea", 60);
    sound(dim, "vorthanax.boom", L, 8, 0.5);
  }
  if (t === 118) K.setCharge(0);
  if (t === 128) {
    K.setAction(0);
    cam(players, add(add(add(L, mul(fwd, 52)), mul(R, 20)), V(0, 14, 0)), add(L, V(0, 9, 0)), 2.0);
  }
  if (t >= 172) finishIntro(K);
}

// ---------------------------------------------------------------- death: the reef goes dark
function deathTick(ctx) {
  const { t, dim, players } = ctx;
  const c = ctx.c;
  const head = ctx.pt("head"), body = ctx.pt("core");
  if (t === 1) {
    cam(players, ctx.orbit(-40, 50, 16), body, 0.01);
    cam(players, ctx.orbit(10, 46, 13), body, 2.2, EasingType.Linear);
    sound(dim, S.death, head, 10, 1.0);
    sound(dim, S.roar, head, 10, 0.7);
  }
  if (t < 140 && t % 6 === 0) particle(dim, FX.steam, ctx.pt(`vent${randInt(0, 6)}`));
  if (t === 44) cam(players, ctx.orbit(60, 42, 10), body, 2.0, EasingType.Linear);
  if (t === 82) {
    const gy = floorAt(dim, body);
    sound(dim, S.wave, c, 10, 0.6);
    sound(dim, "vorthanax.quake", c, 10, 0.5);
    sound(dim, "vorthanax.boom", c, 10, 0.45);
    shake(dim, c, 90, 1.0, 1.6);
    particle(dim, FX.ring, V(c.x, gy + 0.3, c.z));
    for (let k = 0; k < 8; k++) particle(dim, FX.splash, add(V(body.x, gy, body.z), rotY(V(0, 0.5, rand(2, 14)), k * 45)));
    cam(players, add(add(head, mul(ctx.fwd, 18)), add(rotY(ctx.fwd, 90), V(0, 4, 0))), body, 1.6, EasingType.OutCubic);
  }
  if (t > 96 && t < 150 && t % 5 === 0) {
    // the vents sputter out one by one
    const v = ctx.pt(`vent${6 - Math.min(6, Math.floor((t - 96) / 8))}`);
    particle(dim, FX.vent, v);
    particle(dim, FX.steam, v);
    if (t % 15 === 0) sound(dim, S.vent, v, 5, 0.6 + (t - 96) / 120);
  }
  if (t === 112) cam(players, add(add(body, mul(ctx.fwd, 24)), V(0, 6, 0)), body, 1.8, EasingType.InOutSine);
  if (t === 150) {
    particle(dim, FX.impact, body);
    for (let k = 0; k < 12; k++) particle(dim, FX.steam, add(body, V(rand(-8, 8), rand(-2, 6), rand(-8, 8))));
    particle(dim, `${NS}:cw_geyser`, V(body.x, floorAt(dim, body), body.z));
    sound(dim, S.vent, body, 10, 0.5);
    sound(dim, "vorthanax.boom", body, 10, 0.4);
    shake(dim, c, 100, 0.8, 2.0);
    for (const p of players) safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.1, holdTime: 0.45, fadeOutTime: 1.4 }, fadeColor: { red: 0.55, green: 0.9, blue: 1.0 } }));
  }
  if (t === 156) {
    dropLoot(dim, c);
    safe(() => ctx.corpse.remove());
    titleAll(dim, c, 128, "§b§lCINDERWAKE HAS FALLEN", "§3The Tidewake Sea grows calm...", 80);
    cam(players, ctx.orbit(160, 40, 15), c, 0.01);
    cam(players, ctx.orbit(175, 34, 11), c, 1.5, EasingType.OutSine);
  }
  return t >= 190;
}

const WEAPONS = [`${NS}:cinder_lance`, `${NS}:reefsplitter`, `${NS}:tidecaller`];
function dropLoot(dim, at) {
  const items = [
    new ItemStack(`${NS}:leviathan_pearl`, 1),
    safe(() => new ItemStack(`${NS}:tide_scale`, randInt(8, 14))),
    safe(() => new ItemStack(WEAPONS[randInt(0, WEAPONS.length - 1)], 1)),
    Math.random() < 0.35 ? safe(() => new ItemStack(WEAPONS[randInt(0, WEAPONS.length - 1)], 1)) : undefined,
    new ItemStack("minecraft:heart_of_the_sea", 1),
    new ItemStack("minecraft:nautilus_shell", randInt(3, 6)),
    new ItemStack("minecraft:diamond", randInt(6, 12)),
    new ItemStack("minecraft:emerald", randInt(20, 40)),
    new ItemStack("minecraft:prismarine_crystals", 16),
    Math.random() < 0.6 ? enchanted("minecraft:trident", 1, [["loyalty", 3], ["impaling", 5], ["channeling", 1], ["unbreaking", 3]], "§bLeviathan's Tine") : undefined,
  ];
  lootFountain(dim, at, items, 110000);
  safe(() => dropHatchEgg(dim, at, `${NS}:leviathan_egg`));  // the Cinderwake hatchling's egg
  markSlain("cinderwake");
  for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 96 })) ?? []) {
    safe(() => p.sendMessage("§b§oThe Leviathan Pearl glows where the reef went dark..."));
  }
}

// ---------------------------------------------------------------- summoning: the Sunken Bell at the Bell Altar
const useCooldown = new Map();
function trySummon(player) {
  if (!valid(player)) return;
  const now = system.currentTick;
  if ((useCooldown.get(player.id) ?? -999) > now - 40) return;
  useCooldown.set(player.id, now);
  const dim = player.dimension;
  const site = SITES.reefArena;
  const altar = site.altar;
  if (dim.id !== TIDE) {
    player.sendMessage("§bThe Sunken Bell hums toward the §lLeviathan Reef§r§b, far out in the §3Tidewake Sea§b.");
    return;
  }
  const A = V(altar.x + 0.5, altar.y, altar.z + 0.5);
  if (hdist(player.location, A) > 30) {
    const d = Math.round(hdist(player.location, A));
    player.sendMessage(`§bThe Sunken Bell trembles toward the §lBell Altar§r§b of the Leviathan Reef - around ${altar.x}, ${altar.y}, ${altar.z} (${d} blocks away).`);
    return;
  }
  if (safe(() => world.getDifficulty()) === Difficulty.Peaceful) {
    player.sendMessage("§cThe bell rings hollow... (switch off Peaceful difficulty)");
    return;
  }
  const L0 = V(site.emerge.x + 0.5, site.emerge.y, site.emerge.z + 0.5);
  for (const K of kaijus.values()) {
    if (K.D.id === CW && valid(K.e) && K.state !== "dead" && K.dim.id === dim.id && dist(K.pos, L0) < 220) {
      player.sendMessage("§bCinderwake already stirs in these waters. Defeat it first.");
      return;
    }
  }
  if (summonBlocked(dim, L0, 120) || (!rivalryOn() && (safe(() => bossNear(dim, L0, 120)) || safe(() => titanNear(dim, L0, 120))))) {
    player.sendMessage("§bAnother titan fights nearby - the leviathan will not answer while it lives.");
    return;
  }
  if (inAnyCinematic(player)) return;
  const gy = solidAt(dim, L0, 30, 40);
  const L = V(L0.x, gy ?? L0.y, L0.z);
  if (!consumeHeld(player, BELL)) return;
  world.sendMessage(`§b§o...the Sunken Bell tolls across the Leviathan Reef, rung by ${player.name}...`);
  startSummon(player, L, A);
}

world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== BELL) return;
  const p = ev.source;
  system.run(() => trySummon(p));
});

// ---------------------------------------------------------------- register
registerKaiju({
  id: CW, part: `${NS}:cinderwake_part`, corpse: `${NS}:cinderwake_corpse`, data: DATA,
  name: "Cinderwake", nameColor: "§b", maxHp: 3600, hasCharge: true,
  stageNames: ["", "§bThe Reef Leviathan", "§3Stage II", "§9Stage III"],
  stageTitles: { 2: ["§b§lSTAGE II", "§3The Reef Awakens"], 3: ["§9§lSTAGE III", "§bThe Abyssal Furnace Ignites"] },
  bodyPart: "flank_fl", headPart: "head", snoutPart: "snout",
  speed: [0.16, 0.16, 0.19, 0.22], swimSpeedMult: 1.3, walkCycle: 48,
  footfalls: { 0: "foot_fl", 12: "foot_hl", 24: "foot_fr", 36: "foot_hr" },
  closeIn: 24, stepUp: 6.5, stepDown: 9, swims: true, swimDepth: 7.5, probe: [5, 9], footprint: [0, 4, 8], footprintSpread: 2.5, turn: 2.0,
  cooldown: { 1: [44, 70], 2: [32, 54], 3: [22, 40] },
  attacks: ATTACKS, choose,
  fallback: (K) => {
    const f = K.frameOf(K.targetPos());
    return f.ahead < -10 && f.ahead > -34 && f.side < 14 ? "tail_sweep" : undefined;
  },
  onStage, transitionTick, afterStage: (K, ph) => (ph === 2 ? "tidal_crash" : "breath"),
  passive, onFootfall, onPartHit,
  sounds: { hurt: S.hurt },
  startIntro, tickIntro, deathTick, dropLoot, deathResumeAt: 140,
});
