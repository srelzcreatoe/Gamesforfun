// BOSS HATCHLINGS - every boss leaves an egg. The Pyrathrax, Gorgauth, Cinderwake, Skarnox and Wither Lord pups are
// registered here with registerHatchling() (pet.js does the hatching, growth, Bond Horn menu, follow / stay / call, riding,
// foe picking and the never-hurt-a-friend guard); this file adds what makes each one its parent's child: its
// ability, its egg and hatch effects and its codex pages. Stable APIs only (@minecraft/server 2.11.0).
import { world, system, EntityDamageCause } from "@minecraft/server";
import {
  NS, V, add, sub, mul, len, dist, hlen, norm, clamp, rand, yawTo, localToWorld, safe, valid, particle, sound, beam,
  groundBelow, strike,
} from "./lib.js";
import { registerHatchling, isFriend, inWater } from "./pet.js";
import { registerCodexChapter, registerCodexPage, recipeText } from "./codex.js";
import { HATCH_DATA } from "./hatch_data.js";

const UICON = (n) => `textures/ui/${NS}/icon_${n}`;
const P = (n) => `${NS}:${n}`;
const SND = (n) => `${NS}.hatch.${n}`;

// ---------------------------------------------------------------- shared helpers
const growthOf = (pet) => /** @type {number} */ (safe(() => pet.getProperty(P("growth"))) ?? 0);
function scaleOf(pet, D) { return D.scale[0] + D.scale[1] * clamp(growthOf(pet), 0, 1); }
const yawOf = (pet) => safe(() => pet.getRotation().y) ?? 0;
/** a model anchor (blocks at scale 1: x left, y up, z forward) -> world point */
function anchor(pet, D, p) { return add(pet.location, localToWorld(p.map((v) => v * scaleOf(pet, D)), yawOf(pet))); }
function face(pet, at) {
  if (!at) return;
  const y = yawTo(pet.location, at);
  safe(() => pet.setRotation({ x: 0, y }));
}
/** everything around a point a pet may hurt (never a friend, never itself) */
function foesNear(pet, at, r) {
  const out = [];
  for (const e of safe(() => pet.dimension.getEntities({ location: at, maxDistance: r })) ?? []) {
    if (!valid(e) || e.id === pet.id || isFriend(e)) continue;
    if (!safe(() => e.getComponent("minecraft:health"))) continue;
    out.push(e);
  }
  return out;
}
/** foes within `w` of the segment a-b */
function foesAlong(pet, a, b, w) {
  const d = sub(b, a);
  const L = len(d);
  const mid = add(a, mul(d, 0.5));
  return foesNear(pet, mid, L / 2 + w + 1).filter((e) => {
    const c = add(e.location, V(0, 0.6, 0));
    const t = clamp(((c.x - a.x) * d.x + (c.y - a.y) * d.y + (c.z - a.z) * d.z) / Math.max(0.01, L * L), 0, 1);
    return dist(c, add(a, mul(d, t))) <= w + 0.5;
  });
}
function hurt(e, amount, pet, cause = EntityDamageCause.entityAttack) {
  if (isFriend(e)) return false;
  return strike(e, amount, pet, cause);
}
function push(e, dir, h, v) {
  if (isFriend(e)) return;
  const n = norm(V(dir.x, 0, dir.z));
  if (safe(() => { e.applyKnockback({ x: n.x * h, z: n.z * h }, v); return true; })) return;
  safe(() => e.applyImpulse(V(n.x * h * 0.5, v * 0.5, n.z * h * 0.5)));
}
/** where a straight shot from `a` along `dir` ends (the first solid block, else `range`) */
function rayEnd(dim, a, dir, range) {
  const hit = safe(() => dim.getBlockFromRay(a, dir, { maxDistance: range, includeLiquidBlocks: false, includePassableBlocks: false }));
  if (!hit) return add(a, mul(dir, range));
  return add(hit.block.location, hit.faceLocation ?? V(0.5, 1, 0.5));
}
/** the ability's live aim: the foe it locked on to, else the rider's view (falls back to where it was first aimed) */
function aimOf(pet, ctx) {
  if (ctx.target && valid(ctx.target)) return add(ctx.target.location, V(0, 0.8, 0));
  if (ctx.rider && valid(ctx.rider)) {
    const v = safe(() => ctx.rider.getViewDirection());
    const eye = safe(() => ctx.rider.getHeadLocation());
    if (v && eye) return rayEnd(pet.dimension, eye, v, 20);
  }
  return ctx.at;
}

// ---------------------------------------------------------------- timed abilities (one tick loop for all of them)
/** @type {Map<string, { pet: any, t: number, len: number, step: (t: number, pet: any) => void, done?: () => void }>} */
const running = new Map();
/** @type {Set<{ t: number, n: number, step: (t: number) => boolean }>} */
const flying = new Set();
function run(pet, len, step, done) {
  const old = running.get(pet.id);
  if (old) safe(() => old.done?.());
  running.set(pet.id, { pet, t: 0, len, step, done });
}
function tickAll() {
  for (const [id, S] of running) {
    if (!valid(S.pet) || S.t > S.len) { running.delete(id); safe(() => S.done?.()); continue; }
    try { S.step(S.t, S.pet); } catch (_) { }
    S.t++;
  }
  for (const F of flying) {
    let more = false;
    try { more = F.step(F.t); } catch (_) { }
    F.t++;
    if (!more || F.t > F.n) flying.delete(F);
  }
}
/** a lobbed glob from a to b over n ticks with an arc; onHit at the end */
function lob(dim, a, b, n, arc, trail, onHit) {
  flying.add({
    t: 0, n, step: (t) => {
      const k = t / n;
      const p = add(add(a, mul(sub(b, a), k)), V(0, Math.sin(k * Math.PI) * arc, 0));
      if (t % 1 === 0) trail(p, t);
      if (t >= n) { onHit(b); return false; }
      return true;
    },
  });
}

// ---------------------------------------------------------------- Pyrathrax pup: magma spit from all three maws
const PYD = HATCH_DATA.pyrathrax;
function magmaSpit(pet, ctx) {
  const dim = pet.dimension;
  face(pet, ctx.at);
  run(pet, PYD.lenTicks, (t) => {
    const M = PYD.mouths.map((m) => anchor(pet, PYD, m));
    if (t < PYD.fireTicks) {
      if (ctx.target && !ctx.rider) face(pet, ctx.target.location);
      if (t % 2 === 0) for (const m of M) particle(dim, P("py_embers"), m);
      if (t === 2) sound(dim, SND("pyrathrax.growl"), pet.location, 0.7, 1.6);
      return;
    }
    if (t !== PYD.fireTicks) return;
    const aim = aimOf(pet, ctx);
    sound(dim, SND("pyrathrax.spit"), M[1], 1.2, 1.1 + rand(-0.05, 0.05));
    const fwd = norm(sub(aim, pet.location));
    const side = V(fwd.z, 0, -fwd.x);
    M.forEach((m, i) => {
      const to = add(aim, mul(side, (1 - i) * (0.6 + 0.8 * ctx.power)));
      const d = dist(m, to);
      particle(dim, P("py_flame_burst"), m);
      lob(dim, m, to, Math.round(clamp(d / 1.1, 5, 16)), 0.12 * d,
        (p, k) => { particle(dim, P("py_trail"), p); if (k % 2 === 0) particle(dim, P("py_embers"), p); },
        (hit) => {
          particle(dim, P("py_flame_burst"), hit);
          particle(dim, P("py_splash"), hit);
          particle(dim, P("py_splash"), add(hit, V(0, 0.3, 0)));
          if (i === 1) sound(dim, SND("pyrathrax.splat"), hit, 1.0, 1.0 + rand(-0.1, 0.1));
          for (const e of foesNear(pet, hit, 1.4 + 0.8 * ctx.power)) {
            if (hurt(e, 2 + 4 * ctx.power, pet, EntityDamageCause.fire)) safe(() => e.setOnFire(3, true));
          }
        });
    });
  });
  return true;
}

// ---------------------------------------------------------------- Gorgauth pup: ground pound
const GOD = HATCH_DATA.gorgauth;
function groundPound(pet, ctx) {
  const dim = pet.dimension;
  face(pet, ctx.at);
  if (!ctx.rider && ctx.target) {                       // hop in close first
    const d = sub(ctx.target.location, pet.location);
    const h = Math.max(0, hlen(d) - 2);
    if (h > 0.5) safe(() => pet.applyImpulse(V(d.x / (hlen(d) || 1) * Math.min(0.9, h * 0.14), 0.32, d.z / (hlen(d) || 1) * Math.min(0.9, h * 0.14))));
  }
  run(pet, GOD.lenTicks, (t) => {
    if (t === 2) sound(dim, SND("gorgauth.growl"), pet.location, 0.9, 1.3);
    if (t < GOD.fireTicks) {
      if (t % 4 === 0) for (const f of GOD.fists) particle(dim, P("py_cinders"), anchor(pet, GOD, f));
      return;
    }
    if (t !== GOD.fireTicks) return;
    const s = scaleOf(pet, GOD);
    const fwd = localToWorld([0, 0, 1], yawOf(pet));
    let c = add(pet.location, mul(fwd, 1.2 * s));
    const g = groundBelow(dim, add(c, V(0, 1.5, 0)), 6);
    if (g) c = V(c.x, g.y, c.z);
    const R = 2.5 + 2.5 * ctx.power;
    sound(dim, SND("gorgauth.pound"), c, 1.4, 1.0 + rand(-0.05, 0.05));
    particle(dim, P("dust_ring"), add(c, V(0, 0.15, 0)));
    for (const f of GOD.fists) particle(dim, P("titan_step"), add(anchor(pet, GOD, f), V(0, 0.1, 0)));
    particle(dim, P("py_debris"), c);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      particle(dim, P("py_cinders"), add(c, V(Math.cos(a) * R * 0.6, 0.3, Math.sin(a) * R * 0.6)));
    }
    for (const e of foesNear(pet, c, R)) {
      const k = 1 - clamp(dist(e.location, c) / R, 0, 1) * 0.5;
      if (hurt(e, (4 + 8 * ctx.power) * k, pet)) push(e, sub(e.location, c), 0.9 + 0.6 * ctx.power, 0.45 + 0.2 * ctx.power);
    }
  });
  return true;
}

// ---------------------------------------------------------------- Cinderwake pup: a water jet (and fast swimming)
const CWD = HATCH_DATA.cinderwake;
function waterJet(pet, ctx) {
  const dim = pet.dimension;
  face(pet, ctx.at);
  run(pet, CWD.lenTicks, (t) => {
    if (t < CWD.fireTicks) {
      if (t % 2 === 0) particle(dim, P("cw_bubbles"), anchor(pet, CWD, CWD.mouths[0]));
      return;
    }
    if (t > CWD.jetEndTicks) return;
    if (ctx.target && !ctx.rider) face(pet, ctx.target.location);
    const m = anchor(pet, CWD, CWD.mouths[0]);
    const aim = aimOf(pet, ctx);
    const dir = norm(sub(aim, m));
    const end = rayEnd(dim, m, dir, 14);
    const w = 0.5 + 0.5 * ctx.power;
    beam(dim, P("cw_lance_halo"), m, end, w * 2.2);
    beam(dim, P("cw_lance_core"), m, end, w);
    if (t === CWD.fireTicks) sound(dim, SND("cinderwake.jet"), m, 1.2, 1.0);
    if (t % 3 === 0) particle(dim, P("cw_splash"), end);
    if (t % 6 === 0) { particle(dim, P("cw_lance_impact"), end); sound(dim, SND("cinderwake.splash"), end, 0.7, 1.2); }
    if ((t - CWD.fireTicks) % 4 === 0) {
      for (const e of foesAlong(pet, m, end, w)) {
        if (hurt(e, 1.5 + 3 * ctx.power, pet)) {
          push(e, dir, 0.5 + 0.4 * ctx.power, 0.15);
          safe(() => e.extinguishFire(false));
        }
      }
    }
  });
  return true;
}
/** in water the Cinderwake pup darts after its owner, trailing bubbles */
function cinderwakeTick(pet) {
  if (!inWater(pet)) return;
  const v = safe(() => pet.getVelocity()) ?? V(0, 0, 0);
  const sp = len(v);
  if (sp > 0.08 && sp < 0.7) safe(() => pet.applyImpulse(mul(v, 0.12)));
  if (sp > 0.15 && system.currentTick % 4 === 0) particle(pet.dimension, P("cw_bubbles"), pet.location);
  const owner = safe(() => world.getEntity(safe(() => pet.getComponent("minecraft:tameable")?.tamedToPlayerId) ?? ""));
  if (owner && owner.dimension.id === pet.dimension.id && !safe(() => pet.getDynamicProperty("vtxp:stay"))) {
    const d = sub(owner.location, pet.location);
    if (len(d) > 8 && len(d) < 48) safe(() => pet.applyImpulse(mul(norm(d), 0.09)));
  }
}

// ---------------------------------------------------------------- Skarnox pup: fission spit (its crystals light up)
const SKD = HATCH_DATA.skarnox;
function setCharge(pet, n) { safe(() => pet.setProperty(P("charge"), clamp(Math.round(n), 0, 7))); }
function fissionSpit(pet, ctx) {
  const dim = pet.dimension;
  face(pet, ctx.at);
  let last = 0;
  let bolt;
  sound(dim, SND("skarnox.charge"), pet.location, 1.0, 1.0);
  run(pet, SKD.lenTicks, (t) => {
    if (t < SKD.chargeEndTicks) {                  // the crystals light up tail -> shoulders
      if (ctx.target && !ctx.rider) face(pet, ctx.target.location);
      const lvl = 1 + Math.floor((t / SKD.chargeEndTicks) * SKD.crystals.length);
      setCharge(pet, lvl);
      for (let i = last; i < lvl; i++) particle(dim, P("sk_crystal_flare"), anchor(pet, SKD, SKD.crystals[i]));
      last = Math.max(last, lvl);
      return;
    }
    if (t < SKD.fireTicks) { setCharge(pet, 7); particle(dim, P("sk_maw"), anchor(pet, SKD, SKD.mouths[0])); return; }
    const m = anchor(pet, SKD, SKD.mouths[0]);
    if (t === SKD.fireTicks) {
      const aim = aimOf(pet, ctx);
      const dir = norm(sub(aim, m));
      bolt = rayEnd(dim, m, dir, 18);
      sound(dim, SND("skarnox.spit"), m, 1.3, 1.0);
      const R = 2 + 1.5 * ctx.power;
      particle(dim, P("sk_beam_impact"), bolt);
      particle(dim, P("sk_pulse_burst"), bolt);
      const hitIds = new Set();
      for (const e of [...foesAlong(pet, m, bolt, 0.6), ...foesNear(pet, bolt, R)]) {
        if (hitIds.has(e.id)) continue;
        hitIds.add(e.id);
        if (hurt(e, 5 + 9 * ctx.power, pet, EntityDamageCause.magic)) push(e, dir, 0.6, 0.3);
      }
    }
    if (bolt && t <= SKD.fireTicks + 4) {
      const w = 0.45 + 0.35 * ctx.power;
      beam(dim, P("sk_beam_halo"), m, bolt, w * 2.6);
      beam(dim, P("sk_beam_core"), m, bolt, w);
    }
    setCharge(pet, 7 - (t - SKD.fireTicks) * 0.7);   // and fade
  }, () => setCharge(pet, 0));
  return true;
}

// ---------------------------------------------------------------- Wither Lord pup: soul skulls (they home in, and wither)
const WLD = HATCH_DATA.witherlord;
const WITHER_TICKS = 100;
/** one small soul skull from `from`: it curves after the foe (or the rider's aim), bursts on the first foe it
 *  reaches, at its goal or on a wall - soul-fire damage and Wither on foes, never on a friend */
function soulSkull(pet, from, ctx, i) {
  const dim = pet.dimension;
  const aim0 = aimOf(pet, ctx);
  let dir = norm(sub(aim0, from));
  const side = V(dir.z, 0, -dir.x);
  dir = norm(add(dir, add(mul(side, (i - 1) * 0.45), V(0, 0.3, 0))));      // the volley fans out, then weaves in
  let p = from;
  const speed = 0.55 + 0.2 * ctx.power;
  const pop = (at, foe) => {
    particle(dim, P("wl_flare_small"), at);
    particle(dim, P("wl_flame_burst"), at);
    sound(dim, SND("witherlord.burst"), at, 0.8, 1.0 + rand(-0.1, 0.1));
    const hit = new Set();
    for (const e of [...(foe ? [foe] : []), ...foesNear(pet, at, 1.2 + 0.6 * ctx.power)]) {
      if (hit.has(e.id)) continue;
      hit.add(e.id);
      if (hurt(e, 2 + 4 * ctx.power, pet, EntityDamageCause.magic)) {
        safe(() => e.addEffect("wither", WITHER_TICKS, { amplifier: ctx.power > 0.9 ? 1 : 0 }));
      }
    }
  };
  flying.add({
    t: 0, n: 40, step: (t) => {
      const goal = aimOf(pet, ctx);
      dir = norm(add(mul(dir, 0.7), mul(norm(sub(goal, p)), 0.3)));
      const wall = safe(() => dim.getBlockFromRay(p, dir, { maxDistance: speed, includeLiquidBlocks: false, includePassableBlocks: false }));
      if (wall) { pop(add(wall.block.location, wall.faceLocation ?? V(0.5, 0.5, 0.5))); return false; }
      p = add(p, mul(dir, speed));
      particle(dim, P("hatch_soul_skull"), p);
      if (t % 2 === 0) particle(dim, P("wl_trail"), p);
      if (t % 4 === 1) particle(dim, P("wl_trail_smoke"), p);
      const foe = foesNear(pet, p, 0.9)[0];
      if (foe || dist(p, goal) < speed) { pop(p, foe); return false; }
      if (t >= 39) pop(p);
      return true;
    },
  });
}
/** the crowned skull and its two little skulls rear back as the scepter's orb flares, then spit (a hatchling has
 *  only the two little ones' worth: two skulls; from young on, three) */
function soulSkulls(pet, ctx) {
  const dim = pet.dimension;
  face(pet, ctx.at);
  const n = (ctx.growth ?? 1) >= 0.35 ? 3 : 2;
  run(pet, WLD.lenTicks, (t) => {
    const M = (ctx.rider ? WLD.mouths_fly : WLD.mouths).map((m) => anchor(pet, WLD, m));
    if (t < WLD.fireTicks) {
      if (ctx.target && !ctx.rider) face(pet, ctx.target.location);
      if (t === 2) sound(dim, SND("witherlord.growl"), pet.location, 0.7, 1.7);
      if (t % 3 === 0) for (const m of M) particle(dim, P("soul_mote"), m);
      if (t === 6) particle(dim, P("wl_flare_small"), anchor(pet, WLD, WLD.orb));
      return;
    }
    if (t !== WLD.fireTicks) return;
    sound(dim, SND("witherlord.skulls"), M[0], 1.2, 1.0 + rand(-0.05, 0.05));
    const from = n === 3 ? [0, 1, 2] : [1, 2];
    from.forEach((j) => {
      particle(dim, P("wl_flare_small"), M[j]);
      soulSkull(pet, M[j], ctx, j === 0 ? 1 : j === 1 ? 0 : 2);
    });
  });
  return true;
}
/** it floats: falls drift down slowly; a little soul fire licks from its wisp */
function witherlordTick(pet) {
  const v = safe(() => pet.getVelocity()) ?? V(0, 0, 0);
  if (v.y < -0.14 && !safe(() => pet.isOnGround)) safe(() => pet.applyImpulse(V(0, Math.min(0.4, -v.y - 0.14), 0)));
  if (system.currentTick % 8 === 0) particle(pet.dimension, P("wl_trail"), anchor(pet, WLD, WLD.wisp));
}

// ---------------------------------------------------------------- egg + hatch effects
function ring(dim, id, c, r, n, y = 0.2) {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    particle(dim, id, add(c, V(Math.cos(a) * r, y, Math.sin(a) * r)));
  }
}

// ---------------------------------------------------------------- the registry calls
const COMMON = { modes: { idle: 0, walk: 1, swim: 2 }, acts: { roar: 1, ability: 2, bite: 3 } };
registerHatchling({
  ...COMMON, key: "pyrathrax", type: HATCH_DATA.pyrathrax.entity, egg: HATCH_DATA.pyrathrax.egg,
  name: "Pyrathrax Pup", noun: "Pyrathrax", parent: "Pyrathrax", color: "§6",
  stages: ["Pyrathrax Hatchling", "Young Pyrathrax", "Adult Pyrathrax"], icon: "hatch_pyrathrax", ride: "walk",
  scale: PYD.scale, tameItem: P("ember_scale"), tameName: "§6Ember Scales", fireBite: true, walkSpeed: 0.3,
  fx: { spark: P("py_embers"), burst: P("py_flame_burst"), rift: P("hell_burst") },
  sounds: { chirp: SND("pyrathrax.chirp"), growl: SND("pyrathrax.growl"), egg: SND("pyrathrax.egg") },
  hatchTitle: "§6§lA PYRATHRAX HATCHLING",
  hatchMessage: "§6§l» A Pyrathrax hatchling broke out of the Cinder Egg!§r§6 Three little heads, a shell still warm "
    + "from the caldera. Feed it §dRiftfruit§6 or §6Ember Scales§6 to help it grow; fully grown it carries you.\n"
    + "§7Use the §dBond Horn§7 to call it or make it stay. It spits §6magma§7 at whatever threatens you.",
  blurb: "Six stubby legs, a stepped basalt shell and three heads that spit magma.",
  ability: { name: "Magma Spit", about: "all three heads lob burning magma", cooldown: 70, range: 14, length: PYD.lenTicks, use: magmaSpit },
  eggFx: (dim, c) => { particle(dim, P("py_sparks"), c); particle(dim, P("py_embers"), add(c, V(0, 0.3, 0))); },
  onHatch: (pet, dim, at) => {
    particle(dim, P("py_flame_burst"), add(at, V(0, 0.6, 0)));
    particle(dim, P("py_smoke"), add(at, V(0, 1, 0)));
    ring(dim, P("py_flame_burst"), at, 1.4, 6);
    sound(dim, SND("pyrathrax.spit"), at, 1.0, 1.4);
  },
});
registerHatchling({
  ...COMMON, key: "gorgauth", type: HATCH_DATA.gorgauth.entity, egg: HATCH_DATA.gorgauth.egg,
  name: "Gorgauth Pup", noun: "Gorgauth", parent: "Gorgauth", color: "§6",
  stages: ["Gorgauth Hatchling", "Young Gorgauth", "Adult Gorgauth"], icon: "hatch_gorgauth", ride: "walk",
  scale: GOD.scale, tameItem: P("ember_crystal"), tameName: "§6Ember Crystals", walkSpeed: 0.28,
  fx: { spark: P("py_cinders"), burst: P("hell_burst"), rift: P("dust_ring") },
  sounds: { chirp: SND("gorgauth.chirp"), growl: SND("gorgauth.growl"), egg: SND("gorgauth.egg") },
  hatchTitle: "§6§lA GORGAUTH HATCHLING",
  hatchMessage: "§6§l» A Gorgauth hatchling cracked out of the Titan Egg!§r§6 It already knuckle-walks like its "
    + "parent. Feed it §dRiftfruit§6 or §6Ember Crystals§6 to help it grow; fully grown it carries you.\n"
    + "§7Use the §dBond Horn§7 to call it or make it stay. It §6ground-pounds§7 anything that comes too close.",
  blurb: "A basalt brawler with a long jaw, horns and knuckle-walking fists.",
  ability: { name: "Ground Pound", about: "slams both fists down: a shockwave that hurls foes back", cooldown: 80, range: 6, length: GOD.lenTicks, use: groundPound },
  eggFx: (dim, c) => { particle(dim, P("py_debris"), add(c, V(0, -0.3, 0))); particle(dim, P("py_cinders"), c); },
  onHatch: (pet, dim, at) => {
    particle(dim, P("dust_ring"), add(at, V(0, 0.1, 0)));
    particle(dim, P("titan_step"), add(at, V(0, 0.1, 0)));
    particle(dim, P("py_debris"), add(at, V(0, 0.4, 0)));
    sound(dim, SND("gorgauth.pound"), at, 0.8, 1.5);
  },
});
registerHatchling({
  ...COMMON, key: "cinderwake", type: HATCH_DATA.cinderwake.entity, egg: HATCH_DATA.cinderwake.egg,
  name: "Cinderwake Pup", noun: "Cinderwake", parent: "Cinderwake", color: "§b",
  stages: ["Cinderwake Hatchling", "Young Cinderwake", "Adult Cinderwake"], icon: "hatch_cinderwake", ride: "swim",
  scale: CWD.scale, tameItem: P("tide_scale"), tameName: "§bTide Scales", walkSpeed: 0.22, swimSpeed: 0.62,
  fx: { spark: P("cw_bubbles"), burst: P("cw_splash"), rift: P("cw_vent_glow") },
  sounds: { chirp: SND("cinderwake.chirp"), growl: SND("cinderwake.growl"), egg: SND("cinderwake.egg") },
  hatchTitle: "§b§lA CINDERWAKE HATCHLING",
  hatchMessage: "§b§l» A Cinderwake hatchling slipped out of the Leviathan Egg!§r§b It breathes water and swims "
    + "like a dart. Feed it §dRiftfruit§b or §bTide Scales§b to help it grow; fully grown you can ride it - fastest in water.\n"
    + "§7Use the §dBond Horn§7 to call it or make it stay. It blasts foes with a §bwater jet§7.",
  blurb: "A sea pup with a croc head, flippers and white vent stacks; it swims fast.",
  ability: { name: "Water Jet", about: "a pressure jet that pushes foes back and puts out fires", cooldown: 90, range: 13, length: CWD.lenTicks, use: waterJet },
  tick: cinderwakeTick,
  eggFx: (dim, c) => { particle(dim, P("cw_vent"), add(c, V(0, 0.4, 0))); particle(dim, P("cw_bubbles"), c); },
  onHatch: (pet, dim, at) => {
    ring(dim, P("cw_splash"), at, 1.2, 8, 0.4);
    particle(dim, P("cw_steam"), add(at, V(0, 0.8, 0)));
    particle(dim, P("cw_vent_glow"), add(at, V(0, 0.6, 0)));
    sound(dim, SND("cinderwake.splash"), at, 1.0, 1.3);
  },
});
registerHatchling({
  ...COMMON, key: "skarnox", type: HATCH_DATA.skarnox.entity, egg: HATCH_DATA.skarnox.egg,
  name: "Skarnox Pup", noun: "Skarnox", parent: "Skarnox", color: "§a",
  stages: ["Skarnox Hatchling", "Young Skarnox", "Adult Skarnox"], icon: "hatch_skarnox", ride: "walk",
  scale: SKD.scale, tameItem: P("tyrant_scale"), tameName: "§aTyrant Scales", walkSpeed: 0.32,
  fx: { spark: P("sk_crystal_flare"), burst: P("sk_beam_impact"), rift: P("sk_crystal_glow") },
  sounds: { chirp: SND("skarnox.chirp"), growl: SND("skarnox.growl"), egg: SND("skarnox.egg") },
  hatchTitle: "§a§lA SKARNOX HATCHLING",
  hatchMessage: "§a§l» A Skarnox hatchling burst out of the Tyrant Egg!§r§a Its little fission crystals flicker. "
    + "Feed it §dRiftfruit§a or §aTyrant Scales§a to help it grow; fully grown it carries you.\n"
    + "§7Use the §dBond Horn§7 to call it or make it stay. Its crystals light up as it charges a §afission spit§7.",
  blurb: "An upright tyrant pup with tusks and green fission crystals down its back and tail.",
  ability: { name: "Fission Spit", about: "its crystals light up tail to shoulders, then it spits a fission bolt", cooldown: 110, range: 16, length: SKD.lenTicks, use: fissionSpit },
  eggFx: (dim, c) => { particle(dim, P("sk_crack"), add(c, V(0, -0.2, 0))); particle(dim, P("sk_crystal_flare"), add(c, V(0, 0.4, 0))); },
  onHatch: (pet, dim, at) => {
    particle(dim, P("sk_pulse_burst"), add(at, V(0, 0.6, 0)));
    ring(dim, P("sk_crystal_flare"), at, 1.2, 8, 0.5);
    sound(dim, SND("skarnox.charge"), at, 0.8, 1.4);
  },
});

registerHatchling({
  ...COMMON, modes: { idle: 0, walk: 1, fly: WLD.flyMode }, key: "witherlord", type: WLD.entity, egg: WLD.egg,
  name: "Wither Lord Pup", noun: "Wither Lord", parent: "Wither Lord", color: "§3",
  stages: ["Wither Lord Hatchling", "Young Wither Lord", "Adult Wither Lord"], icon: "hatch_witherlord", ride: "fly",
  scale: WLD.scale, tameItem: P("soul_ember"), tameName: "§bSoul Embers", walkSpeed: 0.3, flySpeed: 0.55,
  immune: ["wither"],
  fx: { spark: P("soul_mote"), burst: P("wl_flame_burst"), rift: P("wl_rise") },
  sounds: { chirp: SND("witherlord.chirp"), growl: SND("witherlord.growl"), egg: SND("witherlord.egg") },
  hatchTitle: "§3§lA WITHER LORD HATCHLING",
  hatchMessage: "§3§l» A Wither Lord hatchling rose out of the Soul Egg!§r§3 A little crowned skull with two smaller ones "
    + "beside it, floating on a wisp of soul fire. Feed it §dRiftfruit§3 or §bSoul Embers§3 to help it grow; fully grown it "
    + "carries you through the air.\n§7Use the §dBond Horn§7 to call it or make it stay. It spits §3soul skulls§7 that wither its foes. "
    + "Wither never harms it, nor you while you ride it.",
  blurb: "A floating little soul-fire monarch: a crowned skull, two ram-horned skulls and a tiny scepter.",
  ability: { name: "Soul Skulls", about: "two or three homing soul skulls that wither what they hit", cooldown: 80, range: 16, length: WLD.lenTicks, use: soulSkulls },
  tick: witherlordTick,
  eggFx: (dim, c) => { particle(dim, P("soul_mote"), add(c, V(0, 0.2, 0))); particle(dim, P("wl_embers"), add(c, V(0, 0.4, 0))); },
  onHatch: (pet, dim, at) => {
    particle(dim, P("wl_flare"), add(at, V(0, 0.8, 0)));
    particle(dim, P("wl_rise"), add(at, V(0, 0.2, 0)));
    ring(dim, P("wl_flame_burst"), at, 1.2, 6, 0.4);
    sound(dim, SND("witherlord.skulls"), at, 0.9, 1.3);
  },
});

// ---------------------------------------------------------------- codex
registerCodexChapter("pets", { title: "Hatchlings", icon: UICON("egg"), order: 70 });   // was "Hydra Companions"
registerCodexPage("pets", { id: "pets:hatch", title: "Hatching", icon: UICON("egg"), order: 0, body: () =>
  "§7Every boss you defeat leaves an egg where it falls: Vorthanax a §5Hydra Egg§7, Pyrathrax a §6Cinder Egg§7, "
  + "Gorgauth a §6Titan Egg§7, Cinderwake a §bLeviathan Egg§7, Skarnox a §aTyrant Egg§7 and the Wither Lord a §3Soul "
  + "Egg§7 (if there is no dry ground the egg lands beside you as an item: place it anywhere).\n\n§7Stay within 8 blocks of an egg: it cracks "
  + "three times, then hatches a hatchling bonded to the nearest player, who also receives a §dBond Horn§7.\n\n"
  + "§7Wild hatchlings (spawn eggs) are tamed with their parent's scales: a §5Hydra Scale§7, §6Ember Scale§7, "
  + "§6Ember Crystal§7, §bTide Scale§7, §aTyrant Scale§7 or §bSoul Ember§7.\n\n§d§lBond Horn§r\n" + recipeText(`${NS}:bond_horn`) });
registerCodexPage("pets", { id: "pets:raise", title: "Raising and Riding", icon: UICON("mount"), order: 1, body:
  "§7A hatchling grows while it is loaded: about two in-game days from hatchling to adult. Feed it §dRiftfruit§7 "
  + "(+3%) or its parent's scales (+8%) to speed it up. At 35% it becomes young; fully grown it can be ridden.\n\n"
  + "§7Use the Bond Horn for the §dBond§7 menu: call it to you, ride it, stay or follow, rename it, switch companions.\n\n"
  + "§7A §5hydra§7 flies: jump to take off, move to fly where you look, glide down to land; the horn fires its maw "
  + "lasers. The §6Pyrathrax§7, §6Gorgauth§7 and §aSkarnox§7 adults walk (jump to leap), the §bCinderwake§7 adult "
  + "swims fast where you look and the §3Wither Lord§7 adult hovers: move to fly where you look, jump to rise, look "
  + "down to sink, let go to hover. While you ride, the horn uses its ability. Sneak to climb off.\n\n"
  + "§7Pets never hurt you, other players, villagers, the realm folk or other pets. A fallen one can be called back after 2 minutes." });
for (const [key, D] of Object.entries(HATCH_DATA)) {
  const pages = {
    pyrathrax: ["Pyrathrax Hatchling", "§6Cinder Egg§7 - left by Pyrathrax in the Ember Abyss.\n\n§7Six stubby legs, a stepped "
      + "basalt shell with a glowing crater and three little heads on a collar - Pyrathrax in miniature.\n\n§6§lMagma Spit§r\n"
      + "§7All three heads rear back and lob burning magma at a foe (or where you look while riding). Each glob "
      + "splashes and sets what it hits on fire. Its bite burns too.\n\n§7Feed: §dRiftfruit§7, §6Ember Scales§7. Fire- and lava-proof. Ride: walks."],
    gorgauth: ["Gorgauth Hatchling", "§6Titan Egg§7 - left by Gorgauth, the titan.\n\n§7A stocky basalt pup with purple horns, a "
      + "long jaw and knuckle-walking fists, magma glowing through its hide.\n\n§6§lGround Pound§r\n§7It rears up and slams "
      + "both fists down: a shockwave that hurts and hurls back every foe around it (it hops in close first).\n\n"
      + "§7Feed: §dRiftfruit§7, §6Ember Crystals§7. Fire- and lava-proof. Ride: walks."],
    cinderwake: ["Cinderwake Hatchling", "§bLeviathan Egg§7 - left by Cinderwake in the Tidewake Sea (it often washes up "
      + "beside you as an item).\n\n§7A navy sea pup with a crocodile head on a raised neck, flippers and white vent "
      + "stacks. It breathes water and swims fast, darting after you.\n\n§b§lWater Jet§r\n§7A pressure jet that hurts and "
      + "pushes foes back and puts out burning things.\n\n§7Feed: §dRiftfruit§7, §bTide Scales§7. Ride: walks, and swims "
      + "fast where you look in water (look down to dive, jump to rise)."],
    skarnox: ["Skarnox Hatchling", "§aTyrant Egg§7 - left by Skarnox in the Glowscar Wastes.\n\n§7An upright tyrant pup with "
      + "tusks, a plated back and green fission crystals along its tail and shoulders.\n\n§a§lFission Spit§r\n§7Its crystals "
      + "light up one by one, tail to shoulders, then its eyes and maw blaze and it spits a fission bolt that bursts "
      + "where it lands.\n\n§7Feed: §dRiftfruit§7, §aTyrant Scales§7. Ride: walks."],
    witherlord: ["Wither Lord Hatchling", "§3Soul Egg§7 - left by the Wither Lord in the Throne Hall of the Soulspire "
      + "Expanse, every time he falls (the Hollow Crown calls him back).\n\n§7A floating little monarch: a big crowned "
      + "skull, two ram-horned skulls on stubby necks, a gold-trimmed breastplate over a soul-fire heart, a short robe on "
      + "a wisp of soul fire and a tiny scepter.\n\n§3§lSoul Skulls§r\n§7Its scepter's orb flares and its skulls spit "
      + "small soul skulls that curve after a foe and burst, withering what they hit (two from a hatchling, three once "
      + "it is young).\n\n§7Wither never harms it - nor you while you ride it. Feed: §dRiftfruit§7, §bSoul Embers§7. "
      + "Ride: flies (jump to rise, look down to sink)."],
  }[key];
  if (!pages || !D) continue;
  registerCodexPage("pets", { id: `pets:${key}`, title: pages[0], icon: UICON(`hatch_${key}`), order: 3 + Object.keys(HATCH_DATA).indexOf(key), body: pages[1] });
}

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(tickAll, 1);
});

/** for sims and other modules: the running ability count (0 when idle) */
export function abilitiesRunning() { return running.size + flying.size; }
