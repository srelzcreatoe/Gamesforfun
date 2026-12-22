import { Dimension, Entity, EntityDamageCause, Player, system, Vector3, world } from '@minecraft/server';
import { BATTLE_DIM, CITY_DIM } from './dims';
import { flashLine, LINE_ZAP } from './lines';
import { setVelocity, state } from './powers';
import {
  cmd, effect, healthOf, isSolid, particle, pick, rand, safe, sound, V, valid,
} from './util';

/**
 * Doom's court: the fighters of sagas 6 (Doomsday) and 7 (Secret Wars). Doombots, the witch
 * Morwenna, Doctor Doom, God Emperor Doom, the Thunder Guard, the Gamma Baron and the Time Pharaoh.
 *
 * Every move has its own cooldown plus a short gap before the next one, and everything that hurts a
 * lot is announced first (a rune or ring on the ground, a beam's aim line, a rising tone), so each
 * attack can be dodged. Nothing here breaks blocks. All designs and lines are original takes on the
 * comic characters.
 */
export const COURT = ['spidey:doombot', 'spidey:witch', 'spidey:doom', 'spidey:god_doom', 'spidey:thunder_guard',
  'spidey:gamma_baron', 'spidey:pharaoh'];
export const COURT_BOSS: Record<string, string> = {
  'spidey:witch': 'Morwenna', 'spidey:doom': 'Doctor Doom', 'spidey:god_doom': 'God Emperor Doom',
  'spidey:gamma_baron': 'The Gamma Baron', 'spidey:pharaoh': 'The Time Pharaoh',
};
const VOICE: Record<string, string> = {
  'spidey:witch': '§d', 'spidey:doom': '§2', 'spidey:god_doom': '§a', 'spidey:gamma_baron': '§a', 'spidey:pharaoh': '§6',
};
export const SUBDUED = 'spidey_subdued';

// spidey:anim states (mob_anims.py)
const A_LEAP = 1, A_ROAR = 2, A_AIM = 3, A_STUN = 4, A_SLAM = 5, A_UPPER = 10, A_LUNGE = 11, A_THROW = 13;
const A_CAST = 16, A_REGAL = 17, A_LEVITATE = 18, A_BEAM = 19, A_HAMMER = 21, A_CRUSH = 23, A_POINT = 24;

interface Brain {
  next: Record<string, number>;
  busy: number;
  held: number;
  animUntil: number;
  phase: number;
  quipAt: number;
  shield: number;      // force field: hits left before it cracks (0 = down)
  shieldUntil: number;
  leaping: number;
  rewound: number;
  hist: number[];      // the Pharaoh's health over the last seconds
  overload: number;    // a broken Doombot about to blow
  seen: number;
}
const brains = new Map<string, Brain>();
const now = () => system.currentTick;

function brain(e: Entity): Brain {
  let b = brains.get(e.id);
  if (!b) {
    const t = now();
    b = {
      next: {}, busy: t + 20, held: 0, animUntil: 0, phase: 0, quipAt: t + 260, shield: 0, shieldUntil: 0, leaping: 0,
      rewound: 0, hist: [], overload: 0, seen: t,
    };
    // moves don't all come off cooldown at once when the fight starts
    for (const k of ['volley', 'runes', 'beam', 'blink', 'shield', 'storm', 'summon', 'stop', 'wave', 'boulder', 'clap', 'rewind', 'curse',
      'bolt', 'charge', 'slam', 'jet', 'sand']) b.next[k] = t + Math.floor(rand(20, 160));
    brains.set(e.id, b);
  }
  return b;
}

export function forgetCourt(id: string) {
  brains.delete(id);
}

export function isCourt(e: Entity | undefined): boolean {
  return !!e && COURT.includes(safe(() => e.typeId) ?? '');
}

/** Hold a boss still and harmless while its entrance plays. */
export function holdCourt(e: Entity, ticks: number) {
  const b = brain(e);
  b.held = now() + ticks;
  b.busy = Math.max(b.busy, b.held + 10);
  effect(e, 'slowness', ticks, 255, false);
  effect(e, 'weakness', ticks, 9, false);
}

/** Logs every move as it starts (scriptevent spidey:vdebug). */
export const cdebug = { on: false };

// ------------------------------------------------------------------ helpers
function targets(dim: Dimension, at: Vector3, r: number): Player[] {
  return safe(() => dim.getPlayers({ location: at, maxDistance: r, excludeGameModes: ['Spectator' as never, 'Creative' as never] }), []) ?? [];
}

export function watchers(dim: Dimension, at: Vector3, r = 64): Player[] {
  return safe(() => dim.getPlayers({ location: at, maxDistance: r, excludeGameModes: ['Spectator' as never] }), []) ?? [];
}

function nearest(e: Entity, r: number): Player | undefined {
  let best: Player | undefined;
  let bd = 1e9;
  for (const p of targets(e.dimension, e.location, r)) {
    const d = V.dist(p.location, e.location);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

function anim(e: Entity, b: Brain, n: number, ticks: number) {
  safe(() => e.setProperty('spidey:anim', n));
  b.animUntil = now() + ticks;
}

function ready(b: Brain, key: string): boolean {
  const t = now();
  return t >= b.busy && t >= (b.next[key] ?? 0);
}

function use(e: Entity, b: Brain, key: string, cd: number, busy: number) {
  const t = now();
  if (cdebug.on) console.warn(`[spidey] court ${e.typeId.slice(7)} ${key} (phase ${b.phase})`);
  b.next[key] = t + Math.round((cd + rand(0, cd * 0.25)) * (b.phase >= 2 ? 0.65 : b.phase === 1 ? 0.8 : 1));
  b.busy = t + busy;
}

export function frac(e: Entity): number {
  const hp = healthOf(e);
  return hp ? hp.currentValue / hp.effectiveMax : 1;
}

function hurt(p: Player, e: Entity, dmg: number) {
  safe(() => p.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: e }));
}

function knock(p: Player, from: Vector3, h: number, v: number) {
  const to = V.sub(p.location, from);
  const d = Math.hypot(to.x, to.z) || 1;
  setVelocity(p, { x: (to.x / d) * h, y: v, z: (to.z / d) * h });
}

const chest = (e: Entity): Vector3 => V.add(e.location, { x: 0, y: 1.2, z: 0 });
const hand = (e: Entity, up = 1.5): Vector3 => {
  const v = safe(() => e.getViewDirection()) ?? { x: 0, y: 0, z: 1 };
  return V.add(e.location, { x: v.x * 0.9, y: up, z: v.z * 0.9 });
};

function face(e: Entity, at: Vector3) {
  safe(() => e.teleport(e.location, { facingLocation: V.add(at, { x: 0, y: 1.2, z: 0 }) }));
}

/** The floor under a spot, or undefined when there is nothing below. */
export function floorUnder(dim: Dimension, at: Vector3, depth = 14): Vector3 | undefined {
  const hit = safe(() => dim.getBlockFromRay({ x: at.x, y: at.y + 1.5, z: at.z }, { x: 0, y: -1, z: 0 }, { maxDistance: depth, includePassableBlocks: false }));
  return hit ? { x: at.x, y: hit.block.location.y + 1, z: at.z } : undefined;
}

function dodging(p: Player): boolean {
  return safe(() => state(p).invulnUntil > now(), false) ?? false;
}

export function say(e: Entity, msg: string) {
  const who = COURT_BOSS[e.typeId] ?? 'Doombot';
  for (const p of watchers(e.dimension, e.location, 56)) safe(() => p.sendMessage(`${VOICE[e.typeId] ?? '§7'}${who}:§f "${msg}"`));
}

const QUIPS: Record<string, string[]> = {
  'spidey:witch': ['The threads of your world are so easy to cut.', 'I read your ending this morning. It was short.',
    'Hush, little spider. The loom is listening.'],
  'spidey:doom': ['You swing. Doom ascends.', 'I have buried better heroes than you, in better worlds.',
    'Every second you resist costs a universe its last sunrise.', 'Kneel, and I will let you remember their names.'],
  'spidey:god_doom': ['I wrote the sky you are falling from.', 'Pray. I will be the one who hears it.',
    'There is no world outside my hand.', 'You were a footnote. I am striking it out.'],
  'spidey:gamma_baron': ['LITTLE BUG BRINGS NO TRIBUTE!', 'Baron\'s jungle. Baron\'s rules. SMASHING rules.',
    'Clever once. Angry now. Angry better.'],
  'spidey:pharaoh': ['We have had this fight nine times. You are improving.', 'Your past is behind you. So am I.',
    'Sand remembers every footprint, spider.'],
};

function quip(e: Entity, b: Brain) {
  if (now() < b.quipAt || !QUIPS[e.typeId]) return;
  b.quipAt = now() + 420 + Math.floor(rand(0, 320));
  say(e, pick(QUIPS[e.typeId]));
}

/** A step of blink-teleport that never ends inside a wall. */
function blink(e: Entity, to: Vector3, facing: Vector3): boolean {
  const from = { ...e.location };
  for (const dy of [0, 1, 2]) {
    const ok = safe(() => e.tryTeleport(V.add(to, { x: 0, y: dy, z: 0 }), { facingLocation: V.add(facing, { x: 0, y: 1.2, z: 0 }), checkForBlocks: true }), false);
    if (ok) {
      particle(e.dimension, 'spidey:force_burst', V.add(from, { x: 0, y: 1, z: 0 }));
      particle(e.dimension, 'spidey:force_burst', chest(e));
      sound(e.dimension, 'spidey.teleport', to, 1.2, 0.8);
      return true;
    }
  }
  return false;
}

/** The warning ring under a coming hit. */
function warn(dim: Dimension, at: Vector3, fx = 'spidey:telegraph', pitch = 1) {
  particle(dim, fx, V.add(at, { x: 0, y: 0.1, z: 0 }));
  sound(dim, 'spidey.sense', at, 0.7, pitch);
}

/** Everything within r of a spot takes a hit (dodges and height keep you safe). */
function burst(e: Entity, at: Vector3, r: number, dmg: number, push: number, lift: number, tall = 3.2) {
  for (const p of targets(e.dimension, at, r + 2)) {
    if (Math.hypot(p.location.x - at.x, p.location.z - at.z) > r || Math.abs(p.location.y - at.y) > tall || dodging(p)) continue;
    hurt(p, e, dmg);
    knock(p, at, push, lift);
  }
}

/**
 * A flying bolt: one step per tick, with a trail. It turns toward its target by `homing` each step,
 * bursts on walls and on players, and can be dodged.
 */
function bolt(e: Entity, from: Vector3, to: Vector3, o: { speed: number; dmg: number; homing?: number; at?: Player; trail: string; hit: string; life?: number; snd?: string }) {
  const dim = e.dimension;
  let pos = { ...from };
  let dir = V.norm(V.sub(to, from));
  let life = o.life ?? 40;
  const run = system.runInterval(() => {
    if (--life < 0 || !valid(e)) {
      system.clearRun(run);
      return;
    }
    if (o.homing && o.at && valid(o.at)) dir = V.norm(V.lerp(dir, V.norm(V.sub(chest(o.at), pos)), o.homing));
    const half = V.mul(dir, o.speed / 2);
    for (let k = 0; k < 2; k++) {
      pos = V.add(pos, half);
      particle(dim, o.trail, pos);
      const hit = targets(dim, V.add(pos, { x: 0, y: -1, z: 0 }), 1.7)[0];
      if ((hit && !dodging(hit)) || isSolid(dim, pos)) {
        system.clearRun(run);
        particle(dim, o.hit, pos);
        sound(dim, o.snd ?? 'spidey.heavy_impact', pos, 0.8, 1.4);
        if (hit) {
          hurt(hit, e, o.dmg);
          knock(hit, V.sub(pos, dir), 0.35, 0.25);
        }
        return;
      }
    }
  }, 1);
}

/** A straight beam: a thin aim line first, then it fires where it was aimed. */
function beam(e: Entity, b: Brain, target: Player, o: { len: number; wind: number; dmg: number; fx: string; hit: string }) {
  const dim = e.dimension;
  face(e, target.location);
  anim(e, b, A_BEAM, o.wind + 16);
  const from = hand(e);
  const dir = V.norm(V.sub(chest(target), from));
  sound(dim, 'spidey.sense', from, 1, 0.8);
  for (let i = 0; i < o.wind; i += 3) {
    system.runTimeout(() => {
      if (!valid(e)) return;
      for (let k = 1; k <= o.len; k += 1.6) particle(dim, 'spidey:sense_danger', V.add(from, V.mul(dir, k)));
    }, i);
  }
  system.runTimeout(() => {
    if (!valid(e)) return;
    sound(dim, 'spidey.beam', from, 1.6, 1);
    const done = new Set<string>();
    let reach = o.len;
    const wall = safe(() => dim.getBlockFromRay(from, dir, { maxDistance: o.len, includePassableBlocks: false }));
    if (wall) reach = Math.max(1, V.dist(from, V.add(wall.block.location, { x: 0.5, y: 0.5, z: 0.5 })));
    for (let i = 0; i < 10; i++) {
      system.runTimeout(() => {
        if (!valid(e)) return;
        for (let k = 0.5; k < reach; k += 0.7) particle(dim, o.fx, V.add(from, V.mul(dir, k)));
        if (i % 3 === 0) particle(dim, o.hit, V.add(from, V.mul(dir, reach)));
        for (const p of targets(dim, from, reach + 2)) {
          if (done.has(p.id) || dodging(p)) continue;
          const rel = V.sub(chest(p), from);
          const along = V.dot(rel, dir);
          if (along < 0 || along > reach) continue;
          if (V.dist(rel, V.mul(dir, along)) > 1.25) continue;
          done.add(p.id);
          hurt(p, e, o.dmg);
          knock(p, V.sub(p.location, dir), 0.7, 0.35);
        }
      }, i);
    }
  }, o.wind);
}

/** Runes that light up under a player and erupt a moment later. */
function rune(e: Entity, at: Vector3, delay: number, r: number, dmg: number, mark = 'spidey:doom_rune', boom = 'spidey:force_ring') {
  const dim = e.dimension;
  const g = floorUnder(dim, at) ?? at;
  warn(dim, g, mark, 1.1);
  system.runTimeout(() => {
    if (!valid(e)) return;
    particle(dim, boom, V.add(g, { x: 0, y: 0.15, z: 0 }));
    particle(dim, 'spidey:force_burst', V.add(g, { x: 0, y: 1, z: 0 }));
    particle(dim, 'spidey:shockwave', g);
    sound(dim, 'spidey.heavy_impact', g, 1.1, 0.9);
    burst(e, g, r, dmg, 0.35, 0.6);
  }, delay);
}

/** Lightning from the sky onto a marked spot. */
function strikeDown(e: Entity, at: Vector3, delay: number, dmg: number, r = 2.2) {
  const dim = e.dimension;
  const g = floorUnder(dim, at) ?? at;
  warn(dim, g, 'spidey:telegraph', 1.3);
  system.runTimeout(() => {
    if (!valid(e)) return;
    flashLine(dim, 5, LINE_ZAP, () => ({ at: V.add(g, { x: 0, y: 14, z: 0 }), to: g }), 1);
    particle(dim, 'spidey:electric', V.add(g, { x: 0, y: 0.6, z: 0 }));
    particle(dim, 'spidey:thunder_spark', V.add(g, { x: 0, y: 0.4, z: 0 }));
    particle(dim, 'spidey:shockwave', g);
    sound(dim, 'spidey.zap', g, 1.5, 0.9);
    burst(e, g, r, dmg, 0.3, 0.45);
  }, delay);
}

function spawnBot(e: Entity, at: Vector3) {
  const g = floorUnder(e.dimension, at) ?? at;
  const bot = safe(() => e.dimension.spawnEntity('spidey:doombot', g));
  if (!bot) return;
  safe(() => bot.addTag('spidey_minion'));
  particle(e.dimension, 'spidey:doom_rune', V.add(g, { x: 0, y: 0.1, z: 0 }));
  particle(e.dimension, 'spidey:force_burst', V.add(g, { x: 0, y: 1, z: 0 }));
  sound(e.dimension, 'spidey.teleport', g, 1, 1.1);
}

function minions(e: Entity): number {
  return safe(() => e.dimension.getEntities({ type: 'spidey:doombot', location: e.location, maxDistance: 40 }).length, 0) ?? 0;
}

/** Shared bookkeeping: idle animation, held entrances, quips. Returns the target when it may act. */
function begin(e: Entity, b: Brain, r = 44): Player | undefined {
  const t = now();
  b.seen = t;
  if (b.animUntil && t >= b.animUntil) {
    b.animUntil = 0;
    safe(() => e.setProperty('spidey:anim', 0));
  }
  if (t < b.held || safe(() => e.hasTag(SUBDUED), false)) return undefined;
  const p = nearest(e, r);
  if (p) quip(e, b);
  return p;
}

// ------------------------------------------------------------------ Doombot
function tickBot(e: Entity) {
  const b = brain(e);
  const t = now();
  const p = begin(e, b, 36);
  // badly broken: it overloads and blows up (stay back, or finish it first)
  if (b.overload) {
    if (t % 4 === 0) {
      particle(e.dimension, 'spidey:doom_spark', chest(e));
      sound(e.dimension, 'spidey.sense', e.location, 0.7, 1 + (t - b.overload) / 40);
    }
    if (t - b.overload > 34) {
      const at = { ...e.location };
      particle(e.dimension, 'spidey:force_ring', V.add(at, { x: 0, y: 0.2, z: 0 }));
      particle(e.dimension, 'spidey:fx_fireball', V.add(at, { x: 0, y: 1, z: 0 }));
      sound(e.dimension, 'random.explode', at, 1, 1.3);
      burst(e, at, 3.2, 9, 0.8, 0.4);
      safe(() => e.kill());
    }
    return;
  }
  if (!p) return;
  const dist = V.dist(p.location, e.location);
  if (frac(e) < 0.2 && ready(b, 'overload') && Math.random() < 0.02) {
    b.overload = t;
    anim(e, b, A_STUN, 60);
    effect(e, 'slowness', 60, 5, false);
    return;
  }
  if (dist < 4.5 && ready(b, 'slam')) {
    use(e, b, 'slam', 130, 26);
    face(e, p.location);
    anim(e, b, A_UPPER, 12);
    system.runTimeout(() => {
      if (!valid(e) || !valid(p) || V.dist(p.location, e.location) > 3.4 || dodging(p)) return;
      hurt(p, e, 7);
      knock(p, e.location, 0.5, 0.35);
      particle(e.dimension, 'spidey:impact_flash', chest(p));
      sound(e.dimension, 'spidey.punch', p.location, 1, 0.8);
    }, 6);
  } else if (dist > 6 && dist < 26 && ready(b, 'bolt')) {
    use(e, b, 'bolt', 90, 24);
    face(e, p.location);
    anim(e, b, A_AIM, 18);
    particle(e.dimension, 'spidey:doom_spark', hand(e));
    system.runTimeout(() => {
      if (!valid(e) || !valid(p)) return;
      sound(e.dimension, 'spidey.force', e.location, 0.9, 1.5);
      bolt(e, hand(e), chest(p), { speed: 1.3, dmg: 6, trail: 'spidey:doom_bolt', hit: 'spidey:force_burst' });
    }, 9);
  } else if (dist > 9 && ready(b, 'jet')) {
    // jump jets: it closes the gap
    use(e, b, 'jet', 180, 22);
    face(e, p.location);
    anim(e, b, A_LUNGE, 16);
    const to = V.norm(V.sub(p.location, e.location));
    safe(() => e.applyImpulse({ x: to.x * 1.3, y: 0.55, z: to.z * 1.3 }));
    particle(e.dimension, 'spidey:ember', e.location);
    sound(e.dimension, 'spidey.whoosh', e.location, 1, 0.7);
  }
}

// ------------------------------------------------------------------ Morwenna, Doom's Witch
function tickWitch(e: Entity) {
  const b = brain(e);
  const p = begin(e, b);
  if (!p) return;
  const t = now();
  const dist = V.dist(p.location, e.location);
  if (!b.phase && frac(e) < 0.5) {
    b.phase = 1;
    b.busy = t + 40;
    anim(e, b, A_LEVITATE, 40);
    particle(e.dimension, 'spidey:shockwave_dark', e.location);
    sound(e.dimension, 'spidey.rift', e.location, 1.6, 0.6);
    say(e, 'Enough reading. Let me show you the last page.');
    for (const a of [0, 2.1, 4.2]) spawnBot(e, V.add(e.location, { x: Math.cos(a) * 4, y: 0, z: Math.sin(a) * 4 }));
    return;
  }
  // she hates being cornered
  if (dist < 5 && ready(b, 'blink')) {
    use(e, b, 'blink', 110, 14);
    const a = rand(0, Math.PI * 2);
    const to = floorUnder(e.dimension, V.add(p.location, { x: Math.cos(a) * 11, y: 1, z: Math.sin(a) * 11 }));
    if (to) blink(e, to, p.location);
    return;
  }
  if (ready(b, 'volley') && dist < 30) {
    use(e, b, 'volley', 110, 40);
    face(e, p.location);
    anim(e, b, A_CAST, 34);
    sound(e.dimension, 'spidey.echo', e.location, 1, 0.6);
    const n = b.phase ? 5 : 3;
    for (let i = 0; i < n; i++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(p)) return;
        const a = (i / n) * Math.PI * 2;
        const from = V.add(e.location, { x: Math.cos(a) * 1.4, y: 2.2 + Math.sin(a) * 0.6, z: Math.sin(a) * 1.4 });
        bolt(e, from, chest(p), { speed: 0.75, dmg: 6, homing: 0.14, at: p, trail: 'spidey:rift_spark', hit: 'spidey:hit_spark_dark', life: 60 });
      }, 8 + i * 6);
    }
    return;
  }
  if (ready(b, 'curse')) {
    use(e, b, 'curse', 190, 34);
    face(e, p.location);
    anim(e, b, A_POINT, 24);
    // a circle of runes: the middle one slows, the ring closes in after it
    const c = { ...p.location };
    rune(e, c, 26, 2.6, 9);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      rune(e, V.add(c, { x: Math.cos(a) * 4.6, y: 0, z: Math.sin(a) * 4.6 }), 40, 2, 7);
    }
    return;
  }
  if (ready(b, 'stop') && frac(e) < 0.8) {
    // soul thread: a tether that feeds her; break it by hitting her or by getting 14 blocks away
    use(e, b, 'stop', 340, 70);
    anim(e, b, A_CAST, 60);
    say(e, 'Give me a little of your time. You won\'t miss it.');
    const hp0 = healthOf(e)?.currentValue ?? 0;
    for (let i = 0; i < 12; i++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(p) || V.dist(p.location, e.location) > 14) return;
        const hp = healthOf(e);
        if (!hp || hp.currentValue < hp0 - 1 - i * 5) return;
        const from = chest(p), to = hand(e);
        for (let k = 0; k <= 8; k++) particle(e.dimension, 'spidey:siphon_beam', V.lerp(from, to, k / 8));
        hurt(p, e, 1.5);
        safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 5)));
      }, 10 + i * 5);
    }
  }
}

// ------------------------------------------------------------------ Doctor Doom / God Emperor Doom
/** Raises the force field. While it's up his body takes nothing; enough hits shatter it and stagger him. */
function raiseShield(e: Entity, b: Brain, hits: number, ticks: number) {
  b.shield = hits;
  b.shieldUntil = now() + ticks;
  sound(e.dimension, 'spidey.force', e.location, 1.4, 0.7);
  particle(e.dimension, 'spidey:force_burst', chest(e));
}

/** Damage taken by a shielded Doom is given back and chips the shield instead. */
export function onCourtHurt(e: Entity, attacker: Entity | undefined, amount: number) {
  const b = brain(e);
  if (attacker?.typeId !== 'minecraft:player') return;
  if (b.shield > 0) {
    const hp = healthOf(e);
    if (hp && hp.currentValue > 0) safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount)));
    b.shield--;
    particle(e.dimension, 'spidey:force_burst', chest(e));
    sound(e.dimension, 'spidey.force', e.location, 0.8, 1.6);
    if (b.shield <= 0) {
      b.shieldUntil = 0;
      b.busy = now() + 60;
      anim(e, b, A_STUN, 55);
      effect(e, 'slowness', 55, 6, false);
      particle(e.dimension, 'spidey:force_ring', V.add(e.location, { x: 0, y: 0.3, z: 0 }));
      particle(e.dimension, 'spidey:cosmic_spark', chest(e));
      sound(e.dimension, 'spidey.shield_break', e.location, 1.6, 1);
      safe(() => (attacker as Player).onScreenDisplay.setTitle(' ', { subtitle: '§aShield shattered!', fadeInDuration: 0, stayDuration: 24, fadeOutDuration: 8 }));
    }
    return;
  }
  // the Gamma Baron gets angrier the more you hit him
  if (e.typeId === 'spidey:gamma_baron') b.next.clap = Math.min(b.next.clap ?? 0, now() + 40);
}

function tickDoom(e: Entity) {
  const b = brain(e);
  const god = e.typeId === 'spidey:god_doom';
  const p = begin(e, b, 54);
  const t = now();
  // the force field: a shimmering shell for as long as it holds
  if (b.shield > 0) {
    if (t > b.shieldUntil) b.shield = 0;
    else if (t % 6 === 0) particle(e.dimension, 'spidey:force_burst', chest(e));
  }
  if (!p) return;
  const dist = V.dist(p.location, e.location);
  const k = god ? 1.25 : 1; // the God Emperor hits harder
  const f = frac(e);
  const want = f < 0.33 ? 2 : f < 0.66 ? 1 : 0;
  if (want > b.phase) {
    b.phase = want;
    b.busy = t + 50;
    anim(e, b, A_LEVITATE, 46);
    particle(e.dimension, 'spidey:force_ring', V.add(e.location, { x: 0, y: 0.2, z: 0 }));
    particle(e.dimension, god ? 'spidey:cosmic_nova' : 'spidey:shockwave', e.location);
    sound(e.dimension, 'spidey.rumble', e.location, 1.8, 0.7);
    burst(e, e.location, 6, 6, 1.3, 0.5);
    raiseShield(e, b, god ? 8 : 6, 260);
    say(e, god
      ? (want === 1 ? 'You break a shield. I will break the idea of you.' : 'NO. I held eight worlds together with these hands. I will NOT let go!')
      : (want === 1 ? 'Good. A lesser insect would already be dust.' : 'You think you are saving them? I am the only one who can!'));
    return;
  }
  if (dist < 4.2 && ready(b, 'slam')) {
    // gauntlet combo: jab, jab, force palm
    use(e, b, 'slam', 90, 36);
    face(e, p.location);
    [[A_UPPER, 4, 7], [A_LUNGE, 13, 7], [A_THROW, 24, 11]].forEach(([a, at, dmg], i) => system.runTimeout(() => {
      if (!valid(e) || !valid(p)) return;
      face(e, p.location);
      anim(e, b, a, 10);
      if (V.dist(p.location, e.location) > 3.9 || dodging(p)) return;
      hurt(p, e, dmg * k);
      knock(p, e.location, i === 2 ? 1.3 : 0.15, i === 2 ? 0.45 : 0.08);
      particle(e.dimension, i === 2 ? 'spidey:force_burst' : 'spidey:impact_flash', chest(p));
      sound(e.dimension, i === 2 ? 'spidey.force' : 'spidey.punch', p.location, 1.1, 0.8);
    }, at));
    return;
  }
  if (god && ready(b, 'wave') && dist < 24) {
    // the Unmaking: a ring rolls out along the floor; be in the air when it reaches you
    use(e, b, 'wave', 230, 50);
    anim(e, b, A_HAMMER, 26);
    warn(e.dimension, e.location, 'spidey:telegraph', 0.8);
    system.runTimeout(() => {
      if (!valid(e)) return;
      const c = { ...e.location };
      sound(e.dimension, 'spidey.heavy_impact', c, 2, 0.5);
      const done = new Set<string>();
      for (let i = 1; i <= 16; i++) {
        system.runTimeout(() => {
          if (!valid(e)) return;
          const r = i * 1.3;
          const many = Math.min(26, 6 + i * 2);
          for (let q = 0; q < many; q++) {
            const a = (q / many) * Math.PI * 2 + i;
            particle(e.dimension, 'spidey:doom_spark', { x: c.x + Math.cos(a) * r, y: c.y + 0.4, z: c.z + Math.sin(a) * r });
          }
          for (const q of targets(e.dimension, c, r + 2)) {
            const d = Math.hypot(q.location.x - c.x, q.location.z - c.z);
            if (done.has(q.id) || Math.abs(d - r) > 1.2 || q.location.y - c.y > 1.1 || dodging(q)) continue;
            done.add(q.id);
            hurt(q, e, 14);
            setVelocity(q, { x: 0, y: 0.8, z: 0 });
          }
        }, i * 2);
      }
    }, 18);
    return;
  }
  if (god && b.phase >= 1 && ready(b, 'stop')) {
    // he slows time itself for a moment, then every hanging bolt flies at once
    use(e, b, 'stop', 380, 74);
    anim(e, b, A_REGAL, 60);
    say(e, 'Stop.');
    sound(e.dimension, 'spidey.echo', e.location, 1.6, 0.4);
    for (const q of targets(e.dimension, e.location, 30)) {
      effect(q, 'slowness', 34, 3, false);
      safe(() => q.camera.fade({ fadeColor: { red: 0.5, green: 1, blue: 0.75 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.05, fadeOutTime: 0.8 } }));
    }
    const spots = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2;
      return V.add(p.location, { x: Math.cos(a) * 7, y: 3.2, z: Math.sin(a) * 7 });
    });
    for (let i = 0; i < 34; i += 3) system.runTimeout(() => valid(e) && spots.forEach((s) => particle(e.dimension, 'spidey:doom_bolt', s)), i);
    system.runTimeout(() => {
      if (!valid(e) || !valid(p)) return;
      sound(e.dimension, 'spidey.force', p.location, 1.4, 0.9);
      const aim = chest(p);
      for (const s of spots) bolt(e, s, aim, { speed: 1.1, dmg: 6, trail: 'spidey:doom_bolt', hit: 'spidey:force_burst', life: 16 });
    }, 38);
    return;
  }
  if (ready(b, 'volley') && dist > 4) {
    use(e, b, 'volley', 95, 34);
    face(e, p.location);
    anim(e, b, A_CAST, 30);
    const n = 3 + b.phase + (god ? 1 : 0);
    for (let i = 0; i < n; i++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(p)) return;
        face(e, p.location);
        sound(e.dimension, 'spidey.force', e.location, 1, 1.2 + i * 0.08);
        // the odd ones lead your movement
        const v = safe(() => p.getVelocity()) ?? V.zero();
        const aim = V.add(chest(p), V.mul(v, i % 2 ? dist / 1.5 : 0));
        bolt(e, hand(e), aim, { speed: 1.5, dmg: 7 * k, homing: 0.03, at: p, trail: 'spidey:doom_bolt', hit: 'spidey:force_burst' });
      }, 8 + i * 5);
    }
    return;
  }
  if (ready(b, 'runes')) {
    use(e, b, 'runes', 170, 40);
    anim(e, b, A_POINT, 26);
    // three runes chase where you're standing
    for (let i = 0; i < 3 + b.phase; i++) system.runTimeout(() => valid(e) && valid(p) && rune(e, p.location, 22, 2.6, 10 * k), i * 13);
    return;
  }
  if (b.phase >= 1 && ready(b, 'beam') && dist > 6) {
    use(e, b, 'beam', 200, 48);
    beam(e, b, p, { len: 30, wind: 22, dmg: 15 * k, fx: 'spidey:siphon_beam', hit: 'spidey:force_burst' });
    return;
  }
  if (ready(b, 'blink') && dist > 13) {
    use(e, b, 'blink', 150, 22);
    const back = V.norm(V.sub(p.location, e.location));
    const to = floorUnder(e.dimension, V.add(p.location, V.add(V.mul({ x: back.x, y: 0, z: back.z }, 2.6), { x: 0, y: 1, z: 0 })));
    if (to && blink(e, to, p.location)) {
      warn(e.dimension, to, 'spidey:telegraph', 1.5);
      b.next.slam = 0;
    }
    return;
  }
  if (!god && b.phase >= 1 && ready(b, 'summon') && minions(e) < 2) {
    use(e, b, 'summon', 420, 40);
    anim(e, b, A_REGAL, 34);
    say(e, 'To me.');
    for (const s of [-1, 1]) spawnBot(e, V.add(e.location, { x: s * 4, y: 0, z: 2 }));
    return;
  }
  if (god && b.phase >= 1 && ready(b, 'storm')) {
    use(e, b, 'storm', 260, 60);
    anim(e, b, A_LEVITATE, 54);
    for (let i = 0; i < 9 + b.phase * 3; i++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(p)) return;
        const at = i % 3 === 0 ? p.location : V.add(p.location, { x: rand(-8, 8), y: 0, z: rand(-8, 8) });
        strikeDown(e, at, 20, 9 * k, 2.1);
      }, 6 + i * 5);
    }
  }
}

// ------------------------------------------------------------------ Thunder Guard
function tickGuard(e: Entity) {
  const b = brain(e);
  const p = begin(e, b, 34);
  if (!p) return;
  const dist = V.dist(p.location, e.location);
  if (dist < 5 && ready(b, 'slam')) {
    use(e, b, 'slam', 120, 32);
    face(e, p.location);
    anim(e, b, A_HAMMER, 24);
    const at = V.add(e.location, V.mul(V.norm(V.sub(p.location, e.location)), 1.8));
    warn(e.dimension, floorUnder(e.dimension, at) ?? at);
    system.runTimeout(() => {
      if (!valid(e)) return;
      const g = floorUnder(e.dimension, at) ?? at;
      particle(e.dimension, 'spidey:shockwave', g);
      particle(e.dimension, 'spidey:thunder_spark', V.add(g, { x: 0, y: 0.5, z: 0 }));
      sound(e.dimension, 'spidey.heavy_impact', g, 1.4, 0.8);
      burst(e, g, 3, 10, 0.7, 0.5);
    }, 15);
  } else if (dist > 6 && ready(b, 'storm')) {
    use(e, b, 'storm', 200, 34);
    face(e, p.location);
    anim(e, b, A_POINT, 24);
    for (let i = 0; i < 3; i++) system.runTimeout(() => valid(e) && valid(p) && strikeDown(e, p.location, 18, 8), i * 10);
  } else if (dist > 7 && ready(b, 'charge')) {
    use(e, b, 'charge', 170, 26);
    face(e, p.location);
    anim(e, b, A_LUNGE, 18);
    const to = V.norm(V.sub(p.location, e.location));
    safe(() => e.applyImpulse({ x: to.x * 1.5, y: 0.3, z: to.z * 1.5 }));
    sound(e.dimension, 'spidey.zap', e.location, 1, 0.7);
    system.runTimeout(() => valid(e) && burst(e, e.location, 2.6, 8, 0.9, 0.35), 9);
  }
}

// ------------------------------------------------------------------ the Gamma Baron
function tickBaron(e: Entity) {
  const b = brain(e);
  const t = now();
  const p = begin(e, b);
  // landing from a leap
  if (b.leaping && t - b.leaping > 8 && safe(() => e.isOnGround, true)) {
    b.leaping = 0;
    anim(e, b, A_SLAM, 12);
    particle(e.dimension, 'spidey:shockwave', e.location);
    particle(e.dimension, 'spidey:gamma_ring', V.add(e.location, { x: 0, y: 0.2, z: 0 }));
    particle(e.dimension, 'spidey:gamma_spark', e.location);
    sound(e.dimension, 'spidey.heavy_impact', e.location, 2, 0.6);
    for (const q of watchers(e.dimension, e.location, 18)) cmd(q, 'camerashake add @s 0.4 0.35 positional');
    burst(e, e.location, 4.6, 13, 0.9, 0.65);
  }
  if (!p) return;
  const dist = V.dist(p.location, e.location);
  if (!b.phase && frac(e) < 0.5) {
    b.phase = 1;
    b.busy = t + 50;
    anim(e, b, A_ROAR, 46);
    say(e, 'BARON. IS. ANGRY.');
    sound(e.dimension, 'spidey.roar', e.location, 2, 0.6);
    particle(e.dimension, 'spidey:gamma_ring', V.add(e.location, { x: 0, y: 0.2, z: 0 }));
    effect(e, 'speed', 1200, 1, false);
    return;
  }
  if (dist < 6 && ready(b, 'clap')) {
    // thunderclap: a cone of air that throws you
    use(e, b, 'clap', 140, 30);
    face(e, p.location);
    anim(e, b, A_CRUSH, 22);
    system.runTimeout(() => {
      if (!valid(e)) return;
      const v = e.getViewDirection();
      sound(e.dimension, 'spidey.heavy_impact', e.location, 2, 1.2);
      for (let i = 2; i < 10; i += 2) particle(e.dimension, 'spidey:gamma_ring', V.add(e.location, { x: v.x * i, y: 0.4, z: v.z * i }));
      for (const q of targets(e.dimension, e.location, 10)) {
        const to = V.norm(V.sub(q.location, e.location));
        if (V.dot(to, V.norm({ x: v.x, y: 0, z: v.z })) < 0.45 || dodging(q)) continue;
        hurt(q, e, 10);
        knock(q, e.location, 1.7, 0.6);
      }
    }, 13);
    return;
  }
  if (dist > 7 && ready(b, 'boulder')) {
    use(e, b, 'boulder', 130, 36);
    face(e, p.location);
    anim(e, b, A_THROW, 26);
    const n = b.phase ? 3 : 1;
    for (let i = 0; i < n; i++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(p)) return;
        const from = V.add(e.location, { x: 0, y: 3.4, z: 0 });
        const land = floorUnder(e.dimension, V.add(p.location, { x: rand(-1, 1) * i, y: 0, z: rand(-1, 1) * i })) ?? { ...p.location };
        warn(e.dimension, land);
        for (let s = 0; s <= 16; s++) {
          system.runTimeout(() => {
            if (!valid(e)) return;
            const q = V.lerp(from, land, s / 16);
            q.y += Math.sin((s / 16) * Math.PI) * 4;
            particle(e.dimension, 'spidey:fx_chips', q);
            particle(e.dimension, 'spidey:gamma_spark', q);
            if (s < 16) return;
            particle(e.dimension, 'spidey:shockwave', land);
            sound(e.dimension, 'spidey.heavy_impact', land, 1.6, 0.7);
            burst(e, land, 3, 11, 0.6, 0.5);
          }, s);
        }
      }, 12 + i * 9);
    }
    return;
  }
  if (dist > 5 && ready(b, 'charge')) {
    use(e, b, 'charge', 120, 34);
    face(e, p.location);
    anim(e, b, A_LEAP, 30);
    const to = V.sub(p.location, e.location);
    const h = Math.hypot(to.x, to.z) || 1;
    const sp = Math.min(1.7, h / 8);
    warn(e.dimension, p.location, 'spidey:telegraph', 0.9);
    safe(() => e.applyImpulse({ x: (to.x / h) * sp, y: 0.85, z: (to.z / h) * sp }));
    b.leaping = t;
  }
}

// ------------------------------------------------------------------ the Time Pharaoh
function tickPharaoh(e: Entity) {
  const b = brain(e);
  const t = now();
  const p = begin(e, b);
  const hp = healthOf(e);
  if (hp && t % 20 === 0) {
    b.hist.push(hp.currentValue);
    if (b.hist.length > 9) b.hist.shift();
  }
  if (!p) return;
  const dist = V.dist(p.location, e.location);
  if (hp && b.rewound < 2 && frac(e) < (b.rewound ? 0.3 : 0.6) && t >= b.busy) {
    // he turns his own clock back a few seconds: interrupt it with three quick hits
    b.rewound++;
    b.phase = 1;
    b.busy = t + 60;
    anim(e, b, A_REGAL, 56);
    raiseShield(e, b, 4, 50);
    say(e, b.rewound === 1 ? 'That did not happen.' : 'Neither did that.');
    sound(e.dimension, 'spidey.echo', e.location, 1.8, 0.5);
    const goal = Math.min(hp.effectiveMax, Math.max(...b.hist, hp.currentValue));
    for (let i = 0; i < 9; i++) system.runTimeout(() => valid(e) && particle(e.dimension, 'spidey:time_rune', V.add(e.location, { x: 0, y: 0.2 + i * 0.25, z: 0 })), i * 5);
    system.runTimeout(() => {
      if (!valid(e)) return;
      if (b.shield <= 0) {
        say(e, 'My... my sand...!');
        return;
      }
      b.shield = 0;
      const h = healthOf(e);
      if (h) safe(() => h.setCurrentValue(Math.min(goal, h.currentValue + 110)));
      particle(e.dimension, 'spidey:time_sand', chest(e));
    }, 50);
    return;
  }
  if (ready(b, 'sand') && dist < 26) {
    // hourglass: a slow field that bursts when the sand runs out
    use(e, b, 'sand', 200, 30);
    face(e, p.location);
    anim(e, b, A_HAMMER, 24);
    const c = floorUnder(e.dimension, p.location) ?? { ...p.location };
    particle(e.dimension, 'spidey:time_rune', V.add(c, { x: 0, y: 0.1, z: 0 }));
    sound(e.dimension, 'spidey.sense', c, 1, 0.6);
    for (let i = 0; i < 9; i++) {
      system.runTimeout(() => {
        if (!valid(e)) return;
        particle(e.dimension, 'spidey:time_rune', V.add(c, { x: 0, y: 0.1, z: 0 }));
        particle(e.dimension, 'spidey:time_sand', V.add(c, { x: rand(-3, 3), y: 0.4, z: rand(-3, 3) }));
        for (const q of targets(e.dimension, c, 4.4)) effect(q, 'slowness', 10, 2, false);
        if (i === 8) {
          particle(e.dimension, 'spidey:shockwave', c);
          sound(e.dimension, 'spidey.heavy_impact', c, 1.4, 1.2);
          burst(e, c, 4.4, 11, 0.5, 0.6);
        }
      }, 8 + i * 5);
    }
    return;
  }
  if (ready(b, 'beam') && dist > 5) {
    use(e, b, 'beam', 150, 44);
    beam(e, b, p, { len: 28, wind: b.phase ? 16 : 22, dmg: 12, fx: 'spidey:time_sand', hit: 'spidey:hit_spark' });
    return;
  }
  if (ready(b, 'blink')) {
    // he steps out of time and back in behind you
    use(e, b, 'blink', 130, 26);
    const v = safe(() => p.getViewDirection()) ?? { x: 0, y: 0, z: 1 };
    const to = floorUnder(e.dimension, V.add(p.location, { x: -v.x * 2.4, y: 1, z: -v.z * 2.4 }));
    if (to && blink(e, to, p.location)) {
      anim(e, b, A_UPPER, 18);
      system.runTimeout(() => {
        if (!valid(e) || !valid(p) || V.dist(p.location, e.location) > 3.6 || dodging(p)) return;
        hurt(p, e, 10);
        knock(p, e.location, 0.7, 0.4);
        particle(e.dimension, 'spidey:katana_slash', chest(p));
      }, 12);
    }
  }
}

const TICK: Record<string, (e: Entity) => void> = {
  'spidey:doombot': tickBot, 'spidey:witch': tickWitch, 'spidey:doom': tickDoom, 'spidey:god_doom': tickDoom,
  'spidey:thunder_guard': tickGuard, 'spidey:gamma_baron': tickBaron, 'spidey:pharaoh': tickPharaoh,
};

/** Every other tick. One family query per dimension, so it costs nothing when nobody is there. */
export function tickCourt() {
  for (const id of ['overworld', CITY_DIM, BATTLE_DIM]) {
    const dim = safe(() => world.getDimension(id));
    if (!dim) continue;
    for (const e of safe(() => dim.getEntities({ families: ['spidey_doom'] }), []) ?? []) {
      try {
        TICK[e.typeId]?.(e);
      } catch (err) {
        console.warn(`[spidey] ${e.typeId} brain error: ${err}`);
      }
    }
  }
}

// ------------------------------------------------------------------ keeping a story boss in its fight
interface Slot { type: string; id?: string; gone: number; next: number }
const slots = new Map<string, Slot>();

/**
 * One boss for one story step. Call it every second while somebody is on that step: it brings the
 * boss in when a player gets close, keeps it inside its arena, and takes it away (to come back
 * fresh) when everyone left or died.
 */
export function keepBoss(key: string, dim: Dimension, type: string, home: Vector3, o: {
  near: number; leash: number; hunters: Player[]; arrive: (e: Entity, first: boolean) => void;
}): Entity | undefined {
  let s = slots.get(key);
  if (!s) {
    s = { type, gone: 0, next: 0 };
    slots.set(key, s);
  }
  const t = now();
  const list = safe(() => dim.getEntities({ type, location: home, maxDistance: 120 }), []) ?? [];
  const e = list[0];
  for (const extra of list.slice(1)) safe(() => extra.remove());
  const inside = o.hunters.filter((p) => valid(p) && p.dimension.id === dim.id && V.dist(p.location, home) < o.leash + 14);
  if (!e) {
    if (t < s.next || !inside.some((p) => V.dist(p.location, home) < o.near)) return undefined;
    const spot = floorUnder(dim, V.add(home, { x: 0, y: 1, z: 0 })) ?? home;
    const fresh = safe(() => dim.spawnEntity(type, spot));
    if (!fresh) return undefined;
    s.next = t + 60;
    s.gone = 0;
    const first = !s.id;
    s.id = fresh.id;
    safe(() => fresh.addTag('spidey_story'));
    o.arrive(fresh, first);
    return fresh;
  }
  const l = e.location;
  if (Math.hypot(l.x - home.x, l.z - home.z) > o.leash || l.y < home.y - 12) {
    const back = floorUnder(dim, V.add(home, { x: 0, y: 1, z: 0 })) ?? home;
    particle(dim, 'spidey:force_burst', V.add(l, { x: 0, y: 1, z: 0 }));
    safe(() => e.teleport(back));
    particle(dim, 'spidey:force_burst', V.add(back, { x: 0, y: 1, z: 0 }));
  }
  if (inside.length) s.gone = 0;
  else if (!s.gone) s.gone = t;
  else if (t - s.gone > 160) {
    s.gone = 0;
    safe(() => e.remove());
  }
  return e;
}

/** After the boss is beaten (or its saga restarts): the next one is a first meeting again. */
export function clearSlot(key: string) {
  slots.delete(key);
}
