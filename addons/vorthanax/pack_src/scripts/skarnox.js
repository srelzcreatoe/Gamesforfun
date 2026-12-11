// SKARNOX, THE GLOWSCAR TYRANT - the boss of the Glowscar Wastes.
// An upright, charcoal-scaled kaiju with clusters of toxic-green fission crystals bursting from its spine,
// shoulders and tail club. Its signature attack, the FISSION BEAM: the crystals light up in a wave from the
// tail to the head, light pours into its maw, then a thick sweeping green beam. Woken by a Tyrant Lure
// used at the altar on the rim of the Ground Zero crater. Runs on kaiju_core.js (movement, hitboxes,
// hazards, cinematics).
import { world, system, ItemStack, EntityDamageCause, EasingType, Difficulty } from "@minecraft/server";
import {
  NS, SCAR, SITES, V, add, sub, mul, len, norm, dist, hdist, lerpV, clamp, rand, randInt, wrapDeg, yawTo, dirFromYaw, rotY,
  safe, valid, particle, sound, beam, rayDist, victims, centerOf, shake, consumeHeld, titleAll, markSlain, rivalryOn,
} from "./lib.js";
import {
  registerKaiju, adopt, kaijus, hurt, knock, solidAt, groundAt, segDist, addHazard, ringHazard,
  cinePlayers, lockPlayer, releaseAll, cam, skipCheck, easeInOut, beginIntro, finishIntro, lootFountain,
  summonBlocked, inAnyCinematic,
} from "./kaiju_core.js";
import { SKARNOX_DATA as DATA } from "./skarnox_pose_data.js";
import { dropHatchEgg } from "./pet.js";
import { bossNear } from "./main.js";
import { titanNear } from "./titan.js";

const SKX = `${NS}:skarnox`;
const LURE = `${NS}:tyrant_lure`;
const ACT = DATA.actions;
const BEAM_LEN = 64;
const RISE_DEPTH = 24;
const RISE_TICKS = 90;      // sk_anims.RISE (4.5 s)
const ROAR_AT = 98;         // sk_anims.EMERGE_ROAR (4.9 s)
const FX = {
  ring: `${NS}:sk_ring`, dust: `${NS}:sk_step`, debris: `${NS}:sk_debris`, smoke: `${NS}:sk_smoke`, crack: `${NS}:sk_crack`,
  halo: `${NS}:sk_beam_halo`, core: `${NS}:sk_beam_core`, aim: `${NS}:sk_beam_aim`, spark: `${NS}:sk_beam_spark`,
  muzzle: `${NS}:sk_beam_muzzle`, impact: `${NS}:sk_beam_impact`, chargeIn: `${NS}:sk_charge_in`,
  flare: `${NS}:sk_crystal_flare`, glow: `${NS}:sk_crystal_glow`, spike: `${NS}:sk_spike`, spikeWarn: `${NS}:sk_spike_warn`,
  pulseWarn: `${NS}:sk_pulse_warn`, pulseRing: `${NS}:sk_pulse_ring`, pulseBurst: `${NS}:sk_pulse_burst`, fallout: `${NS}:sk_fallout`,
};
const S = {
  roar: "vorthanax.sk.roar", growl: "vorthanax.sk.growl", hurt: "vorthanax.sk.hurt", death: "vorthanax.sk.death",
  stomp: "vorthanax.sk.stomp", step: "vorthanax.sk.step", tail: "vorthanax.sk.tail", charge: "vorthanax.sk.charge",
  beam: "vorthanax.sk.breath_loop", pulse: "vorthanax.sk.pulse", blast: "vorthanax.fission_blast",
};
// the crystal clusters (anchors cry0 .. cry9, tail end -> shoulders) and the charge level that lights each
const NCRY = 10;
const CRY_LVL = [1, 2, 3, 4, 5, 6, 7, 7, 7, 7];

function roar(K, pitch = 1.0) {
  const m = K.at("mouth");
  sound(K.dim, S.roar, m, 10, pitch);
  sound(K.dim, S.growl, m, 6, pitch * 0.8);
  K.lastRoar = K.t;
}
/** the ground under a point */
function floorY(dim, p) {
  return groundAt(dim, p, 8, 30) ?? solidAt(dim, p, 8, 30) ?? p.y;
}
function flareAll(K, fx = FX.flare) {
  for (let i = 0; i < NCRY; i++) particle(K.dim, fx, K.at(`cry${i}`));
  particle(K.dim, fx, K.at("tail_tip"));
}
/** a cinematic camera spot, lifted clear of the crater walls */
function camAt(dim, p, clear = 2.5) {
  const g = groundAt(dim, p, 40, 60);
  return g !== undefined && p.y < g + clear ? V(p.x, g + clear, p.z) : p;
}

// ---------------------------------------------------------------- the fission beam
function beamGeometry(K, a) {
  const m = K.at("mouth");
  const aimA = K.at("aim");
  let hd = norm(V(aimA.x - m.x, 0, aimA.z - m.z));       // follows the head's animated sweep
  if (len(hd) < 0.1) hd = dirFromYaw(K.yaw);
  const reach = clamp(hdist(m, a.aim), 8, BEAM_LEN);
  const goal = add(V(m.x, a.aim.y + 1.0, m.z), mul(hd, reach));
  const dir = norm(sub(goal, m));
  const L = rayDist(K.dim, m, dir, BEAM_LEN);
  return { m, dir, L, end: add(m, mul(dir, L)), blocked: L < BEAM_LEN - 0.5 };
}

// ---------------------------------------------------------------- the crystal eruption: a line of spikes
const SPIKE_GAP = 3.2;
const SPIKE_WARN = 12;      // ticks between the crack reaching a spot and the crystal bursting out of it
function spikeLine(K, from, dir, n, dmg, hit) {
  const pts = [];
  for (let i = 0; i < n; i++) pts.push(add(from, mul(dir, 4 + i * SPIKE_GAP)));
  return addHazard({ K, dim: K.dim, pts, ys: [], hit, tick(h) {
    const dim = h.dim;
    for (let i = 0; i < h.pts.length; i++) {
      const p = h.pts[i];
      if (h.t === i + 1) {
        h.ys[i] = floorY(dim, p);
        particle(dim, FX.spikeWarn, V(p.x, h.ys[i] + 0.1, p.z));
        particle(dim, FX.crack, V(p.x, h.ys[i] + 0.1, p.z));
        if (i % 3 === 0) sound(dim, "random.fizz", p, 2, 0.6);
      }
      if (h.t === i + 1 + SPIKE_WARN / 2) particle(dim, FX.spikeWarn, V(p.x, h.ys[i] + 0.1, p.z));
      if (h.t === i + 1 + SPIKE_WARN) {
        const g = V(p.x, h.ys[i], p.z);
        particle(dim, FX.spike, g);
        particle(dim, FX.debris, add(g, V(0, 0.3, 0)));
        if (i % 2 === 0) { particle(dim, FX.dust, g); sound(dim, "vorthanax.explode", g, 3, 1.3); }
        for (const v of victims(dim, g, 4)) {
          if (h.hit.has(v.id) || hdist(v.location, g) > 2.6 || v.location.y < g.y - 1 || v.location.y > g.y + 6) continue;
          h.hit.add(v.id);
          hurt(h.K, v, dmg);
          knock(v, add(g, mul(dir, -1)), 0.6, 1.15);
        }
      }
    }
    return h.t > h.pts.length + SPIKE_WARN + 1;
  } });
}

// ---------------------------------------------------------------- attacks
const CHARGE_T = 50;       // 2.5 s  (sk_anims.BREATH_CHARGE)
const FIRE_END = 112;      // 5.6 s  (sk_anims.BREATH_FIRE)
const SPIN0 = 12, SPIN1 = 32;   // sk_anims.TAIL_SPIN: the whole body turns once round
const TAIL_REACH = 29;
const PULSE_T = 35;        // 1.75 s (sk_anims.PULSE_BURST)

const ATTACKS = {
  /** rears back and bellows: everything nearby is staggered, the crystals flare */
  roar: { act: ACT.roar, len: 60, turn: 1.0, tick(K, a) {
    K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, K.targetPos()) };
    if (a.t === 4) sound(K.dim, S.growl, K.at("mouth"), 6, 0.8);
    if (a.t === 16) {
      roar(K, 0.95);
      shake(K.dim, K.pos, 70, 0.6, 2.2);
      particle(K.dim, FX.ring, K.at("mouth"));
      flareAll(K);
      K.setCharge(5);
      for (const v of victims(K.dim, K.pos, 34)) {
        safe(() => v.addEffect("slowness", 80, { amplifier: 1 }));
        safe(() => v.addEffect("weakness", 120, { amplifier: 0 }));
        if (dist(v.location, K.pos) < 18) knock(v, K.pos, 1.6, 0.5);
      }
    }
    if (a.t > 16 && a.t < 44 && a.t % 4 === 0) particle(K.dim, FX.smoke, K.at("mouth"));
    if (a.t === 46) K.setCharge(0);
  }, end(K) { K.setCharge(0); } },

  /** hauls its left leg up and drives the foot down: a quake ring rolls out (impact at 1.1 s) - jump it */
  stomp: { act: ACT.stomp, len: 48, turn: 1.4, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: a.t < 10 ? yawTo(K.pos, K.targetPos()) : undefined };
    if (a.t === 4) sound(dim, S.growl, K.at("mouth"), 6, 0.9);
    if (a.t === 12) particle(dim, FX.dust, K.at("foot_l"));
    if (a.t === 22) {
      const f = K.at("foot_l");
      const at = V(f.x, floorY(dim, f), f.z);
      sound(dim, S.stomp, at, 10, 0.9);
      sound(dim, "vorthanax.quake", at, 10, 0.7);
      shake(dim, at, 64, 0.9, 1.3);
      particle(dim, FX.ring, V(at.x, at.y + 0.2, at.z));
      particle(dim, `${NS}:dust_ring`, at);
      particle(dim, FX.debris, at);
      for (let k = 0; k < 6; k++) particle(dim, FX.crack, add(at, rotY(V(0, 0.1, rand(2, 6)), k * 60)));
      for (const v of victims(dim, at, 7.5)) { hurt(K, v, 22); knock(v, at, 1.8, 0.9); a.hit.add(v.id); }
      ringHazard(K, at, 5, 24 + K.phase * 4, 14, { dust: FX.dust, ring: FX.ring }, a.hit);
    }
  } },

  /** winds its right arm back and rakes three claws of fission light down across the ground ahead (0.7 s) */
  claw: { act: ACT.claw, len: 36, turn: 1.6, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: a.t < 9 ? yawTo(K.pos, K.targetPos()) : undefined };
    if (a.t === 3) sound(dim, S.growl, K.at("mouth"), 5, 1.1);
    if (a.t === 6) particle(dim, FX.glow, K.at("claw_r"));
    if (a.t === 11) sound(dim, S.tail, K.at("claw_r"), 6, 1.5);
    if (a.t === 14) {
      const c = K.at("claw_r");
      const f = dirFromYaw(K.yaw), left = V(f.z, 0, -f.x);
      const gy = floorY(dim, K.pos);
      for (let k = -1; k <= 1; k++) {
        const g = add(add(K.pos, mul(f, 11 + k)), mul(left, k * 2.6 - 1.5));
        const gp = V(g.x, floorY(dim, g) + 0.2, g.z);
        beam(dim, FX.core, add(c, mul(left, k * 0.7)), gp, 0.6);
        beam(dim, FX.halo, add(c, mul(left, k * 0.7)), gp, 1.4);
        particle(dim, FX.debris, gp);
        particle(dim, FX.dust, gp);
        particle(dim, FX.crack, gp);
      }
      sound(dim, S.stomp, c, 6, 1.4);
      shake(dim, K.pos, 40, 0.5, 0.7);
      const mid = add(K.pos, mul(f, 10));
      for (const v of victims(dim, mid, 14)) {
        if (a.hit.has(v.id)) continue;
        const rel = sub(v.location, K.pos);
        const ahead = rel.x * f.x + rel.z * f.z, side = rel.x * left.x + rel.z * left.z;
        if (ahead < 2 || ahead > 19 || Math.abs(side + 1) > 9 || v.location.y < gy - 1 || v.location.y > c.y + 3) continue;
        a.hit.add(v.id);
        hurt(K, v, 24);
        knock(v, K.pos, 2.2, 0.6);
        particle(dim, FX.impact, centerOf(v));
      }
    }
  } },

  /** coils, then spins right round once: the crystal club scythes through everything standing behind it */
  tail_whip: { act: ACT.tail_whip, len: 52, turn: 45, start(K, a) {
    a.yaw0 = K.yaw;
    a.prevTail = undefined;
  }, tick(K, a) {
    const dim = K.dim;
    if (a.t === 3) sound(dim, S.growl, K.at("mouth"), 6, 0.9);
    if (a.t === 8) particle(dim, FX.glow, K.at("tail_tip"));
    if (a.t >= SPIN0 && a.t <= SPIN1) {
      const k = easeInOut((a.t - SPIN0) / (SPIN1 - SPIN0));
      K.yaw = wrapDeg(a.yaw0 + 360 * k);
      safe(() => K.e.setRotation({ x: 0, y: K.yaw }));
      if (a.t === SPIN0 + 3) sound(dim, S.tail, K.at("tail_tip"), 8, 1.0);
      const tip = K.at("tail_tip");
      const gy = floorY(dim, K.pos);
      if (a.t % 2 === 0) {
        const tg = V(tip.x, floorY(dim, tip) + 0.2, tip.z);
        particle(dim, FX.dust, tg);
        particle(dim, FX.debris, tg);
      }
      // angular sweep: anything the tail line passed over since last tick (it moves several blocks a tick)
      const cur = yawTo(K.pos, tip);
      const prev = a.prevTail ?? cur;
      const d = wrapDeg(cur - prev);
      const lo = Math.min(0, d) - 8, hi = Math.max(0, d) + 8;
      for (const v of victims(dim, K.pos, TAIL_REACH + 3)) {
        if (a.hit.has(v.id)) continue;
        const hd = hdist(v.location, K.pos);
        if (hd < 5 || hd > TAIL_REACH || v.location.y > gy + 7 || v.location.y < gy - 3) continue;
        const ang = wrapDeg(yawTo(K.pos, v.location) - prev);
        if (ang < lo || ang > hi) continue;
        a.hit.add(v.id);
        hurt(K, v, 22);
        knock(v, K.pos, 3.2, 0.9);
        particle(dim, FX.impact, centerOf(v));
        shake(dim, v.location, 20, 0.6, 0.5);
      }
      a.prevTail = cur;
    }
    K.desired = { vel: V(0, 0, 0), face: K.yaw };
  } },

  /** FISSION BEAM: the crystals light tail -> head (2.5 s), then a thick sweeping green beam (3.1 s) */
  breath: { act: ACT.breath, len: 132, turn: 0.55, start(K, a) {
    a.aim = K.lead(24);
    a.lit = 0;
    sound(K.dim, S.charge, K.at("throat"), 10, 1.0);
    sound(K.dim, S.growl, K.at("mouth"), 6, 0.7);
  }, tick(K, a) {
    const dim = K.dim;
    if (K.hasTarget()) a.aim = lerpV(a.aim, K.lead(a.t < CHARGE_T ? 16 : 6), a.t < CHARGE_T ? 0.12 : 0.05);
    K.desired = { vel: V(0, 0, 0), face: yawTo(K.pos, a.aim) };
    if (a.t < CHARGE_T) {
      // the charge wave: tail club and tail crystals first, then the back, the shoulders, the throat and the maw
      const lvl = Math.min(8, 1 + Math.floor((a.t * 8) / CHARGE_T));
      K.setCharge(lvl);
      while (a.lit < lvl) {
        a.lit++;
        if (a.lit === 1) particle(dim, FX.flare, K.at("tail_tip"));
        for (let i = 0; i < NCRY; i++) {
          if (CRY_LVL[i] !== a.lit) continue;
          const c = K.at(`cry${i}`);
          particle(dim, FX.flare, c);
          particle(dim, FX.glow, c);
        }
        if (a.lit === 8) { particle(dim, FX.glow, K.at("throat")); particle(dim, FX.glow, K.at("chest")); }
        sound(dim, "random.fizz", K.at(`cry${Math.min(NCRY - 1, a.lit)}`), 1.5, 0.6 + a.lit * 0.08);
      }
      if (a.t > 20 && a.t % 3 === 0) particle(dim, FX.chargeIn, K.at("mouth"));
      if (a.t % 12 === 0) shake(dim, K.pos, 40, 0.1 + a.t / 300, 0.6);
      if (a.t >= 32 && a.t % 2 === 0) {
        const g = beamGeometry(K, a);
        beam(dim, FX.aim, g.m, g.end, 0.6);
      }
      return;
    }
    if (a.t === CHARGE_T) {
      const m = K.at("mouth");
      sound(dim, S.blast, m, 10, 0.8);
      sound(dim, S.beam, m, 10, 1.0);
      sound(dim, S.roar, m, 8, 1.2);
      shake(dim, K.pos, 90, 0.7, 2.8);
      K.setCharge(8);
    }
    if (a.t <= FIRE_END) {
      const g = beamGeometry(K, a);
      beam(dim, FX.halo, g.m, g.end, 5.2);
      beam(dim, FX.core, g.m, g.end, 1.9);
      if (a.t % 3 === 0) particle(dim, FX.muzzle, g.m);
      if (a.t % 2 === 0) {
        const side = norm(V(-g.dir.z, 0, g.dir.x));
        for (let i = 0; i < 3; i++) {
          const k = Math.random();
          const ang = (a.t * 40 + i * 120) * Math.PI / 180;
          const off = add(mul(side, Math.cos(ang) * 1.8), V(0, Math.sin(ang) * 1.8, 0));
          particle(dim, FX.spark, add(add(g.m, mul(g.dir, g.L * k)), off));
        }
        particle(dim, FX.impact, g.end);
      }
      if (a.t % 5 === 0) { particle(dim, FX.smoke, g.end); particle(dim, FX.debris, g.end); }
      if (a.t % 40 === 10) sound(dim, S.beam, g.m, 9, 1.0);
      if (a.t % 4 === 0) {
        for (const v of victims(dim, lerpV(g.m, g.end, 0.5), g.L / 2 + 3)) {
          const cd = segDist(centerOf(v), g.m, g.end);
          if (cd < 2.8) {
            hurt(K, v, 9);
            safe(() => v.addEffect("wither", 60, { amplifier: 0 }));   // fission burns linger
          } else if (dist(centerOf(v), g.end) < 4) hurt(K, v, 6);
        }
      }
      if (a.t % 10 === 0 && g.blocked) {
        sound(dim, "vorthanax.explode", g.end, 4, 1.2);
        shake(dim, g.end, 24, 0.3, 0.4);
      }
    }
    if (a.t === FIRE_END + 1) {
      K.setCharge(3);
      for (let i = 0; i < NCRY; i += 2) particle(dim, FX.smoke, K.at(`cry${i}`));
      particle(dim, FX.smoke, K.at("mouth"));
      sound(dim, S.growl, K.at("mouth"), 6, 0.7);
    }
    if (a.t === FIRE_END + 6) K.setCharge(0);
  }, end(K) { K.setCharge(0); } },

  /** CRYSTAL ERUPTION: rears with its claws raised, stamps - a line of crystal spikes bursts out toward its foe */
  eruption: { act: ACT.eruption, len: 48, turn: 1.2, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: a.t < 14 ? yawTo(K.pos, K.targetPos()) : undefined };
    if (a.t === 2) sound(dim, S.growl, K.at("mouth"), 6, 0.85);
    if (a.t >= 4 && a.t <= 16 && a.t % 3 === 1) K.setCharge(Math.min(6, 1 + Math.floor((a.t - 4) / 2)));
    if (a.t === 10) flareAll(K);
    if (a.t === 20) {
      const f = K.at("foot_r");
      const at = V(f.x, floorY(dim, f), f.z);
      sound(dim, S.stomp, at, 10, 1.0);
      sound(dim, S.blast, at, 8, 0.7);
      shake(dim, at, 60, 0.7, 1.0);
      particle(dim, FX.ring, V(at.x, at.y + 0.2, at.z));
      particle(dim, FX.debris, at);
      for (const v of victims(dim, at, 6)) { if (!a.hit.has(v.id)) { hurt(K, v, 14); knock(v, at, 1.4, 0.7); a.hit.add(v.id); } }
      const tp = K.targetPos();
      const fwd = norm(V(tp.x - K.pos.x, 0, tp.z - K.pos.z));
      const base = len(fwd) > 0.1 ? fwd : dirFromYaw(K.yaw);
      const n = 9 + K.phase * 2;
      const fans = K.phase >= 3 ? [-22, 0, 22] : K.phase >= 2 ? [-12, 12] : [0];
      for (const ang of fans) spikeLine(K, V(K.pos.x, at.y, K.pos.z), rotY(base, ang), n, 15 + K.phase * 2, a.hit);
    }
    if (a.t === 30) K.setCharge(0);
  }, end(K) { K.setCharge(0); } },

  /** stage III - FISSION PULSE: every crystal blazes and shudders (the warning), then a burst of green fire */
  pulse: { act: ACT.pulse, len: 64, turn: 0.3, start(K) {
    K.mem.lastPulse = K.t;
    sound(K.dim, S.charge, K.at("chest"), 10, 1.25);
  }, tick(K, a) {
    const dim = K.dim;
    K.desired = { vel: V(0, 0, 0), face: undefined };
    if (a.t < PULSE_T) {
      K.setCharge(Math.min(8, 1 + Math.floor((a.t * 8) / (PULSE_T - 6))));
      if (a.t % 4 === 0) particle(dim, FX.pulseWarn, K.at("chest"));
      if (a.t % 3 === 0) particle(dim, FX.glow, K.at(`cry${randInt(0, NCRY - 1)}`));
      if (a.t % 10 === 0) shake(dim, K.pos, 50, 0.2 + a.t / 120, 0.6);
      if (a.t === 8) sound(dim, S.growl, K.at("mouth"), 8, 0.7);
    }
    if (a.t === PULSE_T) {
      const c = K.at("chest");
      const gy = floorY(dim, K.pos);
      const g = V(K.pos.x, gy + 0.3, K.pos.z);
      sound(dim, S.pulse, c, 10, 1.0);
      sound(dim, "vorthanax.boom", c, 10, 0.6);
      sound(dim, S.roar, K.at("mouth"), 8, 1.3);
      shake(dim, K.pos, 100, 1.0, 2.0);
      particle(dim, FX.pulseBurst, c);
      particle(dim, FX.pulseRing, g);
      particle(dim, FX.pulseRing, add(c, V(0, -6, 0)));
      flareAll(K);
      for (const v of victims(dim, c, 18)) {
        if (a.hit.has(v.id) || hdist(v.location, K.pos) > 15) continue;
        a.hit.add(v.id);
        hurt(K, v, 26, EntityDamageCause.magic);
        knock(v, K.pos, 3.2, 1.0);
        safe(() => v.addEffect("wither", 80, { amplifier: 0 }));
      }
      ringHazard(K, V(K.pos.x, gy, K.pos.z), 15, 36, 12, { dust: FX.crack, ring: FX.ring }, a.hit);
    }
    if (a.t === PULSE_T + 12) K.setCharge(0);
  }, end(K) { K.setCharge(0); } },
};

// ---------------------------------------------------------------- choosing
function choose(K, d, add_) {
  const tp = K.targetPos();
  const ang = Math.abs(K.angleTo(tp));
  const f = K.frameOf(tp);
  if (f.ahead < -2 && d < TAIL_REACH) add_("tail_whip", 7);
  else if (ang > 70 && d < 24) add_("tail_whip", 3);
  if (ang < 60) {
    if (f.ahead > 4 && f.ahead < 20 && f.side < 10) add_("claw", 4);
    if (d < 20) add_("stomp", 3);
    if (d > 16 && d < 70) add_("breath", d > 30 ? 5 : 2.5);
    if (d > 8 && d < 48) add_("eruption", K.phase >= 2 ? 4 : 2.5);
    if (K.t - K.lastRoar > 600) add_("roar", 1);
  }
  if (K.phase >= 3 && d < 30 && K.t - (K.mem.lastPulse ?? -9999) > 240) add_("pulse", 5);
}
function fallback(K) {
  const f = K.frameOf(K.targetPos());
  return f.ahead < -2 && hdist(K.pos, K.targetPos()) < TAIL_REACH ? "tail_whip" : undefined;
}

// ---------------------------------------------------------------- stages + passive
function onStage(K, ph) {
  roar(K, ph === 3 ? 0.85 : 0.95);
  shake(K.dim, K.pos, 90, 0.8, 2.4);
  flareAll(K);
  for (let i = 0; i < NCRY; i++) particle(K.dim, FX.glow, K.at(`cry${i}`));
  particle(K.dim, FX.impact, K.at("mouth"));
  particle(K.dim, FX.ring, K.at("chest"));
  K.setCharge(8);
}
function transitionTick(K, t) {
  if (t > 10 && t < 50 && t % 4 === 0) {
    particle(K.dim, FX.flare, K.at(`cry${randInt(0, NCRY - 1)}`));
    particle(K.dim, FX.smoke, add(K.body, V(rand(-5, 5), rand(-2, 8), rand(-5, 5))));
  }
  if (t === 30 && K.phase >= 3) particle(K.dim, FX.pulseWarn, K.at("chest"));
  if (t === 50) K.setCharge(0);
}
function passive(K) {
  if (K.phase >= 3) {
    // critical mass: green fallout drifts off it and the crystals keep flaring
    if (K.t % 5 === 0) particle(K.dim, FX.fallout, add(K.at("chest"), V(rand(-5, 5), rand(-6, 8), rand(-5, 5))));
    if (K.t % 12 === 0) particle(K.dim, FX.glow, K.at(`cry${randInt(0, NCRY - 1)}`));
    if (K.t % 40 === 0) particle(K.dim, FX.flare, K.at(`cry${randInt(0, NCRY - 1)}`));
  }
  if (K.phase >= 2 && K.t % 30 === 0) particle(K.dim, FX.smoke, K.at(`cry${randInt(3, NCRY - 1)}`));
}
function onFootfall(K, p) {
  sound(K.dim, S.step, p, 8, rand(0.85, 1.05));
  particle(K.dim, FX.dust, V(p.x, floorY(K.dim, p) + 0.1, p.z));
}
function onPartHit(K, def, part) {
  if (!def) return;
  if (def.name === "throat") {
    particle(K.dim, FX.impact, centerOf(part));
    sound(K.dim, S.hurt, centerOf(part), 4, 1.25);
  } else if (def.name.startsWith("cr_") && K.t - (K.mem.lastClank ?? -99) > 6) {
    K.mem.lastClank = K.t;
    particle(K.dim, FX.spark, centerOf(part));
    sound(K.dim, "random.anvil_land", centerOf(part), 0.5, 1.8);
  }
}

// ---------------------------------------------------------------- the entrance: it claws its way out of the crater
function startSummon(player, L, altarAt) {
  const dim = player.dimension;
  const F = norm(V(player.location.x - L.x, 0, player.location.z - L.z));
  const fwd = len(F) > 0.1 ? F : V(0, 0, 1);
  const R = rotY(fwd, 90);
  const players = cinePlayers(dim, L, 110);
  const owner = `sk_summon:${system.currentTick}`;
  for (const p of players) lockPlayer(p, owner);
  let t = 0;
  const id = system.runInterval(() => {
    t++;
    try {
      skipCheck(players, owner, t, 20);
      if (t === 1) {
        cam(players, add(player.location, V(0, 1.6, 0)), add(altarAt, V(0, 0.5, 0)), 0);
        cam(players, camAt(dim, add(add(add(L, mul(fwd, 46)), mul(R, 18)), V(0, 18, 0))), add(L, V(0, 2, 0)), 3.2);
        particle(dim, FX.ring, V(altarAt.x, altarAt.y + 1, altarAt.z));
        particle(dim, FX.flare, V(altarAt.x, altarAt.y + 1, altarAt.z));
        sound(dim, S.blast, altarAt, 6, 0.7);
      }
      // the crater floor splits and green light leaks out of the cracks
      if (t > 8 && t % 2 === 0) {
        for (let k = 0; k < 1 + Math.floor(t / 20); k++) {
          const p = add(L, rotY(V(0, 0, rand(1, 4 + t / 3)), rand(0, 360)));
          particle(dim, FX.crack, V(p.x, floorY(dim, p) + 0.1, p.z));
        }
      }
      if (t > 20 && t % 5 === 0) {
        const p = add(L, rotY(V(0, 0, rand(2, 14)), rand(0, 360)));
        particle(dim, FX.smoke, V(p.x, floorY(dim, p) + 0.5, p.z));
      }
      if (t % 15 === 0) {
        sound(dim, "vorthanax.quake", L, 10, 0.5 + t / 200);
        shake(dim, L, 90, 0.12 + t / 160, 1.0);
      }
      if (t === 36) sound(dim, S.growl, L, 10, 0.6);
      if (t === 50) {
        sound(dim, S.blast, L, 10, 0.6);
        for (let k = 0; k < 8; k++) particle(dim, FX.debris, add(L, rotY(V(0, 0.4, rand(2, 8)), k * 45)));
      }
      if (t === 64) {
        const e = safe(() => dim.spawnEntity(SKX, V(L.x, L.y - RISE_DEPTH, L.z)));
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
  beginIntro(K, { L, fwd, R: rotY(fwd, 90), players, owner, top: L.y });
  K.yaw = yawTo(L, add(L, fwd));
  K.setAction(ACT.emerge);
  safe(() => K.e.teleport(V(L.x, L.y - RISE_DEPTH, L.z), { rotation: { x: 0, y: K.yaw }, checkForBlocks: false }));
  sound(K.dim, S.growl, L, 10, 0.55);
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
  if (t <= RISE_TICKS + 8) {
    if (t % 2 === 0) {
      const p = add(L, rotY(V(0, 0, rand(3, 15)), rand(0, 360)));
      particle(dim, FX.debris, V(p.x, floorY(dim, p) + 0.2, p.z));
    }
    if (t % 3 === 0) {
      const p = add(L, rotY(V(0, 0, rand(4, 18)), rand(0, 360)));
      particle(dim, FX.crack, V(p.x, floorY(dim, p) + 0.1, p.z));
    }
    if (t % 4 === 0) {
      const p = add(L, rotY(V(0, 0, rand(5, 12)), rand(0, 360)));
      particle(dim, FX.smoke, V(p.x, floorY(dim, p) + 0.5, p.z));
    }
    if (t % 20 === 0) {
      sound(dim, "vorthanax.quake", L, 10, 0.6);
      shake(dim, L, 90, 0.5, 1.1);
    }
    if (t === 30 || t === 60) {
      sound(dim, S.stomp, L, 10, 0.8);
      for (let i = 0; i < 6; i++) particle(dim, FX.dust, add(L, rotY(V(0, 0.2, rand(3, 9)), i * 60)));
    }
  }
  if (t === 1) cam(players, camAt(dim, add(add(add(L, mul(fwd, 44)), mul(R, -14)), V(0, 3, 0))), add(L, V(0, 6, 0)), 0.01);
  if (t === 3) cam(players, camAt(dim, add(add(add(L, mul(fwd, 38)), mul(R, -9)), V(0, 2.5, 0))), add(L, V(0, 16, 0)), 4.2, EasingType.Linear);
  // the crystals light from the club to the head as it hauls itself upright
  if (t >= 84 && t < ROAR_AT) K.setCharge(1 + Math.floor((t - 84) / 2));
  if (t === 84) {
    const hd = K.part("head");
    cam(players, camAt(dim, add(add(add(hd, mul(fwd, 17)), mul(R, 8)), V(0, -2, 0))), hd, 1.2, EasingType.OutCubic);
  }
  if (t === ROAR_AT) {
    roar(K, 0.9);
    shake(dim, L, 100, 1.0, 2.4);
    particle(dim, FX.ring, K.at("mouth"));
    flareAll(K);
    K.setCharge(8);
    const m = K.at("mouth");
    cam(players, camAt(dim, add(add(add(m, mul(fwd, 13)), mul(R, -5)), V(0, -1.5, 0))), m, 0.5, EasingType.OutQuad);
  }
  if (t > ROAR_AT && t < ROAR_AT + 26 && t % 3 === 0) particle(dim, FX.smoke, K.at("mouth"));
  if (t === ROAR_AT + 14) {
    titleAll(dim, L, 128, "§a§lSKARNOX", "§2The Glowscar Tyrant", 60);
    sound(dim, "vorthanax.boom", L, 8, 0.5);
  }
  if (t === ROAR_AT + 30) K.setCharge(0);
  if (t === 148) {
    K.setAction(0);
    cam(players, camAt(dim, add(add(add(L, mul(fwd, 52)), mul(R, 20)), V(0, 16, 0))), add(L, V(0, 12, 0)), 2.0);
  }
  if (t >= 190) finishIntro(K);
}

// ---------------------------------------------------------------- death: it staggers, the crystals gutter out, it topples
const P_CHARGE = `${NS}:charge`;
function deathTick(ctx) {
  const { t, dim, players } = ctx;
  const c = ctx.c;
  const head = ctx.pt("head"), body = ctx.pt("core");
  if (t === 1) {
    cam(players, camAt(dim, ctx.orbit(-40, 50, 16)), body, 0.01);
    cam(players, camAt(dim, ctx.orbit(10, 46, 13)), body, 2.2, EasingType.Linear);
    sound(dim, S.death, head, 10, 1.0);
    sound(dim, S.roar, head, 10, 0.7);
    safe(() => ctx.corpse.setProperty(P_CHARGE, 8));
  }
  // the crystals flicker and go out while it staggers: lit gaps grow longer until they stay dark
  // (a fixed pattern, so they always visibly gutter rather than sometimes just switching off once)
  if (t >= 18 && t < 74 && t % 3 === 0) {
    const k = (t - 18) / 3;
    const on = k < 3 || (k < 16 && k % (2 + (k >> 2)) === 0);
    safe(() => ctx.corpse.setProperty(P_CHARGE, on ? 8 : 0));
    const p = ctx.pt(`cry${randInt(0, NCRY - 1)}`);
    particle(dim, on ? FX.glow : FX.smoke, p);
    if (t % 9 === 0) sound(dim, "random.fizz", p, 3, 0.5 + (t - 18) / 80);
  }
  if (t === 74 || t === 140) safe(() => ctx.corpse.setProperty(P_CHARGE, 0));
  if (t === 44) cam(players, camAt(dim, ctx.orbit(60, 44, 10)), body, 2.0, EasingType.Linear);
  if (t === 80) {
    // it hits the crater floor
    const gy = floorY(dim, body);
    sound(dim, S.stomp, c, 10, 0.6);
    sound(dim, "vorthanax.quake", c, 10, 0.5);
    sound(dim, "vorthanax.boom", c, 10, 0.45);
    shake(dim, c, 90, 1.0, 1.6);
    particle(dim, FX.ring, V(c.x, gy + 0.3, c.z));
    for (let k = 0; k < 10; k++) {
      const p = add(V(body.x, gy, body.z), rotY(V(0, 0.4, rand(2, 16)), k * 36));
      particle(dim, FX.dust, p);
      if (k % 2 === 0) particle(dim, FX.debris, p);
    }
    cam(players, camAt(dim, add(add(head, mul(ctx.fwd, 18)), add(rotY(ctx.fwd, 90), V(0, 4, 0)))), body, 1.6, EasingType.OutCubic);
  }
  if (t > 90 && t < 150 && t % 6 === 0) particle(dim, FX.smoke, ctx.pt(`cry${randInt(0, NCRY - 1)}`));
  if (t === 112) cam(players, camAt(dim, add(add(body, mul(ctx.fwd, 26)), V(0, 7, 0))), body, 1.8, EasingType.InOutSine);
  if (t === 150) {
    particle(dim, FX.pulseBurst, body);
    particle(dim, FX.pulseRing, V(body.x, floorY(dim, body) + 0.3, body.z));
    for (let k = 0; k < 12; k++) particle(dim, FX.smoke, add(body, V(rand(-8, 8), rand(-2, 6), rand(-8, 8))));
    sound(dim, S.pulse, body, 10, 0.7);
    sound(dim, "vorthanax.boom", body, 10, 0.4);
    shake(dim, c, 100, 0.8, 2.0);
    for (const p of players) safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.1, holdTime: 0.45, fadeOutTime: 1.4 }, fadeColor: { red: 0.55, green: 1.0, blue: 0.5 } }));
  }
  if (t === 156) {
    dropLoot(dim, c);
    safe(() => ctx.corpse.remove());
    titleAll(dim, c, 128, "§a§lSKARNOX HAS FALLEN", "§2The Glowscar Wastes fall silent...", 80);
    cam(players, camAt(dim, ctx.orbit(160, 40, 15)), c, 0.01);
    cam(players, camAt(dim, ctx.orbit(175, 34, 11)), c, 1.5, EasingType.OutSine);
  }
  return t >= 190;
}

const WEAPONS = [`${NS}:tyrant_cleaver`, `${NS}:fission_blaster`, `${NS}:meltdown_maul`];
function dropLoot(dim, at) {
  const items = [
    safe(() => new ItemStack(`${NS}:fission_core`, 1)),
    safe(() => new ItemStack(`${NS}:tyrant_scale`, randInt(8, 14))),
    safe(() => new ItemStack(WEAPONS[randInt(0, WEAPONS.length - 1)], 1)),
    Math.random() < 0.35 ? safe(() => new ItemStack(WEAPONS[randInt(0, WEAPONS.length - 1)], 1)) : undefined,
    new ItemStack("minecraft:netherite_ingot", randInt(2, 4)),
    new ItemStack("minecraft:diamond", randInt(8, 14)),
    new ItemStack("minecraft:emerald", randInt(24, 40)),
    new ItemStack("minecraft:echo_shard", randInt(4, 8)),
    new ItemStack("minecraft:totem_of_undying", 1),
  ];
  lootFountain(dim, at, items, 120000);
  safe(() => dropHatchEgg(dim, at, `${NS}:tyrant_egg`));     // the Skarnox hatchling's egg
  markSlain("skarnox");
  for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 96 })) ?? []) {
    safe(() => p.sendMessage("§a§oThe Fission Core still hums where the Tyrant fell..."));
  }
}

// ---------------------------------------------------------------- summoning: the Tyrant Lure at the crater altar
const useCooldown = new Map();
function trySummon(player) {
  if (!valid(player)) return;
  const now = system.currentTick;
  if ((useCooldown.get(player.id) ?? -999) > now - 40) return;
  useCooldown.set(player.id, now);
  const dim = player.dimension;
  const site = SITES.groundZero;
  const altar = site.altar;
  if (dim.id !== SCAR) {
    player.sendMessage("§aThe Tyrant Lure ticks faster and faster toward the §lGround Zero§r§a crater, deep in the §2Glowscar Wastes§a.");
    return;
  }
  const A = V(altar.x + 0.5, altar.y, altar.z + 0.5);
  if (hdist(player.location, A) > 30) {
    const d = Math.round(hdist(player.location, A));
    player.sendMessage(`§aThe Tyrant Lure crackles toward the §laltar§r§a on the rim of the Ground Zero crater - around ${altar.x}, ${altar.y}, ${altar.z} (${d} blocks away).`);
    return;
  }
  if (safe(() => world.getDifficulty()) === Difficulty.Peaceful) {
    player.sendMessage("§cThe lure sputters and dies... (switch off Peaceful difficulty)");
    return;
  }
  const L0 = V(site.emerge.x + 0.5, site.emerge.y, site.emerge.z + 0.5);
  for (const K of kaijus.values()) {
    if (K.D.id === SKX && valid(K.e) && K.state !== "dead" && K.dim.id === dim.id && dist(K.pos, L0) < 220) {
      player.sendMessage("§aSkarnox already stalks the crater. Defeat it first.");
      return;
    }
  }
  if (summonBlocked(dim, L0, 120) || (!rivalryOn() && (safe(() => bossNear(dim, L0, 120)) || safe(() => titanNear(dim, L0, 120))))) {
    player.sendMessage("§aAnother titan fights nearby - the Tyrant will not rise while it lives.");
    return;
  }
  if (inAnyCinematic(player)) return;
  const gy = solidAt(dim, L0, 30, 40);
  const L = V(L0.x, gy ?? L0.y, L0.z);
  if (!consumeHeld(player, LURE)) return;
  world.sendMessage(`§a§o...a Tyrant Lure falls into the Ground Zero crater, dropped by ${player.name}...`);
  startSummon(player, L, A);
}

world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== LURE) return;
  const p = ev.source;
  system.run(() => trySummon(p));
});

// ---------------------------------------------------------------- register
registerKaiju({
  id: SKX, part: `${NS}:skarnox_part`, corpse: `${NS}:skarnox_corpse`, data: DATA,
  name: "Skarnox", nameColor: "§a", maxHp: 4000, hasCharge: true,
  stageNames: ["", "§aThe Glowscar Tyrant", "§2Stage II", "§aStage III"],
  stageTitles: { 2: ["§2§lSTAGE II", "§aThe Crystals Awaken"], 3: ["§a§lSTAGE III", "§2Critical Mass"] },
  bodyPart: "belly", headPart: "head", snoutPart: "snout",
  speed: [0.18, 0.18, 0.21, 0.24], walkCycle: 48,
  footfalls: { 0: "foot_l", 24: "foot_r" },
  closeIn: 16, stepUp: 5.5, stepDown: 8, probe: [4, 8], footprint: [-2, 0, 3], footprintSpread: 3.0, turn: 2.2,
  stompRadius: 3.6, stompDamage: 9,
  cooldown: { 1: [40, 64], 2: [30, 50], 3: [20, 36] },
  attacks: ATTACKS, choose, fallback,
  onStage, transitionTick, afterStage: (K, ph) => (ph === 2 ? "eruption" : "pulse"),
  passive, onFootfall, onPartHit,
  sounds: { hurt: S.hurt },
  startIntro, tickIntro, deathTick, dropLoot, deathResumeAt: 140,
});
