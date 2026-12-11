// THE EMBER ABYSS, ALIVE - its creatures and its moods (the lands themselves: realm3.js).
// Creatures (family vtx_realm_hostile, so the arena guard clears them from the Caldera and the Colossus Pit; never
// spawned in Kilnreach or on the arrival plaza), each with one trick of its own:
//   Slagback     - a slow slag brute (Dravkhar's garrison); its back glows, then it slams the ground flat
//   Scorch Skink - a quick lava lizard; lobs arcs of burning spit
//   Pyremoth     - drifts overhead and drops bursting clouds of pyre dust
//   Ash Shade    - walks only in an ash storm; its touch heats you up; it crumbles when the storm passes
// The moods: geysers (step on a vent pad, it rumbles, then throws you - straight up, or in a long arc to the next
// catapult), obsidian bridges (a rune by the Molten Sea grows a bridge to its partner; it cools away a minute later,
// never under anyone), ash storms (every few minutes: thick haze, falling ash, and heat for anyone out in the open,
// cooled by a roof, water, the Kilnreach well or a Quench Tonic - heat slows and weakens and stings, but never kills)
// and the lava's one mercy (fall in and the Abyss heaves you back to where you last stood, once every 90 s).
import { world, system, GameMode, EntityDamageCause } from "@minecraft/server";
import { NS, ABYSS, V, add, sub, mul, len, hdist, safe, valid, particle, sound, rand, randInt, strike, difficultyMult } from "./lib.js";
import { registerRealmMob } from "./realm_spawns.js";
import { inArena } from "./arena_guard.js";
import { SITE3, startRide, riding, protectFall, tempo, preyOf, act, shoot, garrison, ventInfo } from "./realm3.js";

const T = (n) => `${NS}:${n}`;
const SLAG = T("slagback"), SKINK = T("scorch_skink"), MOTH = T("pyremoth"), SHADE = T("ash_shade");
export const ABYSS_MOBS = [SLAG, SKINK, MOTH, SHADE];
const GEYSER = T("geyser_vent"), TONIC = T("quench_tonic");
const FX = (n) => `${NS}:rl_${n}`;
const P3 = (a) => V(a[0], a[1], a[2]);
const dmg = (n) => n * (safe(() => difficultyMult()) ?? 1);

// ---------------------------------------------------------------- the ash storm (state first: spawning reads it)
// storm.clock only runs while someone is in the Abyss: the first storm comes four minutes into a visit
export const storm = { on: false, next: 20 * 240, end: 0, clock: 0 };
const STORM = { gapMin: 20 * 300, gapMax: 20 * 480, lenMin: 20 * 60, lenMax: 20 * 90 };

// ---------------------------------------------------------------- spawning (rare-ish, in ones and twos)
export const ABYSS_SPAWNS = [
  registerRealmMob({ dim: ABYSS, typeId: SLAG, weight: 4, group: [1, 1], cap: 2, minDist: 22, maxDist: 44 }),
  registerRealmMob({ dim: ABYSS, typeId: SKINK, weight: 6, group: [1, 2], cap: 5, minDist: 20, maxDist: 42 }),
  registerRealmMob({ dim: ABYSS, typeId: MOTH, weight: 5, group: [1, 2], cap: 4, minDist: 20, maxDist: 40, surface: false }),
  registerRealmMob({ dim: ABYSS, typeId: SHADE, weight: 8, group: [1, 2], cap: 4, minDist: 18, maxDist: 36 }),
];
tempo(ABYSS_SPAWNS, 0.45, (m) => m.typeId !== SHADE || storm.on);   // shades only walk in the storm
if (SITE3.dravkhar?.posts) garrison("dravkhar", SLAG, SITE3.dravkhar.posts);

// ---------------------------------------------------------------- heat
const heat = new Map();       // player id -> 0..100
const quenched = new Map();   // player id -> tick the tonic wears off
export function heatOf(p) { return heat.get(p.id) ?? 0; }
export function addHeat(p, n) { if ((quenched.get(p.id) ?? 0) < system.currentTick) heat.set(p.id, Math.max(0, Math.min(100, heatOf(p) + n))); }
export function quench(p, ticks = 3600) {
  quenched.set(p.id, system.currentTick + ticks);
  heat.set(p.id, 0);
  particle(p.dimension, FX("quench"), add(p.location, V(0, 1, 0)));
  sound(p.dimension, "random.fizz", p.location, 0.8, 1.2);
}

// ---------------------------------------------------------------- the creatures' tricks
const brain = new Map();
const B = (e) => brain.get(e.id) ?? (brain.set(e.id, { cd: system.currentTick + randInt(40, 100), idle: system.currentTick + randInt(60, 200) }), brain.get(e.id));
const chest = (e) => add(e.location, V(0, 1.0, 0));

function slam(e) {
  act(e, 2, 28);
  const dim = e.dimension;
  particle(dim, FX("abyss_glow"), add(e.location, V(0, 2.0, 0)));
  particle(dim, FX("geyser_warn"), e.location);
  sound(dim, "vorthanax.slag_idle", e.location, 1, 0.7);
  system.runTimeout(() => {
    if (!valid(e)) return;
    const at = e.location;
    particle(dim, FX("abyss_ring_big"), add(at, V(0, 0.1, 0)));
    particle(dim, FX("abyss_ring"), add(at, V(0, 0.15, 0)));
    particle(dim, FX("abyss_sparks"), add(at, V(0, 0.4, 0)));
    particle(dim, FX("abyss_flash"), add(at, V(0, 0.6, 0)));
    particle(dim, FX("embers"), at);
    particle(dim, FX("smoke"), at);
    sound(dim, "vorthanax.slag_slam", at, 1, 1);
    for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 4.5 })) ?? []) {
      if (!valid(p)) continue;
      const d = sub(p.location, at), L = Math.hypot(d.x, d.z) || 1;
      strike(p, dmg(6), e);
      safe(() => p.applyKnockback({ x: d.x / L * 1.0, z: d.z / L * 1.0 }, 0.45));
    }
  }, 16);
}
function spit(e, prey) {
  act(e, 2, 12);
  const dim = e.dimension;
  sound(dim, "vorthanax.skink_spit", e.location, 1, rand(0.9, 1.1));
  system.runTimeout(() => {
    if (!valid(e) || !valid(prey)) return;
    const from = add(e.location, V(0, 0.6, 0)), to = add(prey.location, V(0, 0.8, 0));
    const d = sub(to, from), flat = Math.hypot(d.x, d.z);
    const t = Math.max(8, flat / 0.7), g = 0.05;
    const vel = V(d.x / t, d.y / t + 0.5 * g * t, d.z / t);
    particle(dim, FX("abyss_flash"), from);
    shoot({ dim, pos: from, vel, gravity: g, life: Math.ceil(t) + 20, radius: 0.6, owner: e,
      trail: [[FX("spit"), 1], [FX("fire"), 3]],
      hit: (p, at) => { strike(p, dmg(3), e); safe(() => p.setOnFire(3, true)); particle(dim, FX("abyss_sparks"), at); },
      land: (at) => { particle(dim, FX("abyss_pixels"), at); particle(dim, FX("fire"), at); } });
  }, 6);
}
function dustBomb(e, prey) {
  act(e, 2, 16);
  const dim = e.dimension;
  sound(dim, "vorthanax.moth_idle", e.location, 1, 1.4);
  const from = add(e.location, V(0, -0.2, 0));
  const d = sub(prey.location, from), L = Math.hypot(d.x, d.z) || 1;
  const burst = (at) => {
    particle(dim, FX("smoke"), at);
    particle(dim, FX("embers"), at);
    particle(dim, FX("abyss_flash"), at);
    particle(dim, FX("abyss_ring"), at);
    sound(dim, "vorthanax.moth_bomb", at, 1, 1);
    for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 2.8 })) ?? []) {
      if (!valid(p)) continue;
      strike(p, dmg(3), e);
      safe(() => p.setOnFire(2, true));
    }
  };
  shoot({ dim, pos: from, vel: V(d.x / L * Math.min(0.25, L / 20), -0.1, d.z / L * Math.min(0.25, L / 20)), gravity: 0.03, life: 60,
    radius: 0.8, owner: e, trail: [[FX("embers"), 3], [FX("abyss_trail"), 2]], hit: (p, at) => burst(at), land: (at) => burst(at) });
}

function think(e, now) {
  const S = B(e);
  const t = e.typeId, dim = e.dimension;
  if (now >= S.idle) {
    S.idle = now + randInt(160, 320);
    const id = { [SLAG]: "slag_idle", [SKINK]: "skink_idle", [MOTH]: "moth_idle", [SHADE]: "shade_idle" }[t];
    sound(dim, `vorthanax.${id}`, e.location, 0.9, rand(0.9, 1.1));
  }
  if (t === SHADE) {
    if (Math.random() < 0.6) particle(dim, FX("shade_wisp"), chest(e));
    if (!storm.on) { crumble(e); return; }
  }
  if (t === MOTH && Math.random() < 0.4) particle(dim, FX("heat"), chest(e));
  if (t === SLAG && Math.random() < 0.2) particle(dim, FX("embers"), add(e.location, V(0, 1.6, 0)));
  if (now < S.cd) return;
  if (t === SLAG) {
    const p = preyOf(e, 4.2);
    if (p) { slam(e); S.cd = now + randInt(120, 160); }
  } else if (t === SKINK) {
    const p = preyOf(e, 13, true);
    const L = p ? len(sub(p.location, e.location)) : 0;
    if (p && L > 4) { spit(e, p); S.cd = now + randInt(60, 90); }
  } else if (t === MOTH) {
    const p = preyOf(e, 12);
    if (p && hdist(p.location, e.location) < 9 && e.location.y > p.location.y + 1.5) { dustBomb(e, p); S.cd = now + randInt(100, 140); }
  }
}
function crumble(e) {
  const dim = e.dimension, at = e.location;
  particle(dim, FX("ash_cloud"), at);
  particle(dim, FX("shade_wisp"), add(at, V(0, 1, 0)));
  particle(dim, FX("abyss_pixels"), add(at, V(0, 1, 0)));
  sound(dim, "vorthanax.shade_idle", at, 0.8, 0.6);
  brain.delete(e.id);
  safe(() => e.remove());
}

// ---------------------------------------------------------------- hurt / death / melee
const ours = (t) => ABYSS_MOBS.includes(t);
world.afterEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity, src = ev.damageSource?.damagingEntity;
  if (src && valid(src) && ours(src.typeId) && ev.damageSource.cause === "entityAttack") {
    act(src, 1, 10);
    if (src.typeId === SHADE && e?.typeId === "minecraft:player") {
      addHeat(e, 20);
      particle(e.dimension, FX("heat"), add(e.location, V(0, 1, 0)));
    }
  }
  if (!valid(e) || !ours(e.typeId)) return;
  const id = e.typeId === SLAG ? "slag_hurt" : e.typeId === SKINK ? "skink_idle" : e.typeId === MOTH ? "moth_idle" : "shade_idle";
  sound(e.dimension, `vorthanax.${id}`, e.location, 1, e.typeId === SLAG ? rand(0.9, 1.1) : 1.5);
  particle(e.dimension, FX("abyss_sparks"), chest(e));
});
world.afterEvents.entityDie.subscribe((ev) => {
  const e = ev.deadEntity;
  const t = safe(() => e.typeId);
  if (!ours(t)) return;
  brain.delete(e.id);
  const dim = safe(() => e.dimension), loc = safe(() => e.location);
  if (!dim || !loc) return;
  const c = add(loc, V(0, 0.9, 0));
  particle(dim, FX("abyss_flash"), c);
  particle(dim, FX("abyss_pixels"), c);
  particle(dim, FX("abyss_ring_air"), c);
  particle(dim, FX(t === SHADE ? "ash_cloud" : "smoke"), loc);
  sound(dim, "vorthanax.abyss_mob_death", loc, 1, rand(0.9, 1.1));
}, { entityTypes: ABYSS_MOBS });

// ---------------------------------------------------------------- geysers and catapults
const AR = SITE3.abyss_arrival ?? {}, KR = SITE3.kilnreach ?? {};
const PADS = [
  { id: "arr_kiln", at: AR.catapults?.kilnreach, to: "kiln_home", site: "kilnreach" },
  { id: "kiln_home", at: KR.catapults?.home, to: "arr_kiln", site: "abyss_arrival" },
  { id: "arr_drav", at: AR.catapults?.dravkhar, to: "drav", site: "dravkhar" },
  { id: "drav", at: SITE3.dravkhar?.catapult, to: "arr_drav", site: "abyss_arrival" },
  { id: "kiln_sea", at: KR.catapults?.sea, to: "sea", site: "molten_sea" },
  { id: "sea", at: SITE3.molten_sea?.catapult, to: "kiln_sea", site: "kilnreach" },
  { id: "ashlift", at: AR.lift, to: "ashcrown", site: "abyss_arrival" },
  { id: "ashcrown", at: AR.ashcrown, to: null },
].filter((g) => g.at).map((g) => ({ ...g, at: P3(g.at) }));
export function catapults() { return PADS.slice(); }
const vents = new Map();      // player id -> { pad, t0, vent }
const columns = new Map();    // player id -> { t, vent } (a straight-up eruption)
const ventCool = new Map();   // player id -> tick a vent may take them again
function ventUnder(p) {
  const l = p.location;
  const b = safe(() => p.dimension.getBlock(V(l.x, l.y - 0.3, l.z)));
  return b?.typeId === GEYSER ? b.location : undefined;
}
function erupt(dim, at, big = true) {
  const c = V(at.x + 0.5, at.y + 1.05, at.z + 0.5);
  particle(dim, FX("geyser_jet"), c);
  particle(dim, FX("geyser_fire"), c);
  particle(dim, FX(big ? "abyss_ring_big" : "abyss_ring"), c);
  particle(dim, FX("abyss_flash"), add(c, V(0, 1, 0)));
  particle(dim, FX("embers"), c);
  sound(dim, "vorthanax.geyser_blast", c, 1, rand(0.9, 1.1));
}
function geysers(p, now) {
  if (riding(p) || columns.has(p.id) || (ventCool.get(p.id) ?? 0) > now) return;
  const vent = ventUnder(p);
  const V0 = vents.get(p.id);
  if (!vent || p.isSneaking) { if (V0) vents.delete(p.id); return; }
  const dim = p.dimension;
  if (!V0 || V0.vent.x !== vent.x || V0.vent.z !== vent.z) {
    const pad = PADS.find((q) => q.to && hdist(q.at, V(vent.x + 0.5, 0, vent.z + 0.5)) < 2.4 && Math.abs(q.at.y - vent.y - 1) < 2);
    vents.set(p.id, { pad, t0: now, vent });
    sound(dim, "vorthanax.geyser_rumble", vent, 1, 1);
    safe(() => p.onScreenDisplay.setActionBar(pad ? "§6The catapult rumbles... §7(sneak to stay)" : "§6The geyser rumbles... §7(sneak to stay)"));
    return;
  }
  const k = now - V0.t0;
  if (k % 4 === 0) particle(dim, FX("geyser_warn"), V(vent.x + 0.5, vent.y + 1, vent.z + 0.5));
  if (k < 24) return;
  vents.delete(p.id);
  ventCool.set(p.id, now + 40);
  erupt(dim, vent, !!V0.pad);
  safe(() => p.addEffect("fire_resistance", 160, { amplifier: 0, showParticles: false }));
  const dest = V0.pad && PADS.find((q) => q.id === V0.pad.to);
  if (dest) {
    const D = len(sub(dest.at, V0.pad.at));
    startRide(p, { a: add(V0.pad.at, V(0, 0.3, 0)), b: add(dest.at, V(0, 0.4, 0)), lift: 18 + D * 0.16, speed: 1.3, kind: "geyser",
      site: dest.site,
      fx: (q, pos, u, R) => {
        if (R.t % 2 === 0) particle(q.dimension, FX("embers"), pos);
        if (R.t % 3 === 0) particle(q.dimension, FX("abyss_trail"), add(pos, V(0, 0.8, 0)));
        if (R.t % 12 === 0) particle(q.dimension, FX("smoke"), pos);
      },
      land: (q) => {
        particle(q.dimension, FX("abyss_ring_big"), add(dest.at, V(0, -0.9, 0)));
        particle(q.dimension, FX("smoke"), dest.at);
        sound(q.dimension, "vorthanax.geyser_rumble", dest.at, 0.8, 1.4);
        ventCool.set(q.id, system.currentTick + 60);    // step off before it takes you back
      } });
  } else {
    columns.set(p.id, { t: 0, vent, top: ventInfo(dim.id, vent.x, vent.z)?.top ?? vent.y + 17 });
    protectFall(p, 400);
  }
}
export function erupting(p) { return columns.has(p.id); }
/** a straight-up eruption: push upward while the vent is still under you, up to the pad's top (the shaft's last
 *  landing), then drift down slowly */
function columnTick(p, C) {
  C.t++;
  const l = p.location;
  const hit = safe(() => p.dimension.getBlockFromRay(V(l.x, l.y + 0.05, l.z), V(0, -1, 0), { maxDistance: 48, includeLiquidBlocks: false, includePassableBlocks: false }));
  const roof = safe(() => p.dimension.getBlockFromRay(V(l.x, l.y + 1.9, l.z), V(0, 1, 0), { maxDistance: 1.5, includeLiquidBlocks: false, includePassableBlocks: false }));
  if (C.t > 60 || roof || l.y >= C.top || (C.t > 4 && hit?.block?.typeId !== GEYSER)) {
    columns.delete(p.id);
    safe(() => p.addEffect("slow_falling", 80, { amplifier: 0, showParticles: false }));
    return;
  }
  const v = safe(() => p.getVelocity()) ?? V(0, 0, 0);
  safe(() => p.applyKnockback({ x: v.x * 0.9, z: v.z * 0.9 }, 1.0));
  if (C.t % 3 === 0) particle(p.dimension, FX("geyser_fire"), V(l.x, l.y - 1, l.z));
  if (C.t % 2 === 0) particle(p.dimension, FX("embers"), l);
}

// ---------------------------------------------------------------- obsidian bridges (the Molten Sea)
const SEA = SITE3.molten_sea;
const BRIDGES = (SEA?.bridges ?? []).map(({ a, b }, i) => ({ i, a: P3(a), b: P3(b), state: "idle", cells: [], k: 0, until: 0 }));
export function bridges() { return BRIDGES; }
function corridor(Bd, from) {
  const a = from === "a" ? Bd.a : Bd.b, b = from === "a" ? Bd.b : Bd.a;
  const d = sub(b, a), L = Math.hypot(d.x, d.z) || 1;
  const ux = d.x / L, uz = d.z / L, px = -uz, pz = ux;
  const seen = new Set(), out = [];
  for (let s = 0; s <= L; s += 0.5) {
    for (const w of [-1, 0, 1]) {
      const x = Math.floor(a.x + 0.5 + ux * s + px * w), z = Math.floor(a.z + 0.5 + uz * s + pz * w);
      const key = `${x},${z}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(V(x, a.y, z));
    }
  }
  return out;
}
function onBridge(Bd, players) {
  return players.some((p) => {
    const l = p.location, d = sub(Bd.b, Bd.a), L2 = d.x * d.x + d.z * d.z || 1;
    const u = Math.max(0, Math.min(1, ((l.x - Bd.a.x) * d.x + (l.z - Bd.a.z) * d.z) / L2));
    return Math.hypot(l.x - (Bd.a.x + d.x * u + 0.5), l.z - (Bd.a.z + d.z * u + 0.5)) < 3 && l.y > Bd.a.y - 3 && l.y < Bd.a.y + 5;
  });
}
const setB = (dim, c, type) => safe(() => { const b = dim.getBlock(c); if (b) b.setType(type); return true; });
const typeAt = (dim, c) => safe(() => dim.getBlock(c)?.typeId);
let bridgesChecked = false;
function bridgeTick(dim, players, now) {
  if (!SEA || !players.some((p) => hdist(p.location, P3(SEA.centre)) < 150)) return;
  if (!bridgesChecked) {          // a bridge left standing by a reload melts on the usual timer
    bridgesChecked = true;
    for (const Bd of BRIDGES) {
      const cells = corridor(Bd, "a").filter((c) => typeAt(dim, c) === "minecraft:obsidian");
      if (cells.length) { Bd.state = "up"; Bd.cells = cells; Bd.until = now + 600; }
    }
  }
  for (const Bd of BRIDGES) {
    const on = onBridge(Bd, players);
    // stepping on a rune grows the bridge
    for (const end of ["a", "b"]) {
      const r = Bd[end];
      if (!players.some((p) => hdist(p.location, V(r.x + 0.5, 0, r.z + 0.5)) < 1.6 && Math.abs(p.location.y - r.y - 1) < 1.5)) continue;
      if (Bd.state === "idle") {
        Bd.state = "forming"; Bd.todo = corridor(Bd, end).filter((c) => typeAt(dim, c) === "minecraft:air"); Bd.cells = []; Bd.k = 0;
        sound(dim, "vorthanax.bridge_form", r, 1, 1);
        particle(dim, FX("abyss_ring_big"), V(r.x + 0.5, r.y + 1.1, r.z + 0.5));
        particle(dim, FX("abyss_flash"), V(r.x + 0.5, r.y + 1.5, r.z + 0.5));
      } else if (Bd.state === "cooling") {
        for (const c of Bd.cells) setB(dim, c, "minecraft:obsidian");
        Bd.state = "up";
      }
      Bd.until = now + 1200;
    }
    if (Bd.state === "forming") {
      for (let n = 0; n < 6 && Bd.todo.length; n++) {
        const c = Bd.todo.shift();
        if (typeAt(dim, c) !== "minecraft:air") continue;
        if (setB(dim, c, "minecraft:obsidian")) Bd.cells.push(c);
        if (n % 2 === 0) particle(dim, FX("bridge"), V(c.x + 0.5, c.y + 1, c.z + 0.5));
      }
      if (Bd.k++ % 6 === 0) sound(dim, "random.fizz", Bd.cells[Bd.cells.length - 1] ?? Bd.a, 0.5, 0.8);
      if (!Bd.todo.length) { Bd.state = "up"; Bd.until = Math.max(Bd.until, now + 1200); }
    } else if (Bd.state === "up") {
      if (on) Bd.until = Math.max(Bd.until, now + 100);
      if (now >= Bd.until) {
        Bd.state = "cooling"; Bd.k = 0;
        for (const c of Bd.cells) setB(dim, c, "minecraft:crying_obsidian");
        sound(dim, "random.fizz", Bd.a, 1, 0.6);
      }
    } else if (Bd.state === "cooling") {
      if (on) { for (const c of Bd.cells) setB(dim, c, "minecraft:obsidian"); Bd.state = "up"; Bd.until = now + 400; continue; }
      if (Bd.k++ < 15) continue;                     // 3 s of warning glow
      for (let n = 0; n < 8 && Bd.cells.length; n++) {
        const c = n % 2 ? Bd.cells.pop() : Bd.cells.shift();
        const t = typeAt(dim, c);
        if (t === "minecraft:crying_obsidian" || t === "minecraft:obsidian") setB(dim, c, "minecraft:air");
        if (n === 0) particle(dim, FX("smoke"), V(c.x + 0.5, c.y + 1, c.z + 0.5));
      }
      if (!Bd.cells.length) Bd.state = "idle";
    }
  }
}

// ---------------------------------------------------------------- the ash storm and heat
const fogged = new Set();
function fog(p, on) {
  if (on && !fogged.has(p.id)) { fogged.add(p.id); safe(() => p.runCommand("fog @s push vorthanax:ash_storm vtx_ash")); }
  if (!on && fogged.has(p.id)) { fogged.delete(p.id); safe(() => p.runCommand("fog @s remove vtx_ash")); }
}
export function startStorm(now = storm.clock) {
  storm.on = true;
  storm.end = now + randInt(STORM.lenMin, STORM.lenMax);
  const dim = safe(() => world.getDimension(ABYSS));
  for (const p of (dim && safe(() => dim.getPlayers())) ?? []) {
    safe(() => p.onScreenDisplay.setTitle("§8§lASH STORM", { subtitle: "§7Find a roof, water, or a Quench Tonic", fadeInDuration: 10, stayDuration: 50, fadeOutDuration: 20 }));
    sound(dim, "vorthanax.ash_storm", p.location, 1, 0.9);
    fog(p, true);
  }
}
export function endStorm(now = storm.clock) {
  storm.on = false;
  storm.next = now + randInt(STORM.gapMin, STORM.gapMax);
  const dim = safe(() => world.getDimension(ABYSS));
  for (const p of (dim && safe(() => dim.getPlayers())) ?? []) {
    fog(p, false);
    safe(() => p.onScreenDisplay.setActionBar("§7The ash settles."));
  }
}
const UP = V(0, 1, 0);
function heatTick(p, now) {
  const dim = p.dimension, l = p.location;
  const well = KR.well && hdist(l, P3(KR.well)) < 4 && Math.abs(l.y - KR.well[1]) < 4;
  if (well && heatOf(p) > 0) { heat.set(p.id, 0); particle(dim, FX("quench"), add(l, V(0, 1, 0))); }
  const cool = (quenched.get(p.id) ?? 0) >= now;
  const roof = safe(() => dim.getBlockFromRay(V(l.x, l.y + 1.8, l.z), UP, { maxDistance: 32, includeLiquidBlocks: false, includePassableBlocks: false }));
  const exposed = storm.on && !roof && !p.isInWater && !cool && !well && !inArena(dim.id, l);   // arenas: the kaiju's own weather
  const fireRes = !!safe(() => p.getEffect("fire_resistance"));
  let h = heatOf(p);
  if (exposed) h += fireRes ? 1.5 : 3;
  else h -= p.isInWater ? 25 : 6;
  h = Math.max(0, Math.min(100, h));
  heat.set(p.id, h);
  if (h >= 60) safe(() => p.addEffect("slowness", 40, { amplifier: h >= 85 ? 1 : 0, showParticles: false }));
  if (h >= 85) safe(() => p.addEffect("weakness", 40, { amplifier: 0, showParticles: false }));
  if (h >= 100 && now % 40 < 20) {
    const hp = safe(() => p.getComponent("minecraft:health")?.currentValue) ?? 20;
    if (hp > 6) safe(() => p.applyDamage(1, { cause: EntityDamageCause.fireTick }));   // it stings, it never kills
  }
  if (h >= 50) particle(dim, FX("heat"), add(l, V(0, 1, 0)));
  if (storm.on || h > 0) {
    const n = Math.round(h / 5);
    const col = h >= 85 ? "§c" : h >= 60 ? "§6" : "§e";
    const hint = cool ? "§b cool" : exposed ? "§7 - find cover" : storm.on ? "§7 - sheltered" : "";
    safe(() => p.onScreenDisplay.setActionBar(`§6Heat ${col}${"|".repeat(n)}§8${"|".repeat(20 - n)}${hint}`));
  }
}
world.afterEvents.itemCompleteUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== TONIC) return;
  const p = ev.source;
  if (!valid(p)) return;
  quench(p);
  safe(() => p.addEffect("fire_resistance", 400, { amplifier: 0 }));
  safe(() => p.sendMessage("§bYou feel the cold go all the way down. §7(no heat for 3 minutes)"));
});
world.afterEvents.playerDimensionChange.subscribe((ev) => {
  const p = ev.player;
  if (ev.toDimension.id === ABYSS && storm.on) system.runTimeout(() => { if (valid(p)) fog(p, true); }, 20);
  if (ev.fromDimension.id === ABYSS) { fog(p, false); heat.delete(p.id); }
});

// ---------------------------------------------------------------- lava's one mercy
const lastSafe = new Map(), graceAt = new Map();
function lavaTick(p, now) {
  if (riding(p)) return;
  const dim = p.dimension, l = p.location;
  const here = safe(() => dim.getBlock(l)?.typeId) ?? "";
  const under = safe(() => dim.getBlock(V(l.x, l.y - 0.6, l.z))?.typeId) ?? "";
  const inLava = here.includes("lava") || under.includes("lava");
  if (!inLava) {
    if (p.isOnGround && under && !under.includes("lava") && under !== "minecraft:air" && under !== "minecraft:magma") lastSafe.set(p.id, V(l.x, l.y, l.z));
    return;
  }
  const back = lastSafe.get(p.id);
  if (!back || (graceAt.get(p.id) ?? 0) > now || inArena(dim.id, l) || len(sub(back, l)) > 64) return;
  const gm = safe(() => p.getGameMode());
  if (gm === GameMode.Creative || gm === GameMode.Spectator) return;
  graceAt.set(p.id, now + 1800);
  safe(() => p.extinguishFire());
  safe(() => p.addEffect("fire_resistance", 200, { amplifier: 0 }));
  erupt(dim, V(Math.floor(l.x), Math.floor(l.y) - 1, Math.floor(l.z)), false);
  safe(() => p.onScreenDisplay.setActionBar("§6The magma heaves you out! §7(the Abyss forgives once every 90 s)"));
  startRide(p, { a: add(l, V(0, 0.5, 0)), b: add(back, V(0, 0.3, 0)), lift: 8, speed: 0.9, kind: "grace",
    fx: (q, pos, u, R) => { if (R.t % 2 === 0) particle(q.dimension, FX("embers"), pos); } });
}

// ---------------------------------------------------------------- the Abyss sky: sky-embers and heat flashes
function sky(p) {
  const l = p.location, dim = p.dimension;
  if (Math.random() < 0.5) {
    const a = rand(0, Math.PI * 2), r = rand(40, 80);
    particle(dim, FX("abyss_skyember"), V(l.x + Math.cos(a) * r, l.y + rand(-10, 30), l.z + Math.sin(a) * r));
  }
  if (storm.on ? Math.random() < 0.45 : Math.random() < 0.08) {
    const a = rand(0, Math.PI * 2), r = rand(60, 100);
    particle(dim, FX("abyss_heatflash"), V(l.x + Math.cos(a) * r, l.y + rand(30, 60), l.z + Math.sin(a) * r));
  }
}

// ---------------------------------------------------------------- the loops
let beat = 0;                // counts in steps of 2 (the loop runs every other tick)
system.runInterval(() => {
  beat += 2;
  const now = system.currentTick;
  try {
    const dim = safe(() => world.getDimension(ABYSS));
    const players = ((dim && safe(() => dim.getPlayers())) ?? []).filter((p) => valid(p));
    for (const [id, C] of [...columns]) {
      const p = safe(() => world.getEntity(id));
      if (!valid(p)) columns.delete(id); else columnTick(p, C);
    }
    if (!players.length) return;
    if (beat % 4 === 0) {
      for (const p of players) { geysers(p, now); lavaTick(p, now); }
      bridgeTick(dim, players, now);
    }
    if (beat % 4 === 2) {
      const seen = new Set();
      for (const p of players) {
        for (const e of safe(() => dim.getEntities({ families: ["vtx_realm_hostile"], location: p.location, maxDistance: 56 })) ?? []) {
          if (!valid(e) || seen.has(e.id) || !ABYSS_MOBS.includes(e.typeId)) continue;
          seen.add(e.id);
          think(e, now);
        }
      }
    }
    if (beat % 20 === 0) {
      storm.clock += 20;
      if (!storm.on && storm.clock >= storm.next) startStorm();
      else if (storm.on && storm.clock >= storm.end) endStorm();
      for (const p of players) {
        heatTick(p, now);
        if (storm.on) {
          fog(p, true);
          particle(dim, FX("ash_fall"), p.location);
          if (beat % 40 === 0) particle(dim, FX("ash_cloud"), p.location);
          if (beat % 120 === 0) sound(dim, "vorthanax.ash_storm", p.location, 0.7, rand(0.9, 1.1));
        }
      }
    }
    if (beat % 40 === 0) for (const p of players) sky(p);
    if (beat % 600 === 0) for (const id of [...brain.keys()]) if (!valid(safe(() => world.getEntity(id)))) brain.delete(id);
  } catch (_) { }
}, 2);
world.afterEvents.playerLeave.subscribe((ev) => {
  for (const M of [vents, columns, ventCool, heat, quenched, lastSafe, graceAt]) M.delete(ev.playerId);
  fogged.delete(ev.playerId);
});
