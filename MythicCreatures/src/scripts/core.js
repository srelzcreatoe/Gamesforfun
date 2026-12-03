// Mythic Creatures - shared AI runtime (stable @minecraft/server 2.0.0, no experiments).
import { world, system, GameMode, EntityDamageCause } from '@minecraft/server';

export const DIMENSIONS = ['overworld', 'nether', 'the_end'];
export const T = { now: 0 };

/** @type {Map<string, Brain>} */
const brains = new Map();
/** @type {Map<string, any>} */
const states = new Map();

/**
 * @typedef {object} Brain
 * @property {number} [every]           ticks between thinks (even number)
 * @property {(e: import('@minecraft/server').Entity, st: any) => void} [think]
 * @property {(e: import('@minecraft/server').Entity, st: any) => void} [init]
 * @property {(e: import('@minecraft/server').Entity, st: any, ev: import('@minecraft/server').EntityHurtAfterEvent) => void} [onHurt]
 * @property {(e: import('@minecraft/server').Entity, st: any, target: import('@minecraft/server').Entity) => void} [onHit]
 * @property {(e: import('@minecraft/server').Entity, st: any, ev: import('@minecraft/server').EntityDieAfterEvent) => void} [onDie]
 * @property {(e: import('@minecraft/server').Entity, st: any) => void} [onSpawn]
 * @property {number} [regen]           HP healed every 2s while out of combat
 */

/** @param {string} typeId @param {Brain} brain */
export function register(typeId, brain) {
  brains.set(typeId, brain);
}

// ------------------------------------------------------------------ math ---
export const v = {
  add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
  sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
  mul: (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s }),
  len: (a) => Math.hypot(a.x, a.y, a.z),
  flat: (a) => ({ x: a.x, y: 0, z: a.z }),
  norm(a) {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  },
  dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
  hdist: (a, b) => Math.hypot(a.x - b.x, a.z - b.z),
  dot: (a, b) => a.x * b.x + a.y * b.y + a.z * b.z,
  up: (a, dy) => ({ x: a.x, y: a.y + dy, z: a.z }),
};

/** Horizontal unit vector the entity faces. */
export function forward(e) {
  const yaw = (e.getRotation().y * Math.PI) / 180;
  return { x: -Math.sin(yaw), y: 0, z: Math.cos(yaw) };
}

/** Horizontal unit vector from a to b. */
export function dirTo(a, b) {
  return v.norm(v.flat(v.sub(b, a)));
}

export function face(e, loc) {
  const d = v.sub(loc, e.location);
  try {
    e.setRotation({ x: 0, y: (-Math.atan2(d.x, d.z) * 180) / Math.PI });
  } catch { /* rotation locked while ridden */ }
}

export const rand = (a, b) => a + Math.random() * (b - a);
export const chance = (p) => Math.random() < p;

// ----------------------------------------------------------------- state ---
export function stateOf(e) {
  let st = states.get(e.id);
  if (!st) {
    st = {
      id: e.id, born: T.now, next: T.now + Math.floor(Math.random() * 6), cd: {}, busyUntil: 0,
      attacker: undefined, attackerTick: -1e9, hurtTick: -1e9, frozenUntil: 0, speedMul: 1,
      lastPos: e.location, stuck: 0, flags: {}, loc: e.location, dim: e.dimension.id, target: undefined,
    };
    states.set(e.id, st);
    // a reload may have left the movement attribute frozen; restore it
    try { e.getComponent('minecraft:movement')?.resetToDefaultValue(); } catch { /* ignore */ }
    const brain = brains.get(e.typeId);
    try { brain?.init?.(e, st); } catch (err) { report(err); }
  }
  return st;
}

export const ready = (st, key) => (st.cd[key] ?? 0) <= T.now;
export const cool = (st, key, ticks) => { st.cd[key] = T.now + ticks; };
export const busy = (st) => st.busyUntil > T.now;
export const lock = (st, ticks) => { st.busyUntil = Math.max(st.busyUntil, T.now + ticks); };

// ------------------------------------------------------------- movement ---
export function setSpeed(e, st, mul) {
  st.speedMul = mul;
  if (st.frozenUntil > T.now) return;
  const m = e.getComponent('minecraft:movement');
  if (m) m.setCurrentValue(m.defaultValue * mul);
}

export function freeze(e, st, ticks) {
  st.frozenUntil = Math.max(st.frozenUntil, T.now + ticks);
  e.getComponent('minecraft:movement')?.setCurrentValue(0);
}

function unfreeze(e, st) {
  st.frozenUntil = 0;
  const m = e.getComponent('minecraft:movement');
  if (m) m.setCurrentValue(m.defaultValue * st.speedMul);
}

// ------------------------------------------------------------- feedback ---
export function anim(e, name, blendOut = 0.2) {
  const id = name.startsWith('animation.') ? name : `animation.mythic.${e.typeId.split(':')[1]}.${name}`;
  try { e.playAnimation(id, { blendOutTime: blendOut }); } catch (err) { report(err); }
}

export function particle(dim, id, loc) {
  try { dim.spawnParticle(id, loc); } catch { /* unloaded chunk */ }
}

export function ring(dim, id, center, radius, count = 16, dy = 0.2) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    particle(dim, id, { x: center.x + Math.cos(a) * radius, y: center.y + dy, z: center.z + Math.sin(a) * radius });
  }
}

export function sound(dim, id, loc, volume = 1, pitch = 1) {
  try { dim.playSound(id, loc, { volume, pitch }); } catch { /* ignore */ }
}

export function nearbyPlayers(dim, loc, radius) {
  try { return dim.getPlayers({ location: loc, maxDistance: radius }); } catch { return []; }
}

export function shake(dim, loc, radius, intensity = 0.4, seconds = 0.6) {
  for (const p of nearbyPlayers(dim, loc, radius)) {
    try { p.runCommand(`camerashake add @s ${intensity.toFixed(2)} ${seconds.toFixed(2)} positional`); } catch { /* */ }
  }
}

export function actionbar(dim, loc, radius, text) {
  for (const p of nearbyPlayers(dim, loc, radius)) {
    try { p.onScreenDisplay.setActionBar(text); } catch { /* */ }
  }
}

export function say(dim, loc, radius, text) {
  for (const p of nearbyPlayers(dim, loc, radius)) {
    try { p.sendMessage(text); } catch { /* */ }
  }
}

/** Run fn after `ticks` if the entity still exists. */
export function after(e, ticks, fn) {
  system.runTimeout(() => {
    if (!e.isValid) return;
    try { fn(); } catch (err) { report(err); }
  }, Math.max(1, Math.round(ticks)));
}

/** Run fn every tick for `ticks` ticks (fn returns false to stop early). */
export function repeat(e, ticks, fn, done) {
  let n = 0;
  const h = system.runInterval(() => {
    let stop = !e.isValid || n++ >= ticks;
    if (!stop) {
      try { stop = fn(n) === false; } catch (err) { report(err); stop = true; }
    }
    if (stop) {
      system.clearRun(h);
      if (e.isValid && done) { try { done(); } catch (err) { report(err); } }
    }
  }, 1);
}

// -------------------------------------------------------------- targets ---
/**
 * @param {import('@minecraft/server').Entity} e
 * @returns {e is import('@minecraft/server').Player}
 */
export const isPlayer = (e) => e.typeId === 'minecraft:player';

export function isProtected(p) {
  if (!isPlayer(p)) return false;
  try {
    const gm = /** @type {import('@minecraft/server').Player} */ (p).getGameMode();
    return gm === GameMode.Creative || gm === GameMode.Spectator;
  } catch { return false; }
}

export function alive(e) {
  if (!e || !e.isValid) return false;
  const h = e.getComponent('minecraft:health');
  return !h || h.currentValue > 0;
}

/**
 * Current combat target: whoever hurt us recently, otherwise (for hostile mobs) the closest
 * survival/adventure player in range.
 */
export function target(e, st, range, hostile = true) {
  const a = st.attacker;
  if (a && alive(a) && a.dimension.id === e.dimension.id && T.now - st.attackerTick < 600 &&
      v.dist(a.location, e.location) < range * 1.6 && !isProtected(a)) {
    st.target = a;
    return a;
  }
  st.attacker = undefined;
  if (!hostile) { st.target = undefined; return undefined; }
  try {
    const [p] = e.dimension.getPlayers({
      location: e.location, maxDistance: range, closest: 1,
      excludeGameModes: [GameMode.Creative, GameMode.Spectator],
    });
    st.target = p;
    return p;
  } catch { return undefined; }
}

const NEVER_HIT = ['minecraft:item', 'minecraft:xp_orb', 'minecraft:arrow', 'minecraft:armor_stand',
  'minecraft:painting', 'minecraft:leash_knot', 'minecraft:fishing_hook', 'minecraft:lightning_bolt'];

/** Entities that an attack centred on `center` can hit (excludes the attacker and its allies). */
export function victims(e, center, radius, allies = []) {
  let list = [];
  try {
    list = e.dimension.getEntities({
      location: center, maxDistance: radius, excludeTypes: NEVER_HIT,
      excludeFamilies: ['inanimate', 'mythic_projectile', ...allies],
    });
  } catch { return []; }
  return list.filter((o) => o.id !== e.id && o.typeId !== e.typeId && !isProtected(o) && alive(o));
}

export function hurt(e, o, amount, cause = EntityDamageCause.entityAttack) {
  try { return o.applyDamage(amount, { cause, damagingEntity: e }); } catch { return false; }
}

export function knock(o, fromLoc, strength, up) {
  const d = dirTo(fromLoc, o.location);
  try { o.applyKnockback({ x: d.x * strength, z: d.z * strength }, up); } catch { /* */ }
}

export function pull(o, toLoc, strength, up = 0.15) {
  const d = dirTo(o.location, toLoc);
  try { o.applyKnockback({ x: d.x * strength, z: d.z * strength }, up); } catch { /* */ }
}

/** Damage + knockback everything in a sphere (optionally a cone in front). Returns hit list. */
export function blast(e, center, radius, dmg, opt = {}) {
  const hits = [];
  const fwd = opt.cone ? forward(e) : undefined;
  for (const o of victims(e, center, radius, opt.allies)) {
    if (fwd) {
      const d = dirTo(e.location, o.location);
      if (v.dot(d, fwd) < opt.cone && v.hdist(o.location, e.location) > 1.2) continue;
    }
    const dist = v.dist(o.location, center);
    const f = opt.falloff ? Math.max(0.35, 1 - dist / radius) : 1;
    hurt(e, o, Math.round(dmg * f), opt.cause);
    if (opt.knock) knock(o, opt.from ?? center, opt.knock * f, opt.up ?? 0.3);
    if (opt.effects) for (const [id, dur, amp] of opt.effects) addEffect(o, id, dur, amp);
    if (opt.fire) { try { o.setOnFire(opt.fire, true); } catch { /* */ } }
    hits.push(o);
  }
  return hits;
}

export function addEffect(o, id, ticks, amp = 0, particles = true) {
  try { o.addEffect(id, ticks, { amplifier: amp, showParticles: particles }); } catch { /* */ }
}

export function hp(e) {
  const h = e.getComponent('minecraft:health');
  return h ? h.currentValue / h.effectiveMax : 1;
}

export function heal(e, amount) {
  const h = e.getComponent('minecraft:health');
  if (h && h.currentValue > 0) h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + amount));
}

export function isLookingAt(p, loc, cos = 0.85) {
  try {
    const d = v.norm(v.sub(loc, p.getHeadLocation()));
    return v.dot(p.getViewDirection(), d) > cos;
  } catch { return false; }
}

/** Find a standable spot near (x, z), scanning around height y. */
export function groundNear(dim, x, y, z, span = 6) {
  for (let dy = span; dy >= -span; dy--) {
    try {
      const b = dim.getBlock({ x, y: y + dy, z });
      const a1 = dim.getBlock({ x, y: y + dy + 1, z });
      const a2 = dim.getBlock({ x, y: y + dy + 2, z });
      if (b && a1 && a2 && !b.isAir && !b.isLiquid && a1.isAir && a2.isAir) {
        return { x: Math.floor(x) + 0.5, y: y + dy + 1, z: Math.floor(z) + 0.5 };
      }
    } catch { /* unloaded */ }
  }
  return undefined;
}

/** Make the entity leap toward a location (non-player entities only). */
export function leapTo(e, loc, height = 0.7, speed = 1) {
  const d = v.sub(loc, e.location);
  const h = Math.hypot(d.x, d.z);
  const s = Math.min(1.6, (h / 9) * speed + 0.35);
  try {
    e.clearVelocity();
    e.applyImpulse({ x: (d.x / (h || 1)) * s, y: height + Math.max(0, d.y) * 0.12, z: (d.z / (h || 1)) * s });
  } catch { /* */ }
}

export function tagged(e, tag) {
  try { return e.hasTag(tag); } catch { return false; }
}

// ---------------------------------------------------------------- errors ---
const seen = new Set();
export function report(err) {
  const msg = String(err && err.stack ? err.stack : err);
  if (seen.has(msg) || seen.size > 50) return;
  seen.add(msg);
  console.warn(`[Mythic Creatures] ${msg}`);
}

// ------------------------------------------------------------ main loop ---
let sweep = 0;
system.runInterval(() => {
  T.now = system.currentTick;
  for (const dimId of DIMENSIONS) {
    let list;
    try { list = world.getDimension(dimId).getEntities({ families: ['mythic'] }); } catch { continue; }
    for (const e of list) {
      const brain = brains.get(e.typeId);
      if (!brain) continue;
      try {
        const st = stateOf(e);
        st.loc = e.location;
        st.dim = dimId;
        st.seen = T.now;
        if (st.frozenUntil && st.frozenUntil <= T.now) unfreeze(e, st);
        if (T.now < st.next) continue;
        st.next = T.now + (brain.every ?? 4);
        housekeeping(e, st, brain);
        brain.think?.(e, st);
      } catch (err) { report(err); }
    }
  }
  if (++sweep % 100 === 0) {
    for (const [id, st] of states) if (T.now - (st.seen ?? 0) > 1200) states.delete(id);
  }
}, 2);

function housekeeping(e, st, brain) {
  // stuck detection: progress toward the target over ~2 seconds
  if (T.now - (st.stuckCheck ?? 0) >= 40) {
    const moved = v.dist(st.lastPos, e.location);
    const far = st.target && st.target.isValid ? v.dist(st.target.location, e.location) > 3.5 : false;
    st.stuck = far && moved < 1.0 && !busy(st) && st.frozenUntil <= T.now ? st.stuck + 1 : 0;
    st.lastPos = e.location;
    st.stuckCheck = T.now;
  }
  // regenerate slowly while out of combat
  if (brain.regen && T.now - st.hurtTick > 300 && !st.target && ready(st, 'regen')) {
    cool(st, 'regen', 40);
    heal(e, brain.regen);
  }
}

world.afterEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  const brain = brains.get(e.typeId);
  if (!brain) return;
  const st = stateOf(e);
  st.hurtTick = T.now;
  const src = ev.damageSource.damagingEntity;
  if (src && src.id !== e.id && src.typeId !== e.typeId) {
    st.attacker = src;
    st.attackerTick = T.now;
  }
  try { brain.onHurt?.(e, st, ev); } catch (err) { report(err); }
});

world.afterEvents.entityHitEntity.subscribe((ev) => {
  const e = ev.damagingEntity;
  const brain = brains.get(e.typeId);
  if (!brain?.onHit) return;
  try { brain.onHit(e, stateOf(e), ev.hitEntity); } catch (err) { report(err); }
});

world.afterEvents.entityDie.subscribe((ev) => {
  const e = ev.deadEntity;
  const brain = brains.get(e.typeId);
  if (!brain) return;
  const st = states.get(e.id) ?? { loc: e.location, dim: e.dimension.id, flags: {}, cd: {} };
  try { brain.onDie?.(e, st, ev); } catch (err) { report(err); }
  states.delete(e.id);
});

world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  const brain = brains.get(e.typeId);
  if (!brain?.onSpawn) return;
  system.runTimeout(() => {
    if (!e.isValid) return;
    try { brain.onSpawn?.(e, stateOf(e)); } catch (err) { report(err); }
  }, 2);
});

/**
 * Standard boss bookkeeping run at the start of think(): handles getting un-stuck (leaping at
 * targets that pillar up or hide behind walls) and returns the target.
 */
export function bossTarget(e, st, range, hostile = true) {
  const t = target(e, st, range, hostile);
  if (!t) return undefined;
  if (!busy(st) && ready(st, 'unstick')) {
    const dy = t.location.y - e.location.y;
    const h = v.hdist(t.location, e.location);
    if ((dy > 2.5 && h < 10) || st.stuck >= 2) {
      cool(st, 'unstick', 80);
      st.stuck = 0;
      face(e, t.location);
      leapTo(e, t.location, Math.min(1.4, 0.6 + Math.max(0, dy) * 0.12));
      particle(e.dimension, 'minecraft:large_explosion', e.location);
      sound(e.dimension, 'mob.ravager.step', e.location, 1, 0.6);
    } else if (h > range * 1.2 && st.stuck >= 1 && ready(st, 'blink')) {
      // hopelessly stuck far away: shadow-step next to the target
      const spot = groundNear(e.dimension, t.location.x + rand(-3, 3), Math.floor(t.location.y), t.location.z + rand(-3, 3));
      if (spot) {
        cool(st, 'blink', 400);
        particle(e.dimension, 'minecraft:large_explosion', e.location);
        e.teleport(spot, { facingLocation: t.location });
        particle(e.dimension, 'minecraft:large_explosion', spot);
      }
    }
  }
  return t;
}

export { EntityDamageCause };
