// The creatures of the Tidewake Sea and the Glowscar Wastes (entities and models: build/gen_realms4.py). The
// behavior files give them their walk / swim / flight and a plain melee bite; this module adds what makes each
// one different, always with a tell first (an animation, a sound and particles) so it can be dodged:
//   Reef Clacker     snaps its claws; struck, it may pull into its shell for a moment (much harder to hurt)
//   Lantern Eel      its lure charges, then a jolt runs through the water round it (only swimmers are hit)
//   Tide Sentinel    raises both fists, then slams a ring of surf (keep out of the ring, or jump it)
//   Gale Ray         circles high, then dives at you in a straight line (side-step the dive)
//   Glowmaw Stalker  crouches and growls, then pounces; its bite is radioactive
//   Sludge Bloater   swells up (1.6 s), then bursts in a cloud of toxic gas that lingers; dies in an acid pool
//   Scrap Walker     its lamp locks on (0.6 s), then three rivets fly at the spot it locked (keep moving)
//   Fission Mite     swarms; each one pops in a small flash of radiation when it dies
// The animations read the int property vorthanax:act (0 idle / 1 attack / 2.. abilities); this module sets it and
// drops it back to 0 when the move is over. Sounds the pack has no entity sound file for (hurt, death, ambient)
// are played from here; steps and attack sounds are keyed into the animations.
import { world, system, EntityDamageCause, MolangVariableMap } from "@minecraft/server";
import { NS, V, add, sub, mul, norm, dist, hdist, rand, clamp, safe, valid, particle, sound, shake,
  isTargetablePlayer, difficultyMult, rayDist, localToWorld, strike, dimOf } from "./lib.js";
import { R4_MOBS, R4_ACT_TICKS } from "./realm4_data.js";
import { addRads } from "./scar_life.js";

const ACT = `${NS}:act`;
const KIND = new Map(R4_MOBS.map((n) => [`${NS}:${n}`, n]));
const ST = new Map();          // entity id -> state
const TICK = 2;                // the loop runs every TICK ticks
let now = 0;

function state(e) {
  let s = ST.get(e.id);
  if (!s) {
    s = { act: 0, actEnd: 0, cd: now + 40 + Math.floor(Math.random() * 60), amb: now + 60 + Math.floor(Math.random() * 200),
      hurtSnd: 0, plan: [], guardEnd: 0 };
    ST.set(e.id, s);
  }
  return s;
}
/** play move `a` (R4_ACT_TICKS long) */
function setAct(e, s, a) {
  const n = KIND.get(e.typeId);
  safe(() => e.setProperty(ACT, a));
  s.act = a;
  s.actEnd = now + (R4_ACT_TICKS[n]?.[a] ?? 10);
}
/** run fn(e) `delay` ticks into the current move (dropped if the creature dies first) */
function plan(s, delay, fn) { s.plan.push([now + delay, fn]); }
const fx = (dim, id, loc, vars) => particle(dim, `${NS}:${id}`, loc, vars);
const snd = (dim, n, key, loc, vol = 1, pitch = 1) => sound(dim, `${NS}.r4.${n}.${key}`, loc, vol, rand(0.92, 1.08) * pitch);
const up = (l, y) => V(l.x, l.y + y, l.z);
function scaled(n) { return Math.max(1, Math.round(n * difficultyMult())); }
/** the nearest player this creature may hunt */
function quarry(e, range) {
  let best, bd = range;
  for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: range })) ?? []) {
    if (!isTargetablePlayer(p)) continue;
    const d = dist(p.location, e.location);
    if (d < bd) { bd = d; best = p; }
  }
  return best ? { p: best, d: bd } : undefined;
}
function knock(p, from, h, v) {
  const d = norm(V(p.location.x - from.x, 0, p.location.z - from.z));
  if (p.typeId === "minecraft:player") safe(() => p.applyKnockback({ x: d.x * h, z: d.z * h }, v));
  else safe(() => p.applyImpulse(V(d.x * h * 0.6, v * 0.6, d.z * h * 0.6)));
}
function slow(p, ticks, amp = 0) { safe(() => p.addEffect("slowness", ticks, { amplifier: amp, showParticles: true })); }
function yawOf(e) { return safe(() => e.getRotation().y) ?? 0; }
/** a point on the creature (blocks: x left, y up, z forward) */
function point(e, l) { return add(e.location, localToWorld(l, yawOf(e))); }
function lineVars(dir) {
  const m = new MolangVariableMap();
  m.setVector3("variable.dir", dir);
  return m;
}
/** distance from point q to segment ab */
function segDist(q, a, b) {
  const ab = sub(b, a), L2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
  const t = L2 > 0 ? clamp(((q.x - a.x) * ab.x + (q.y - a.y) * ab.y + (q.z - a.z) * ab.z) / L2, 0, 1) : 0;
  return dist(q, add(a, mul(ab, t)));
}

// ---------------------------------------------------------------- abilities (one per creature)
const ABILITY = {
  reef_clacker() { return false; },         // its trick is defensive (see onHurt)

  lantern_eel(e, s, q) {
    if (q.d > 5 || !safe(() => q.p.isInWater)) return false;
    setAct(e, s, 2);                         // the lure charges (particles + sound keyed in the animation)
    snd(e.dimension, "lantern_eel", "charge", e.location, 1, 1.1);
    plan(s, 16, () => {
      const dim = e.dimension, c = up(e.location, 0.4);
      fx(dim, "tw_zap_flash", c); fx(dim, "tw_zap_ring", c); fx(dim, "tw_zap", c);
      snd(dim, "lantern_eel", "zap", c, 1.2);
      for (const p of safe(() => dim.getPlayers({ location: c, maxDistance: 4.5 })) ?? []) {
        if (!isTargetablePlayer(p) || !safe(() => p.isInWater)) continue;
        // a few arcs from the lure to whoever it reaches
        for (let i = 1; i <= 3; i++) fx(dim, "tw_arc", add(c, mul(sub(up(p.location, 0.9), c), i / 4)));
        strike(p, scaled(4), e, EntityDamageCause.lightning);
        slow(p, 40, 1);
      }
    });
    s.cd = now + 120;
    return true;
  },

  tide_sentinel(e, s, q) {
    if (q.d > 5.5) return false;
    setAct(e, s, 2);                         // both fists go up (slam_charge particles keyed in)
    snd(e.dimension, "tide_sentinel", "charge", e.location, 1.2, 0.9);
    plan(s, 18, () => {
      const dim = e.dimension, c = e.location, f = point(e, [0, 0.1, 1.2]);
      fx(dim, "tw_flash", up(f, 0.5)); fx(dim, "tw_slam_ring", up(f, 0.15)); fx(dim, "tw_slam_ring2", up(f, 0.1));
      fx(dim, "tw_foam", f); fx(dim, "tw_spray", up(f, 0.4));
      snd(dim, "tide_sentinel", "slam", c, 1.6);
      shake(dim, c, 12, 0.35, 0.4);
      for (const p of safe(() => dim.getPlayers({ location: f, maxDistance: 6 })) ?? []) {
        if (!isTargetablePlayer(p)) continue;
        if (p.location.y - f.y > 1.6) continue;              // jumped over the ring
        const d = hdist(p.location, f);
        strike(p, scaled(d < 3 ? 7 : 4), e);
        knock(p, f, 1.1, 0.45);
        slow(p, 50, 1);
      }
    });
    s.cd = now + 160;
    return true;
  },

  gale_ray(e, s, q) {
    if (q.d < 4 || q.d > 16 || e.location.y < q.p.location.y + 1.5) return false;
    setAct(e, s, 2);                         // tucks its wings and drops (trail keyed in)
    snd(e.dimension, "gale_ray", "swoop", e.location, 1.2);
    const aim = up(q.p.location, 0.8);
    plan(s, 6, () => {
      const d = norm(sub(aim, e.location));
      safe(() => { e.clearVelocity(); e.applyImpulse(mul(d, 1.5)); });
      s.dive = { until: now + 14, hit: false };
      fx(e.dimension, "tw_spray", e.location);
    });
    s.cd = now + 100;
    return true;
  },

  glowmaw_stalker(e, s, q) {
    if (q.d < 3.5 || q.d > 10) return false;
    setAct(e, s, 2);                         // crouch, growl, leap
    snd(e.dimension, "glowmaw_stalker", "growl", e.location, 1.2);
    const target = q.p;
    plan(s, 5, () => {
      if (!valid(target)) return;
      const d = norm(V(target.location.x - e.location.x, 0, target.location.z - e.location.z));
      const k = clamp(dist(target.location, e.location) / 7, 0.7, 1.3);
      safe(() => e.applyImpulse(V(d.x * 1.1 * k, 0.48, d.z * 1.1 * k)));
      s.dive = { until: now + 14, hit: false };
    });
    s.cd = now + 140;
    return true;
  },

  sludge_bloater(e, s, q) {
    if (q.d > 4.5) return false;
    setAct(e, s, 2);                         // swells for 1.6 s
    snd(e.dimension, "sludge_bloater", "inflate", e.location, 1.2);
    plan(s, R4_ACT_TICKS.sludge_bloater["2"], () => {
      setAct(e, s, 3);
      burst(e.dimension, e.location, e, 4.5, 12);
    });
    s.cd = now + 200;
    return true;
  },

  scrap_walker(e, s, q) {
    if (q.d < 5 || q.d > 20) return false;
    const eye = point(e, [0, 1.75, 0.4]);
    const to = up(q.p.location, 1.0);
    if (rayDist(e.dimension, eye, norm(sub(to, eye)), q.d) < q.d - 1.2) return false;   // no clear shot
    setAct(e, s, 2);
    snd(e.dimension, "scrap_walker", "lock", e.location, 1.2);
    fx(e.dimension, "sc_lamp", eye);
    const target = q.p;
    let aim;
    plan(s, 12, () => {                      // the lamp locks: the rivets go where you stood
      if (!valid(target)) return;
      aim = up(target.location, 1.0);
      fx(e.dimension, "sc_ring", up(target.location, 0.1));
    });
    for (const t of [16, 20, 24]) plan(s, t, () => { if (aim) rivet(e, aim); });
    s.cd = now + 180;
    return true;
  },

  fission_mite() { return false; },          // a swarmer: it just bites (and pops when it dies)
};

/** a cloud of toxic gas: a burst now and a lingering cloud for a few seconds */
function burst(dim, at, src, r, rads) {
  const c = up(at, 0.6);
  fx(dim, "sc_flash", c); fx(dim, "sc_gas_puff", c); fx(dim, "sc_ring", up(at, 0.1)); fx(dim, "sc_gas_glow", c);
  sound(dim, `${NS}.r4.sludge_bloater.burst`, c, 1.4, rand(0.9, 1.05));
  for (const p of safe(() => dim.getPlayers({ location: c, maxDistance: r })) ?? []) {
    if (!isTargetablePlayer(p)) continue;
    strike(p, scaled(2), valid(src) ? src : undefined, EntityDamageCause.magic);
    safe(() => p.addEffect("poison", 80, { amplifier: 0, showParticles: true }));
    addRads(p, rads);
  }
  const until = now + 120;
  clouds.push({ dim, at: c, until, r: 3.5 });
}
const clouds = [];
function cloudTick() {
  for (let i = clouds.length - 1; i >= 0; i--) {
    const g = clouds[i];
    if (now >= g.until) { clouds.splice(i, 1); continue; }
    if (now % 10 !== 0) continue;
    fx(g.dim, "sc_gas", g.at); if (now % 20 === 0) fx(g.dim, "sc_gas_glow", g.at);
    for (const p of safe(() => g.dim.getPlayers({ location: g.at, maxDistance: g.r })) ?? []) {
      if (!isTargetablePlayer(p)) continue;
      addRads(p, 2);
      safe(() => p.addEffect("poison", 40, { amplifier: 0, showParticles: true }));
    }
  }
}
/** one rivet from the walker's gun to `aim` (and a little past it) */
function rivet(e, aim) {
  if (!valid(e)) return;
  const dim = e.dimension;
  const muzzle = point(e, [0.69, 1.69, 0.97]);
  const d = norm(sub(aim, muzzle));
  const range = rayDist(dim, muzzle, d, dist(muzzle, aim) + 6);
  const end = add(muzzle, mul(d, range));
  fx(dim, "sc_muzzle", muzzle);
  snd(dim, "scrap_walker", "shot", muzzle, 1.3);
  const vars = lineVars(d);
  for (let t = 1; t < range; t += 1.6) fx(dim, "sc_rivet", add(muzzle, mul(d, t)), vars);
  let hit = false;
  for (const p of safe(() => dim.getPlayers({ location: muzzle, maxDistance: range + 2 })) ?? []) {
    if (!isTargetablePlayer(p)) continue;
    if (segDist(up(p.location, 0.9), muzzle, end) > 1.1) continue;
    strike(p, scaled(3), e, EntityDamageCause.projectile);
    fx(dim, "sc_rivet_hit", up(p.location, 1));
    hit = true;
  }
  if (!hit) fx(dim, "sc_rivet_hit", end);
}

// ---------------------------------------------------------------- the loop
function tickMob(e, n) {
  const s = state(e);
  // planned moments of the current move
  if (s.plan.length) {
    const due = s.plan.filter((x) => x[0] <= now);
    s.plan = s.plan.filter((x) => x[0] > now);
    for (const [, fn] of due) safe(fn);
  }
  if (!valid(e)) return;
  if (s.act && now >= s.actEnd) { safe(() => e.setProperty(ACT, 0)); s.act = 0; }
  // a dive / pounce in flight: the first player it reaches is hit
  if (s.dive && now <= s.dive.until && !s.dive.hit) {
    fx(e.dimension, n === "gale_ray" ? "tw_ray_trail" : "sc_pounce_trail", up(e.location, 0.5));
    for (const p of safe(() => e.dimension.getPlayers({ location: up(e.location, 0.5), maxDistance: 1.9 })) ?? []) {
      if (!isTargetablePlayer(p)) continue;
      s.dive.hit = true;
      if (n === "gale_ray") { strike(p, scaled(3), e); knock(p, e.location, 0.8, 0.35); fx(e.dimension, "tw_spray", up(p.location, 1)); }
      else { strike(p, scaled(5), e); addRads(p, 8); fx(e.dimension, "sc_drool", up(p.location, 1)); }
      break;
    }
  }
  // the clacker's shell
  if (n === "reef_clacker" && s.guardEnd && now >= s.guardEnd) s.guardEnd = 0;
  // ambient calls (only with someone around to hear them)
  if (now >= s.amb) {
    s.amb = now + 120 + Math.floor(Math.random() * 220);
    if (safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 20 }).length)) snd(e.dimension, n, "ambient", e.location, 0.8);
  }
  // per-creature idle effects the animations do not cover
  if (n === "fission_mite" && now % 20 === 0) fx(e.dimension, "sc_rad_motes", up(e.location, 0.3));
  if (n === "sludge_bloater" && now % 40 === 0) fx(e.dimension, "sc_drool", up(e.location, 0.4));
  // a new move
  if (s.act || now < s.cd || s.plan.length) return;
  const q = quarry(e, 22);
  if (!q) return;
  if (!ABILITY[n](e, s, q)) s.cd = now + 10;
}
function loop() {
  now += TICK;
  cloudTick();
  const dims = new Set();
  for (const p of world.getAllPlayers()) if (valid(p)) dims.add(p.dimension.id);
  const seen = new Set();
  for (const id of dims) {
    const dim = dimOf(id);
    for (const fam of ["vtx_tide", "vtx_scar"]) {
      for (const e of safe(() => dim.getEntities({ families: [fam] })) ?? []) {
        const n = KIND.get(e.typeId);
        if (!n || !valid(e)) continue;
        seen.add(e.id);
        try { tickMob(e, n); } catch (_) { }
      }
    }
  }
  if (now % 200 === 0) for (const id of [...ST.keys()]) if (!seen.has(id)) ST.delete(id);
}

// ---------------------------------------------------------------- events
world.afterEvents.entityHitEntity.subscribe((ev) => {
  const e = ev.damagingEntity, v = ev.hitEntity;
  const n = e && KIND.get(safe(() => e.typeId));
  if (!n || !valid(e)) return;
  const s = state(e);
  if (!s.act) setAct(e, s, 1);
  if (!valid(v) || v.typeId !== "minecraft:player") return;
  // the realm's own sting on top of the bite
  if (n === "glowmaw_stalker") addRads(v, 6);
  else if (n === "fission_mite") addRads(v, 4);
  else if (n === "sludge_bloater") { addRads(v, 5); safe(() => v.addEffect("poison", 60, { amplifier: 0 })); }
  else if (n === "lantern_eel") fx(v.dimension, "tw_zap", up(v.location, 1));
  else if (n === "reef_clacker") fx(v.dimension, "tw_snap", up(v.location, 1));
});
world.afterEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  const n = e && KIND.get(safe(() => e.typeId));
  if (!n || !valid(e)) return;
  const s = state(e);
  if (now >= s.hurtSnd) { s.hurtSnd = now + 8; snd(e.dimension, n, "hurt", e.location); }
  // struck clackers pull into their shell for 1.5 s (a third of the time): wait it out or go round it
  if (n === "reef_clacker" && !s.guardEnd && !s.act && Math.random() < 0.35) {
    setAct(e, s, 2);
    s.guardEnd = now + 30;
    safe(() => e.addEffect("resistance", 30, { amplifier: 3, showParticles: false }));
    fx(e.dimension, "tw_shell", up(e.location, 0.8));
  }
}, { entityTypes: [...KIND.keys()] });
world.afterEvents.entityDie.subscribe((ev) => {
  const e = ev.deadEntity;
  const n = e && KIND.get(safe(() => e.typeId));
  if (!n) return;
  const dim = safe(() => e.dimension), at = safe(() => ({ ...e.location }));
  ST.delete(safe(() => e.id));
  if (!dim || !at) return;
  snd(dim, n, "death", at, 1.1);
  const c = up(at, 0.6);
  switch (n) {
    case "reef_clacker": fx(dim, "tw_shell", c); fx(dim, "tw_snap", c); break;
    case "lantern_eel": fx(dim, "tw_zap_flash", c); fx(dim, "tw_breath", c); break;
    case "tide_sentinel": fx(dim, "tw_flash", up(at, 1.2)); fx(dim, "tw_slam_ring", up(at, 0.1)); fx(dim, "tw_foam", at); fx(dim, "tw_spray", up(at, 1)); break;
    case "gale_ray": fx(dim, "tw_spray", c); fx(dim, "tw_foam", c); break;
    case "glowmaw_stalker": fx(dim, "sc_flash", c); fx(dim, "sc_drool", c); fx(dim, "sc_rad_motes", c); break;
    case "sludge_bloater":
      fx(dim, "sc_acid_pool", up(at, 0.05));
      burst(dim, at, undefined, 3.5, 8);
      break;
    case "scrap_walker": fx(dim, "sc_flash", up(at, 1.4)); fx(dim, "sc_rivet_hit", up(at, 1.4)); fx(dim, "sc_stack_smoke", up(at, 2)); break;
    case "fission_mite":
      // a small flash of radiation: nothing lethal, but a swarm popping at once stings
      fx(dim, "sc_mite_pop", c); fx(dim, "sc_flash", c); fx(dim, "sc_ring", up(at, 0.1));
      sound(dim, `${NS}.r4.fission_mite.pop`, c, 1.2, rand(0.9, 1.2));
      for (const p of safe(() => dim.getPlayers({ location: c, maxDistance: 3 })) ?? []) {
        if (!isTargetablePlayer(p)) continue;
        addRads(p, 5);
        strike(p, 1, undefined, EntityDamageCause.magic);
      }
      break;
    default: break;
  }
}, { entityTypes: [...KIND.keys()] });

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { loop(); } catch (_) { } }, TICK);
});
/** for the headless runs */
export function r4State(e) { return ST.get(e.id); }
