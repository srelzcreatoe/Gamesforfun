import { Dimension, Entity, EntityDamageCause, Player, system, Vector3, world } from '@minecraft/server';
import { progress } from './bus';
import { data, save } from './data';
import { giveReward, haveItem, spendItem } from './suits';
import { echoFarewell, villainIntro } from './cinema';
import { flashLine, LINE_WEB, LINE_ZAP } from './lines';
import { setVelocity } from './powers';
import { addXp } from './stats';
import {
  cmd, countItem, effect, healthOf, isSolid, line, particle, pick, rand, safe, sound, tell, title, V, valid,
} from './util';

/**
 * Saga 5 villains: five original takes on the classic film villains, each with a full move set.
 * Every move has its own cooldown, and a short "busy" gap after each move keeps them readable: big
 * attacks are telegraphed with a red ring or a wind-up sound first, so you can web-zip away.
 *
 * They are never killed: bring one down to 12% health and it is SUBDUED (nothing hurts it any
 * more). Use an Echo Cure next to it within 30 seconds and the cure sends it home to its own
 * universe. Wait too long and it gets back up with some health.
 */

export const VILLAIN_IDS = ['spidey:doc_ock', 'spidey:sandman', 'spidey:electro', 'spidey:lizard', 'spidey:goblin'];
export const VILLAIN_NAMES: Record<string, string> = {
  'spidey:doc_ock': 'Doctor Octopus', 'spidey:sandman': 'Sandman', 'spidey:electro': 'Electro',
  'spidey:lizard': 'Lizard', 'spidey:goblin': 'Green Goblin',
};
const SUBDUED = 'spidey_subdued';
/** How much harder the villains hit than the base numbers below. */
const VBUFF = 1.5;
const SUBDUE_AT = 0.12;
const SUBDUE_TICKS = 600;

// spidey:anim states (shared humanoid animations; the villains add their own on top)
const A_LEAP = 1;
const A_ROAR = 2;
const A_AIM = 3;
const A_STUN = 4;
const A_SLAM = 5;
const A_SLASH = 9;
const A_UPPER = 10;
const A_LUNGE = 11;
const A_SPIN = 12;
const A_THROW = 13;

interface VBrain {
  next: Record<string, number>;
  busyUntil: number;
  animUntil: number;
  lastHurt: number;
  phase: number;
  subduedUntil: number;
  curing: boolean;
  leaping: number;
  quipAt: number;
  orbit: number;
  storm: number;
  hover: number;
  home?: Vector3; // where the fight started: he drifts back here when nobody is around
}

const brains = new Map<string, VBrain>();

function brain(e: Entity): VBrain {
  let b = brains.get(e.id);
  if (!b) {
    const t = system.currentTick;
    b = {
      next: {}, busyUntil: t + 40, animUntil: 0, lastHurt: 0, phase: 0, subduedUntil: 0, curing: false,
      leaping: 0, quipAt: t + 200, orbit: rand(0, Math.PI * 2), storm: 0, hover: 0,
    };
    // reloaded while subdued: pick up where it was, with fresh time to use the cure
    if (safe(() => e.hasTag(SUBDUED), false)) {
      b.subduedUntil = t + SUBDUE_TICKS;
      b.animUntil = b.subduedUntil;
      if (e.typeId === 'spidey:goblin') b.phase = 2;
      safe(() => e.setProperty('spidey:anim', A_STUN));
      for (const p of allNear(e.dimension, e.location, 48)) if (!hasCure(p)) giveReward(p, 'spidey:cure_kit', 1);
    }
    b.home = safe(() => e.getDynamicProperty('spidey:home')) as Vector3 | undefined;
    brains.set(e.id, b);
  }
  return b;
}

export function forgetVillain(id: string) {
  brains.delete(id);
}

export function isVillain(e: Entity | undefined): boolean {
  return !!e && VILLAIN_IDS.includes(e.typeId);
}

// ------------------------------------------------------------------ helpers
function now() {
  return system.currentTick;
}

function nearestPlayer(e: Entity, r: number): Player | undefined {
  const ps = safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: r, excludeGameModes: ['Spectator' as never, 'Creative' as never] }), []) ?? [];
  let best: Player | undefined;
  let bd = 1e9;
  for (const p of ps) {
    const d = V.dist(p.location, e.location);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

function playersNear(dim: Dimension, at: Vector3, r: number): Player[] {
  return safe(() => dim.getPlayers({ location: at, maxDistance: r, excludeGameModes: ['Spectator' as never, 'Creative' as never] }), []) ?? [];
}

/** Everyone watching, Creative players too (story, rewards and dialogue; attacks use playersNear). */
function allNear(dim: Dimension, at: Vector3, r: number): Player[] {
  return safe(() => dim.getPlayers({ location: at, maxDistance: r, excludeGameModes: ['Spectator' as never] }), []) ?? [];
}

/** A teleport that never ends inside a wall: tries the spot, then one block up, then stays put. */
function blink(e: Entity, to: Vector3, facing: Vector3): boolean {
  for (const dy of [0, 1, 2]) {
    const ok = safe(() => e.tryTeleport(V.add(to, { x: 0, y: dy, z: 0 }), { facingLocation: facing, checkForBlocks: true }), false);
    if (ok) return true;
  }
  return false;
}

function anim(e: Entity, b: VBrain, n: number, ticks: number) {
  safe(() => e.setProperty('spidey:anim', n));
  b.animUntil = now() + ticks;
}

function setPhase(e: Entity, n: number) {
  safe(() => e.setProperty('spidey:phase', n));
}

function ready(b: VBrain, key: string): boolean {
  const t = now();
  return t >= b.busyUntil && t >= (b.next[key] ?? 0);
}

/** Starts a move: its cooldown, plus a gap before any other move. Phase 2 moves come back faster. */
export const vdebug = { on: false };

function use(b: VBrain, key: string, cd: number, busy: number) {
  const t = now();
  if (vdebug.on) console.warn(`[spidey] villain move ${key} (phase ${b.phase})`);
  b.next[key] = t + Math.round(cd * (b.phase >= 1 ? 0.75 : 1));
  b.busyUntil = t + busy;
}

function hpFrac(e: Entity): number {
  const hp = healthOf(e);
  return hp ? hp.currentValue / hp.effectiveMax : 1;
}

function heal(e: Entity, amount: number) {
  const hp = healthOf(e);
  if (hp && hp.currentValue > 0) safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount)));
}

function hurtP(p: Player, e: Entity, dmg: number) {
  safe(() => p.applyDamage(dmg * VBUFF, { cause: EntityDamageCause.entityAttack, damagingEntity: e }));
}

/** Pushes a player away from a point (and up). */
function knock(p: Player, from: Vector3, h: number, v: number) {
  const to = V.sub(p.location, from);
  const d = Math.hypot(to.x, to.z) || 1;
  setVelocity(p, { x: (to.x / d) * h, y: v, z: (to.z / d) * h });
}

function face(e: Entity, at: Vector3) {
  safe(() => e.teleport(e.location, { facingLocation: V.add(at, { x: 0, y: 1.2, z: 0 }) }));
}

function center(e: Entity): Vector3 {
  return V.add(e.location, { x: 0, y: 1.1, z: 0 });
}

/** The warning before a big hit: a red ring where it will land and a rising tone. */
function telegraph(dim: Dimension, at: Vector3, pitch = 1) {
  particle(dim, 'spidey:telegraph', V.add(at, { x: 0, y: 0.1, z: 0 }));
  sound(dim, 'spidey.sense', at, 0.8, pitch);
}

function say(e: Entity, msg: string) {
  const who = VILLAIN_NAMES[e.typeId] ?? 'Villain';
  for (const p of allNear(e.dimension, e.location, 48)) safe(() => p.sendMessage(`§c${who}:§f "${msg}"`));
}

const QUIPS: Record<string, string[]> = {
  'spidey:doc_ock': ['Every variable accounted for. Except you, and you are about to be rounded down.',
    'Four arms, one brain. You never stood a chance.', 'Stop jumping around! I am trying to do science!'],
  'spidey:sandman': ['You can\'t punch the beach, kid.', 'I just want to go home. You\'re making it hard.',
    'Every grain of me remembers how to hit back.'],
  'spidey:electro': ['I can feel every power line in this city.', 'You want a spark? I\'m the whole storm.',
    'Nobody ignores me now.'],
  'spidey:lizard': ['No more weakness. No more pain!', 'Evolution doesn\'t wait for you to catch up.',
    'Hssss... come closer.'],
  'spidey:goblin': ['Little spider, you look so tired!', 'Is it past your bedtime? Let me tuck you in!',
    'Oh, we\'re going to have SO much fun!'],
};

function quip(e: Entity, b: VBrain) {
  if (now() < b.quipAt) return;
  b.quipAt = now() + 400 + Math.floor(rand(0, 300));
  say(e, pick(QUIPS[e.typeId] ?? ['...']));
}

/** A thrown object that arcs to `to` (particles) and lands with a blast (no block damage). */
function lob(e: Entity, to: Vector3, fx: string, dmg: number, r: number, flight = 14, boom = 'spidey.heavy_impact') {
  const dim = e.dimension;
  const from = V.add(e.location, { x: 0, y: 2.2, z: 0 });
  for (let i = 1; i <= flight; i++) {
    system.runTimeout(() => {
      const k = i / flight;
      particle(dim, fx, V.add(V.lerp(from, to, k), { x: 0, y: Math.sin(k * Math.PI) * 3.5, z: 0 }));
    }, i);
  }
  telegraph(dim, to, 1.3);
  system.runTimeout(() => {
    particle(dim, 'spidey:shockwave', to);
    particle(dim, 'spidey:smoke', V.add(to, { x: 0, y: 0.5, z: 0 }));
    sound(dim, boom, to, 2, 0.7);
    for (const p of playersNear(dim, to, r)) {
      if (valid(e)) hurtP(p, e, dmg);
      knock(p, to, 0.8, 0.45);
    }
  }, flight + 2);
}

// ------------------------------------------------------------------ subdue & cure
/** Health went down: at 12% the villain gives up (subdued) and waits for the Echo Cure. */
export function onVillainHurt(e: Entity, attacker?: Entity) {
  const b = brain(e);
  b.lastHurt = now();
  if (b.subduedUntil || b.curing) return;
  const f = hpFrac(e);
  // close to the end, hits do less so one big blow can't skip the subdue (a cure needs them alive)
  if (f < 0.3) effect(e, 'resistance', 60, 2, false);
  if (f > SUBDUE_AT) {
    if (attacker?.typeId === 'minecraft:player' && Math.random() < 0.06) b.quipAt = 0;
    return;
  }
  subdue(e, b);
}

function subdue(e: Entity, b: VBrain) {
  safe(() => e.addTag(SUBDUED));
  b.subduedUntil = now() + SUBDUE_TICKS;
  b.storm = 0;
  setPhase(e, e.typeId === 'spidey:goblin' ? 2 : 0);
  anim(e, b, A_STUN, SUBDUE_TICKS);
  effect(e, 'slowness', SUBDUE_TICKS, 6, false);
  effect(e, 'weakness', SUBDUE_TICKS, 6, false);
  safe(() => e.clearVelocity());
  sound(e.dimension, 'spidey.chapter', e.location, 1.2, 0.8);
  particle(e.dimension, 'spidey:echo_burst', center(e));
  const name = VILLAIN_NAMES[e.typeId] ?? 'Villain';
  for (const p of allNear(e.dimension, e.location, 48)) {
    title(p, '§e§lSUBDUED!', `§fUse an §bEcho Cure§f on ${name}`, 70);
    tell(p, `§e${name} is down! §fHold an §bEcho Cure§f and press use within 8 blocks to send them home. ` +
      '§7(You have 30 seconds.)');
    // never stuck without a cure
    if (!hasCure(p)) {
      giveReward(p, 'spidey:cure_kit', 1);
      if (countItem(p, 'spidey:cure_kit')) tell(p, '§7An Echo Cure was added to your inventory.');
    }
    if (!countItem(p, 'spidey:cure_kit')) tell(p, `§eYour inventory is full: §fhit ${name} to use the Echo Cure from your locker.`);
  }
}

function hasCure(p: Player): boolean {
  return haveItem(p, 'spidey:cure_kit') > 0;
}

/** Hitting a subdued villain uses a cure from the locker, for players with no room to hold one. */
export function cureByHit(p: Player, e: Entity) {
  if (!isVillain(e) || !safe(() => e.hasTag(SUBDUED), false)) return;
  if (!countItem(p, 'spidey:cure_kit') && hasCure(p)) useCure(p);
}

function recover(e: Entity, b: VBrain) {
  safe(() => e.removeTag(SUBDUED));
  b.subduedUntil = 0;
  safe(() => e.removeEffect('slowness'));
  safe(() => e.removeEffect('weakness'));
  const hp = healthOf(e);
  if (hp) safe(() => hp.setCurrentValue(hp.effectiveMax * 0.35));
  anim(e, b, A_ROAR, 30);
  sound(e.dimension, 'spidey.roar', e.location, 1.5, 1.0);
  say(e, 'Not... yet!');
  for (const p of allNear(e.dimension, e.location, 48)) actionbar2(p, '§cThey got back up! §fSubdue them again.');
}

function actionbar2(p: Player, t: string) {
  safe(() => p.onScreenDisplay.setActionBar(t));
}

/** Echo Cure used: cures the nearest subdued villain within 8 blocks. */
export function useCure(p: Player): boolean {
  const near = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 8, tags: [SUBDUED] }), []) ?? [];
  const e = near.find((x) => isVillain(x));
  if (!e) {
    actionbar2(p, '§7Bring a villain down to §e12% health§7 first, then use the §bEcho Cure§7 next to them.');
    return false;
  }
  const b = brain(e);
  if (b.curing) return false;
  b.curing = true;
  cureSequence(p, e, b);
  return true;
}

function cureSequence(p: Player, e: Entity, b: VBrain) {
  const dim = e.dimension;
  const at = e.location;
  const name = VILLAIN_NAMES[e.typeId] ?? 'Villain';
  const type = e.typeId;
  sound(dim, 'spidey.cure', at, 1.5, 1);
  flashLine(dim, 30, LINE_WEB, () => (valid(p) && valid(e) ? { at: V.add(p.location, { x: 0, y: 1.3, z: 0 }), to: center(e) } : undefined), 4);
  for (let k = 0; k < 6; k++) system.runTimeout(() => valid(e) && particle(dim, 'spidey:cure_swirl', e.location), k * 8);
  system.runTimeout(() => {
    particle(dim, 'spidey:cure_beam', at);
    particle(dim, 'spidey:echo_arrive', V.add(at, { x: 0, y: 1, z: 0 }));
    sound(dim, 'spidey.rift', at, 1.2, 1.4);
    sound(dim, 'spidey.echo', at, 1.2, 0.9);
    // the cure is used up only once it has worked
    if (valid(p)) spendItem(p, 'spidey:cure_kit', 1);
    const id = safe(() => e.id);
    if (valid(e)) safe(() => e.remove());
    if (id) brains.delete(id);
    cured(type, at, dim, name);
  }, 52);
}

/** Rewards and story progress for everyone near (also used when a villain dies some other way). */
const lastCured = new Map<string, number>();
function cured(type: string, at: Vector3, dim: Dimension, name: string) {
  // the same villain can't be sent home twice (a cure and a death in the same moment)
  if (now() - (lastCured.get(type) ?? -9999) < 100) return;
  lastCured.set(type, now());
  const key = 'cure_' + type.slice(7);
  for (const p of allNear(dim, at, 64)) {
    title(p, '§b§lCURED', `§f${name} §7goes home`, 70);
    tell(p, `§b${name} is cured§f and back in their own universe. §6+3 Suit Tokens§f, §e+200 XP`);
    giveReward(p, 'spidey:suit_token', 3);
    if (type === 'spidey:electro') giveReward(p, 'spidey:electro_core', 4);
    if (type === 'spidey:goblin') giveReward(p, 'spidey:goblin_tech', 4);
    addXp(p, 200, 'Villain cured');
    const d = data(p);
    d.stats.bosses++;
    save(p);
    progress(p, key as never);
  }
  if (type === 'spidey:goblin') {
    // after the saga-complete card: the farewell with the other two Spider-Men
    system.runTimeout(() => {
      const near = allNear(dim, at, 64);
      if (!near.length) removeAllies(dim, at);
      for (const p of near) echoFarewell(p, () => removeAllies(dim, at));
    }, 70);
    system.runTimeout(() => removeAllies(dim, at), 260);
  }
}

/** A villain died without the cure (commands, the void): count it as sent home so the story goes on. */
export function onVillainDeath(type: string, at: Vector3, dim: Dimension) {
  if (!VILLAIN_IDS.includes(type)) return;
  particle(dim, 'spidey:echo_arrive', V.add(at, { x: 0, y: 1, z: 0 }));
  cured(type, at, dim, VILLAIN_NAMES[type]);
}

// ------------------------------------------------------------------ the tick
function common(e: Entity, b: VBrain): Player | undefined {
  const t = now();
  if (b.animUntil && t > b.animUntil && !b.subduedUntil) {
    safe(() => e.setProperty('spidey:anim', 0));
    b.animUntil = 0;
  }
  if (b.curing) return undefined;
  if (b.subduedUntil) {
    if (t % 10 === 0) {
      particle(e.dimension, 'spidey:echo_beam', e.location);
      const left = Math.ceil((b.subduedUntil - t) / 20);
      for (const p of allNear(e.dimension, e.location, 24)) actionbar2(p, `§e${VILLAIN_NAMES[e.typeId]} subdued §7· §bEcho Cure§f: §e${left}s`);
    }
    if (t >= b.subduedUntil) recover(e, b);
    return undefined;
  }
  const target = nearestPlayer(e, 40);
  if (target) quip(e, b);
  return target;
}

// Doctor Octopus: tentacle smash, grab and throw, rubble throws, a climb-and-dive, a spinning sweep,
// and below half health his fusion reactor drags you in.
function tickOck(e: Entity) {
  const dim = e.dimension;
  const b = brain(e);
  const target = common(e, b);
  if (!target) return;
  const t = now();
  const dist = V.dist(e.location, target.location);
  if (b.phase === 0 && hpFrac(e) < 0.5) {
    b.phase = 1;
    anim(e, b, A_ROAR, 30);
    say(e, 'It is stable! Look at it! It is STABLE!');
    sound(dim, 'spidey.electric_hum', e.location, 1.5, 0.6);
    b.busyUntil = t + 30;
    return;
  }
  // the dive at the end of a climb
  if (b.leaping && t - b.leaping > 8 && safe(() => e.isOnGround)) {
    b.leaping = 0;
    anim(e, b, A_SLAM, 14);
    particle(dim, 'spidey:shockwave', e.location);
    sound(dim, 'spidey.heavy_impact', e.location, 2, 0.6);
    cmd(e, 'camerashake add @a[r=12] 0.5 0.4 positional');
    for (const p of playersNear(dim, e.location, 5)) {
      hurtP(p, e, 9);
      knock(p, e.location, 1.0, 0.6);
    }
    return;
  }
  if (b.phase >= 1 && ready(b, 'reactor') && dist < 14) {
    use(b, 'reactor', 360, 70);
    anim(e, b, A_ROAR, 60);
    say(e, 'Feel the heat of a star!');
    for (let k = 0; k < 12; k++) {
      system.runTimeout(() => {
        if (!valid(e)) return;
        const c = V.add(e.location, { x: 0, y: 3.2, z: 0 });
        particle(dim, 'spidey:reactor', c);
        if (k % 3 === 0) sound(dim, 'spidey.electric_hum', c, 1.2, 0.5 + k * 0.05);
        for (const p of playersNear(dim, c, 12)) {
          const to = V.sub(c, p.location);
          const d = Math.max(1, V.len(to));
          setVelocity(p, { x: (to.x / d) * 0.45, y: 0.12, z: (to.z / d) * 0.45 });
          if (d < 3 && k % 3 === 0) hurtP(p, e, 3);
        }
      }, k * 5);
    }
    return;
  }
  if (dist < 7 && ready(b, 'smash')) {
    use(b, 'smash', 60, 22);
    face(e, target.location);
    anim(e, b, A_SLAM, 18);
    const spot = target.location;
    telegraph(dim, spot);
    sound(dim, 'spidey.servo', e.location, 1.2, 1);
    system.runTimeout(() => {
      if (!valid(e)) return;
      particle(dim, 'spidey:shockwave', spot);
      sound(dim, 'spidey.heavy_impact', spot, 1.6, 0.8);
      for (const p of playersNear(dim, spot, 2.6)) {
        hurtP(p, e, 9);
        knock(p, spot, 0.6, 0.7);
      }
    }, 11);
    return;
  }
  if (dist < 10 && ready(b, 'grab')) {
    use(b, 'grab', 150, 34);
    face(e, target.location);
    anim(e, b, A_AIM, 14);
    sound(dim, 'spidey.servo', e.location, 1.2, 1.3);
    flashLine(dim, 12, LINE_ZAP, () => (valid(e) && valid(target) ? { at: V.add(e.location, { x: 0, y: 2.2, z: 0 }), to: center(target) } : undefined), 2);
    for (let k = 0; k < 8; k++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        const to = V.sub(V.add(e.location, { x: 0, y: 2, z: 0 }), target.location);
        const d = Math.max(1, V.len(to));
        setVelocity(target, { x: (to.x / d) * 0.6, y: (to.y / d) * 0.4 + 0.1, z: (to.z / d) * 0.6 });
      }, k);
    }
    system.runTimeout(() => {
      if (!valid(e) || !valid(target)) return;
      anim(e, b, A_THROW, 14);
      sound(dim, 'spidey.whoosh', e.location, 1.2, 0.8);
      hurtP(target, e, 7);
      const look = e.getViewDirection();
      setVelocity(target, { x: look.x * 1.6, y: 0.75, z: look.z * 1.6 });
    }, 12);
    return;
  }
  if (dist >= 6 && dist < 22 && ready(b, 'debris')) {
    use(b, 'debris', 150, 26);
    face(e, target.location);
    anim(e, b, A_THROW, 16);
    sound(dim, 'spidey.servo', e.location, 1, 0.9);
    const lead = V.add(target.location, V.mul(safe(() => target.getVelocity(), V.zero()) ?? V.zero(), 10));
    system.runTimeout(() => valid(e) && lob(e, lead, 'spidey:smoke', 8, 2.8, 14), 6);
    return;
  }
  if (dist < 5 && ready(b, 'spin')) {
    use(b, 'spin', 220, 40);
    anim(e, b, A_SPIN, 34);
    telegraph(dim, e.location, 0.8);
    for (let k = 1; k <= 6; k++) {
      system.runTimeout(() => {
        if (!valid(e)) return;
        sound(dim, 'spidey.whoosh', e.location, 1, 0.7 + k * 0.05);
        for (const p of playersNear(dim, e.location, 4.6)) {
          hurtP(p, e, 3);
          knock(p, e.location, 0.7, 0.3);
        }
      }, 4 + k * 5);
    }
    return;
  }
  if (dist > 8 && ready(b, 'climb')) {
    use(b, 'climb', 320, 30);
    anim(e, b, A_LEAP, 30);
    sound(dim, 'spidey.servo', e.location, 1.4, 0.8);
    const to = V.sub(target.location, e.location);
    const h = Math.hypot(to.x, to.z) || 1;
    safe(() => e.applyImpulse({ x: (to.x / h) * Math.min(1.8, h / 8), y: 1.25, z: (to.z / h) * Math.min(1.8, h / 8) }));
    b.leaping = t;
    telegraph(dim, target.location, 0.9);
  }
}

// Sandman: sand hammer, an uppercut from a sand fist, a rolling sand wave, a sandstorm that blinds and
// heals him, burrowing under you, and at half health he grows to giant size.
function tickSandman(e: Entity) {
  const dim = e.dimension;
  const b = brain(e);
  const target = common(e, b);
  if (!target) {
    if (b.storm && now() > b.storm) endStorm(e, b);
    return;
  }
  const t = now();
  const dist = V.dist(e.location, target.location);
  if (b.phase === 0 && hpFrac(e) < 0.5) {
    b.phase = 1;
    setPhase(e, 2);
    anim(e, b, A_ROAR, 40);
    sound(dim, 'spidey.sand', e.location, 2, 0.5);
    sound(dim, 'spidey.roar', e.location, 1.5, 0.6);
    particle(dim, 'spidey:sand_storm', e.location);
    say(e, 'You want big? I\'ll give you big.');
    effect(e, 'resistance', 99999, 0, false);
    b.busyUntil = t + 40;
    return;
  }
  const giant = b.phase >= 1;
  if (b.storm) {
    if (t > b.storm) endStorm(e, b);
    else if (t % 10 === 0) {
      particle(dim, 'spidey:sand_storm', e.location);
      heal(e, 4);
      for (const p of playersNear(dim, e.location, 10)) {
        effect(p, 'blindness', 30, 0, false);
        if (t % 20 === 0) hurtP(p, e, 1.5);
      }
    }
  }
  if (dist < (giant ? 6 : 4.5) && ready(b, 'hammer')) {
    use(b, 'hammer', 70, 24);
    face(e, target.location);
    anim(e, b, A_SLAM, 20);
    const spot = V.add(e.location, V.mul(V.norm({ x: target.location.x - e.location.x, y: 0, z: target.location.z - e.location.z }), 2.2));
    telegraph(dim, spot, 0.8);
    sound(dim, 'spidey.sand', e.location, 1.4, 1.2);
    system.runTimeout(() => {
      if (!valid(e)) return;
      particle(dim, 'spidey:sand_burst', spot);
      particle(dim, 'spidey:shockwave', spot);
      sound(dim, 'spidey.heavy_impact', spot, 2, 0.5);
      cmd(e, 'camerashake add @a[r=10] 0.4 0.3 positional');
      for (const p of playersNear(dim, spot, giant ? 4.5 : 3.2)) {
        hurtP(p, e, giant ? 13 : 10);
        knock(p, spot, 0.9, 0.5);
      }
    }, 12);
    return;
  }
  if (dist < 3.6 && ready(b, 'upper')) {
    use(b, 'upper', 100, 16);
    face(e, target.location);
    anim(e, b, A_UPPER, 14);
    sound(dim, 'spidey.sand', e.location, 1.2, 1.4);
    system.runTimeout(() => {
      if (!valid(e) || !valid(target) || V.dist(e.location, target.location) > 4.2) return;
      hurtP(target, e, 8);
      setVelocity(target, { x: 0, y: 1.15, z: 0 });
      particle(dim, 'spidey:sand_burst', center(target));
    }, 7);
    return;
  }
  if (dist >= 5 && dist < 20 && ready(b, 'wave')) {
    use(b, 'wave', 160, 26);
    face(e, target.location);
    anim(e, b, A_LUNGE, 16);
    const from = e.location;
    const dir = V.norm({ x: target.location.x - from.x, y: 0, z: target.location.z - from.z });
    sound(dim, 'spidey.sand', from, 2, 0.8);
    const hit = new Set<string>();
    for (let k = 1; k <= 14; k++) {
      system.runTimeout(() => {
        if (!valid(e)) return;
        const at = V.add(from, V.mul(dir, k * 1.5));
        particle(dim, 'spidey:sand_burst', at);
        for (const p of playersNear(dim, at, 2.2)) {
          if (hit.has(p.id) || Math.abs(p.location.y - at.y) > 2.5) continue;
          hit.add(p.id);
          hurtP(p, e, 8);
          knock(p, from, 1.1, 0.55);
        }
      }, k);
    }
    return;
  }
  if (!b.storm && dist < 12 && ready(b, 'storm')) {
    use(b, 'storm', 420, 30);
    b.storm = t + 120;
    setPhase(e, giant ? 2 : 1);
    anim(e, b, A_ROAR, 26);
    sound(dim, 'spidey.sand', e.location, 2, 0.6);
    say(e, 'Can\'t hit what you can\'t see.');
    for (const p of playersNear(dim, e.location, 24)) actionbar2(p, '§6SANDSTORM! §fGet out of the storm (10 blocks)');
    return;
  }
  if (!giant && dist > 6 && ready(b, 'burrow')) {
    use(b, 'burrow', 280, 50);
    setPhase(e, 1);
    effect(e, 'invisibility', 34, 0, false);
    particle(dim, 'spidey:sand_burst', e.location);
    sound(dim, 'spidey.sand', e.location, 1.5, 0.7);
    system.runTimeout(() => {
      if (!valid(e) || !valid(target)) return;
      const under = target.location;
      telegraph(dim, under, 1.2);
      particle(dim, 'spidey:sand_puff', under);
      system.runTimeout(() => {
        if (!valid(e)) return;
        safe(() => e.teleport(under));
        setPhase(e, 0);
        safe(() => e.removeEffect('invisibility'));
        anim(e, b, A_UPPER, 14);
        particle(dim, 'spidey:sand_burst', under);
        sound(dim, 'spidey.heavy_impact', under, 1.5, 1.1);
        for (const p of playersNear(dim, under, 2.4)) {
          hurtP(p, e, 10);
          setVelocity(p, { x: 0, y: 1.2, z: 0 });
        }
      }, 16);
    }, 18);
  }
}

function endStorm(e: Entity, b: VBrain) {
  b.storm = 0;
  setPhase(e, b.phase >= 1 ? 2 : 0);
}

// Electro: lightning bolts, a bolt that chains between targets, a lightning dash that ends behind you,
// an overcharge blast, lightning called down from the sky, and at half health he flies.
function tickElectro(e: Entity) {
  const dim = e.dimension;
  const b = brain(e);
  const target = common(e, b);
  if (!target) return;
  const t = now();
  const dist = V.dist(e.location, target.location);
  // water shorts him out
  if (t % 20 === 0 && safe(() => e.isInWater)) {
    safe(() => e.applyDamage(6));
    particle(dim, 'spidey:electric_ring', e.location);
    sound(dim, 'spidey.zap', e.location, 1.2, 0.6);
  }
  if (b.phase === 0 && hpFrac(e) < 0.5) {
    b.phase = 1;
    anim(e, b, A_ROAR, 30);
    say(e, 'Let\'s see how you do against the WHOLE grid!');
    sound(dim, 'spidey.thunder', e.location, 2, 1);
    particle(dim, 'spidey:electric_ring', e.location);
    b.busyUntil = t + 30;
    return;
  }
  // phase 2: he hovers above the street
  if (b.phase >= 1 && t % 2 === 0) {
    const ground = safe(() => dim.getTopmostBlock({ x: Math.floor(e.location.x), z: Math.floor(e.location.z) }, Math.floor(e.location.y) + 1));
    const want = (ground ? ground.location.y + 1 : e.location.y) + 3.2 + Math.sin(t * 0.08) * 0.4;
    if (e.location.y < want) safe(() => e.applyImpulse({ x: 0, y: Math.min(0.12, (want - e.location.y) * 0.08), z: 0 }));
    effect(e, 'slow_falling', 30, 0, false);
    if (t % 6 === 0) particle(dim, 'spidey:electric', V.add(e.location, { x: 0, y: -0.2, z: 0 }));
  }
  const hand = () => V.add(e.location, { x: 0, y: 1.6, z: 0 });
  if (dist < 26 && ready(b, 'bolt')) {
    use(b, 'bolt', 40, 14);
    face(e, target.location);
    anim(e, b, A_AIM, 12);
    particle(dim, 'spidey:electric', hand());
    sound(dim, 'spidey.electric_hum', e.location, 0.8, 1.6);
    system.runTimeout(() => {
      if (!valid(e) || !valid(target)) return;
      flashLine(dim, 5, LINE_ZAP, () => (valid(e) && valid(target) ? { at: hand(), to: center(target) } : undefined), 1);
      sound(dim, 'spidey.zap', target.location, 1.2, 1);
      particle(dim, 'spidey:electric', center(target));
      hurtP(target, e, 6);
      effect(target, 'slowness', 20, 1, false);
    }, 7);
    return;
  }
  if (dist < 18 && ready(b, 'chain')) {
    use(b, 'chain', 150, 24);
    face(e, target.location);
    anim(e, b, A_AIM, 16);
    sound(dim, 'spidey.electric_hum', e.location, 1, 1.2);
    const hits = playersNear(dim, target.location, 10).slice(0, 3);
    if (hits.length === 1) hits.push(hits[0]);
    hits.forEach((p, k) => {
      system.runTimeout(() => {
        if (!valid(e) || !valid(p)) return;
        const from = k === 0 ? hand() : center(hits[k - 1]);
        flashLine(dim, 5, LINE_ZAP, () => ({ at: from, to: center(p) }), 1);
        sound(dim, 'spidey.zap', p.location, 1, 1.2 + k * 0.1);
        hurtP(p, e, 5);
      }, 8 + k * 5);
    });
    return;
  }
  if (dist > 5 && dist < 20 && ready(b, 'dash')) {
    use(b, 'dash', 170, 20);
    const from = e.location;
    const behind = V.add(target.location, V.mul(V.norm({ x: target.location.x - from.x, y: 0, z: target.location.z - from.z }), 2.2));
    line(dim, 'spidey:electric', V.add(from, { x: 0, y: 1, z: 0 }), V.add(behind, { x: 0, y: 1, z: 0 }), 0.8, 30);
    sound(dim, 'spidey.thunder', from, 1, 1.6);
    if (!blink(e, behind, target.location)) blink(e, V.lerp(from, target.location, 0.8), target.location);
    system.runTimeout(() => {
      if (!valid(e) || !valid(target) || V.dist(e.location, target.location) > 3.5) return;
      anim(e, b, A_SLASH, 8);
      hurtP(target, e, 7);
      knock(target, e.location, 0.8, 0.4);
      particle(dim, 'spidey:electric', center(target));
    }, 5);
    return;
  }
  if (dist < 7 && ready(b, 'ring')) {
    use(b, 'ring', 220, 34);
    anim(e, b, A_ROAR, 24);
    telegraph(dim, e.location, 1.5);
    sound(dim, 'spidey.electric_hum', e.location, 1.6, 0.8);
    system.runTimeout(() => {
      if (!valid(e)) return;
      particle(dim, 'spidey:electric_ring', e.location);
      sound(dim, 'spidey.thunder', e.location, 1.6, 1.2);
      for (const p of playersNear(dim, e.location, 6.5)) {
        hurtP(p, e, 10);
        knock(p, e.location, 1.2, 0.5);
      }
    }, 20);
    return;
  }
  if (dist < 24 && ready(b, 'storm')) {
    use(b, 'storm', 300, 40);
    anim(e, b, A_ROAR, 30);
    say(e, 'Look up!');
    const spots = [target.location, V.add(target.location, { x: rand(-3, 3), y: 0, z: rand(-3, 3) }),
      V.add(target.location, { x: rand(-4, 4), y: 0, z: rand(-4, 4) })];
    spots.forEach((s, k) => {
      system.runTimeout(() => valid(e) && telegraph(dim, s, 1.6), k * 4);
      system.runTimeout(() => {
        if (!valid(e)) return;
        line(dim, 'spidey:electric', V.add(s, { x: 0, y: 14, z: 0 }), s, 0.7, 24);
        particle(dim, 'spidey:electric_ring', s);
        sound(dim, 'spidey.thunder', s, 2, 1);
        for (const p of playersNear(dim, s, 2.3)) hurtP(p, e, 9);
      }, 26 + k * 4);
    });
  }
}

// Lizard: a three-hit claw combo, a sweeping tail whip, a pounce, a roar that weakens you, and he
// regenerates whenever you leave him alone. Below half health: a frenzy (faster everything).
function tickLizard(e: Entity) {
  const dim = e.dimension;
  const b = brain(e);
  const target = common(e, b);
  if (!target) return;
  const t = now();
  const dist = V.dist(e.location, target.location);
  if (t - b.lastHurt > 80 && t % 20 === 0 && hpFrac(e) < 1) {
    heal(e, 6);
    particle(dim, 'spidey:lizard_goo', center(e));
  }
  if (b.phase === 0 && hpFrac(e) < 0.5) {
    b.phase = 1;
    anim(e, b, A_ROAR, 30);
    sound(dim, 'spidey.hiss', e.location, 2, 0.7);
    effect(e, 'speed', 99999, 1, false);
    say(e, 'Hssss... I am the next step!');
    b.busyUntil = t + 30;
    return;
  }
  if (b.leaping && t - b.leaping > 6 && safe(() => e.isOnGround)) {
    b.leaping = 0;
    anim(e, b, A_SLAM, 10);
    particle(dim, 'spidey:shockwave', e.location);
    for (const p of playersNear(dim, e.location, 3)) {
      hurtP(p, e, 9);
      knock(p, e.location, 0.5, 0.3);
      effect(p, 'slowness', 30, 2, false);
    }
    return;
  }
  if (dist < 3.8 && ready(b, 'claws')) {
    use(b, 'claws', 50, 26);
    for (let k = 0; k < 3; k++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        face(e, target.location);
        anim(e, b, k === 2 ? A_UPPER : A_SLASH, 6);
        sound(dim, 'spidey.slash', e.location, 1, 0.8 + k * 0.1);
        if (V.dist(e.location, target.location) < 4) {
          hurtP(target, e, 5);
          particle(dim, 'spidey:claw_slash', center(target));
          if (k === 2) knock(target, e.location, 0.7, 0.5);
        }
      }, k * 7);
    }
    return;
  }
  if (dist < 5.5 && ready(b, 'tail')) {
    use(b, 'tail', 120, 22);
    anim(e, b, A_SPIN, 18);
    telegraph(dim, e.location, 0.7);
    sound(dim, 'spidey.whoosh', e.location, 1.4, 0.6);
    system.runTimeout(() => {
      if (!valid(e)) return;
      for (const p of playersNear(dim, e.location, 5.2)) {
        hurtP(p, e, 8);
        knock(p, e.location, 1.4, 0.45);
      }
    }, 9);
    return;
  }
  if (dist >= 5 && dist < 16 && ready(b, 'pounce')) {
    use(b, 'pounce', 140, 24);
    face(e, target.location);
    anim(e, b, A_LEAP, 20);
    sound(dim, 'spidey.hiss', e.location, 1.4, 1.2);
    const to = V.sub(target.location, e.location);
    const h = Math.hypot(to.x, to.z) || 1;
    safe(() => e.applyImpulse({ x: (to.x / h) * Math.min(1.7, h / 7), y: 0.7, z: (to.z / h) * Math.min(1.7, h / 7) }));
    b.leaping = t;
    return;
  }
  if (dist < 12 && ready(b, 'roar')) {
    use(b, 'roar', 280, 30);
    anim(e, b, A_ROAR, 28);
    sound(dim, 'spidey.hiss', e.location, 2, 0.5);
    sound(dim, 'spidey.roar', e.location, 1.5, 0.8);
    for (const p of playersNear(dim, e.location, 11)) {
      effect(p, 'slowness', 80, 1, false);
      effect(p, 'weakness', 80, 0, false);
      safe(() => p.camera.fade({ fadeColor: { red: 0.1, green: 0.3, blue: 0.05 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.05, fadeOutTime: 0.4 } }));
    }
  }
}

// Green Goblin: flies on his glider (pumpkin bombs, razor bats, glider rams), and once the glider is
// wrecked (below 45%) he brawls on foot with shock gauntlets and leaps, still throwing bombs.
function tickGoblin(e: Entity) {
  const dim = e.dimension;
  const b = brain(e);
  const target = common(e, b);
  if (!target) return;
  const t = now();
  const dist = V.dist(e.location, target.location);
  if (b.phase === 0 && hpFrac(e) < 0.45) {
    b.phase = 2;
    setPhase(e, 2);
    anim(e, b, A_ROAR, 30);
    particle(dim, 'spidey:shockwave', e.location);
    particle(dim, 'spidey:smoke', e.location);
    sound(dim, 'spidey.shatter', e.location, 2, 0.8);
    sound(dim, 'spidey.cackle', e.location, 2, 0.9);
    say(e, 'My glider! Oh, you\'ll pay for that. In pieces!');
    effect(e, 'speed', 99999, 1, false);
    b.busyUntil = t + 30;
    return;
  }
  const flying = b.phase === 0;
  if (dist < 22 && ready(b, 'pumpkin')) {
    use(b, 'pumpkin', flying ? 50 : 70, 14);
    face(e, target.location);
    anim(e, b, A_THROW, 12);
    if (Math.random() < 0.3) sound(dim, 'spidey.cackle', e.location, 1.6, 1.1);
    const lead = V.add(target.location, V.mul(safe(() => target.getVelocity(), V.zero()) ?? V.zero(), 8));
    system.runTimeout(() => {
      if (!valid(e)) return;
      lob(e, lead, 'spidey:pumpkin', 7, 3.2, 12);
      system.runTimeout(() => particle(dim, 'spidey:pumpkin_flash', V.add(lead, { x: 0, y: 0.5, z: 0 })), 14);
    }, 5);
    return;
  }
  if (dist < 20 && ready(b, 'bats')) {
    use(b, 'bats', 170, 20);
    anim(e, b, A_THROW, 14);
    sound(dim, 'spidey.cackle', e.location, 1.4, 1.3);
    for (let n = 0; n < 5; n++) {
      const off = { x: rand(-1.5, 1.5), y: rand(-0.5, 1), z: rand(-1.5, 1.5) };
      const from = V.add(e.location, { x: 0, y: 1.6, z: 0 });
      const hit = { done: false };
      for (let k = 1; k <= 16; k++) {
        system.runTimeout(() => {
          if (!valid(target) || hit.done) return;
          const to = V.add(center(target), off);
          const at = V.lerp(from, to, k / 16);
          particle(dim, 'spidey:razor_bat', at);
          if (V.dist(at, center(target)) < 1.6) {
            hit.done = true;
            if (valid(e)) hurtP(target, e, 2.5);
            effect(target, 'wither', 30, 0, false);
            sound(dim, 'spidey.slash', at, 0.8, 1.6);
          }
        }, n * 3 + k);
      }
    }
    return;
  }
  if (flying && dist > 4 && dist < 22 && ready(b, 'ram')) {
    use(b, 'ram', 200, 30);
    const from = e.location;
    const end = V.add(target.location, { x: 0, y: 0.5, z: 0 });
    telegraph(dim, target.location, 1.2);
    line(dim, 'spidey:goblin_jet', from, end, 1.2, 20);
    sound(dim, 'spidey.glider_jet', from, 2, 1.1);
    b.hover = t + 26;
    for (let k = 1; k <= 12; k++) {
      system.runTimeout(() => {
        if (!valid(e)) return;
        const at = V.lerp(from, end, k / 12);
        safe(() => e.teleport(at, { facingLocation: end }));
        particle(dim, 'spidey:goblin_jet', at);
        if (k === 12) {
          for (const p of playersNear(dim, at, 2.4)) {
            hurtP(p, e, 10);
            knock(p, from, 1.3, 0.6);
          }
        }
      }, 8 + k);
    }
    return;
  }
  if (dist < 4 && ready(b, 'shock')) {
    use(b, 'shock', flying ? 120 : 80, 16);
    face(e, target.location);
    anim(e, b, A_SLASH, 10);
    sound(dim, 'spidey.zap', e.location, 1.2, 0.8);
    system.runTimeout(() => {
      if (!valid(e) || !valid(target) || V.dist(e.location, target.location) > 4.5) return;
      flashLine(dim, 4, LINE_ZAP, () => (valid(e) && valid(target) ? { at: V.add(e.location, { x: 0, y: 1.2, z: 0 }), to: center(target) } : undefined), 1);
      hurtP(target, e, 6);
      effect(target, 'slowness', 25, 4, false);
      particle(dim, 'spidey:electric', center(target));
    }, 5);
    return;
  }
  if (!flying && dist < 3.5 && ready(b, 'combo')) {
    use(b, 'combo', 60, 22);
    for (let k = 0; k < 3; k++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        face(e, target.location);
        anim(e, b, k === 2 ? A_UPPER : A_SLASH, 6);
        sound(dim, 'spidey.punch', e.location, 1, 0.8 + k * 0.1);
        if (V.dist(e.location, target.location) < 3.8) {
          hurtP(target, e, k === 2 ? 7 : 4);
          if (k === 2) knock(target, e.location, 0.8, 0.6);
        }
      }, k * 7);
    }
    return;
  }
  if (!flying && dist > 6 && dist < 16 && ready(b, 'leap')) {
    use(b, 'leap', 160, 22);
    anim(e, b, A_LEAP, 20);
    sound(dim, 'spidey.cackle', e.location, 1.2, 1.4);
    const to = V.sub(target.location, e.location);
    const h = Math.hypot(to.x, to.z) || 1;
    safe(() => e.applyImpulse({ x: (to.x / h) * Math.min(1.6, h / 7), y: 0.8, z: (to.z / h) * Math.min(1.6, h / 7) }));
  }
}

/** Goblin flight: every tick he circles above the target on the glider (unless he is ramming). */
function flyGoblin(e: Entity) {
  const b = brain(e);
  if (b.phase !== 0 || b.subduedUntil || b.curing || now() < b.hover) return;
  const target = nearestPlayer(e, 48);
  const t = now();
  b.home ??= e.location;
  // nobody to chase: he glides back and circles low over the roof where the fight began
  const base = target ? target.location : b.home;
  b.orbit += 0.025;
  const ground = safe(() => e.dimension.getTopmostBlock({ x: Math.floor(base.x), z: Math.floor(base.z) }, Math.floor(base.y) + 10));
  const floorY = ground ? ground.location.y + 1 : base.y;
  const want = {
    x: base.x + Math.cos(b.orbit) * 9,
    y: Math.min(Math.max(floorY, base.y), base.y + 14) + (target ? 6 : 4) + Math.sin(t * 0.07) * 0.8,
    z: base.z + Math.sin(b.orbit) * 9,
  };
  const to = V.sub(want, e.location);
  const d = V.len(to);
  const step = d > 0.05 ? V.mul(to, Math.min(1, 0.55 / d)) : V.zero();
  const next = V.add(e.location, step);
  const look = target ? V.add(target.location, { x: 0, y: 1, z: 0 }) : V.add(next, step);
  // slide over walls and ledges instead of flying into them
  const solid = isSolid(e.dimension, V.add(next, { x: 0, y: 0.5, z: 0 }));
  const to2 = solid ? V.add(e.location, { x: 0, y: 0.55, z: 0 }) : next;
  safe(() => e.teleport(to2, { facingLocation: look }));
  if (t % 3 === 0) particle(e.dimension, 'spidey:goblin_jet', V.add(next, { x: 0, y: -0.2, z: 0 }));
  if (t % 40 === 0) sound(e.dimension, 'spidey.glider_jet', next, 0.7, 1.0);
}

const TICK: Record<string, (e: Entity) => void> = {
  'spidey:doc_ock': tickOck, 'spidey:sandman': tickSandman, 'spidey:electro': tickElectro,
  'spidey:lizard': tickLizard, 'spidey:goblin': tickGoblin,
};

/** The villains and the allied Spider-Men only live in the overworld (the saga 5 sites). */
export function tickVillains() {
  const dim = world.getDimension('overworld');
  const t = now();
  for (const type of VILLAIN_IDS) {
    for (const e of safe(() => dim.getEntities({ type }), []) ?? []) {
      try {
        if (type === 'spidey:goblin') flyGoblin(e);
        if (t % 2 === 0) TICK[type](e);
      } catch (err) {
        console.warn(`[spidey] ${type} brain error: ${err}`);
      }
    }
  }
  if (t % 4 === 0) tickAllies(dim);
}

// ------------------------------------------------------------------ allied Spider-Men
export const ALLY_NAMES = ['§cSpider-Man §7(Earth-96283)', '§cSpider-Man §7(Earth-120703)'];
const ALLY_LINES = [
  ['Hey. Nice suit. I make my own webs, by the way.', 'Okay, Goblin. Let\'s finish this, the right way.'],
  ['Breathe. I still get nervous too, and I\'ve been doing this for years.', 'Remember: we cure them. We don\'t kill them.'],
];
const allyNext = new Map<string, number>();
const allyWanted = new Map<string, number>(); // last tick somebody nearby was still on the finale
/** story.ts says who is on the finale (avoids an import cycle). */
let onFinale: (p: Player) => boolean = () => false;
export function setFinaleCheck(fn: (p: Player) => boolean) {
  onFinale = fn;
}

export function spawnAllies(p: Player, at: Vector3) {
  for (let v = 0; v < 2; v++) {
    const pos = V.add(at, { x: v ? 2 : -2, y: 0, z: 1.5 });
    const e = safe(() => p.dimension.spawnEntity('spidey:echo_spider', pos));
    if (!e) continue;
    safe(() => e.setProperty('spidey:variant', v));
    safe(() => (e.nameTag = ALLY_NAMES[v]));
    particle(p.dimension, 'spidey:echo_arrive', V.add(pos, { x: 0, y: 1, z: 0 }));
    sound(p.dimension, 'spidey.rift', pos, 1, 1.5);
    system.runTimeout(() => valid(e) && safe(() => p.sendMessage(`${ALLY_NAMES[v]}§f: "${ALLY_LINES[v][0]}"`)), 30 + v * 40);
  }
}

export function removeAllies(dim: Dimension, at: Vector3) {
  for (const e of safe(() => dim.getEntities({ type: 'spidey:echo_spider', location: at, maxDistance: 96 }), []) ?? []) {
    particle(dim, 'spidey:echo_arrive', V.add(e.location, { x: 0, y: 1, z: 0 }));
    safe(() => e.remove());
  }
}

function tickAllies(dim: Dimension) {
  const t = now();
  // the two Spider-Men come back if they were lost (you died, or the game was reloaded mid-fight)
  if (t % 100 === 0) {
    for (const g of safe(() => dim.getEntities({ type: 'spidey:goblin' }), []) ?? []) {
      const b = brain(g);
      if (t < b.hover + 60 || b.curing) continue;
      const p = allNear(dim, g.location, 60).find((x) => onFinale(x));
      if (!p) continue;
      const have = safe(() => dim.getEntities({ type: 'spidey:echo_spider', location: p.location, maxDistance: 96 }).length, 1) ?? 1;
      if (!have) spawnAllies(p, p.location);
    }
  }
  for (const e of safe(() => dim.getEntities({ type: 'spidey:echo_spider' }), []) ?? []) {
    const v = (safe(() => e.getProperty('spidey:variant')) as number | undefined) ?? 0;
    if (v < 2 && t % 20 === 0) {
      // finale skipped or abandoned: they go home instead of following you around forever
      if (allNear(dim, e.location, 96).some((x) => onFinale(x)) || !allyWanted.has(e.id)) allyWanted.set(e.id, t);
      else if (t - (allyWanted.get(e.id) ?? t) > 400) {
        particle(dim, 'spidey:echo_arrive', V.add(e.location, { x: 0, y: 1, z: 0 }));
        allyWanted.delete(e.id);
        safe(() => e.remove());
        continue;
      }
    }
    const p = (safe(() => dim.getPlayers({ location: e.location, maxDistance: 96, closest: 1, excludeGameModes: ['Spectator' as never] }), []) ?? [])[0];
    if (!p) {
      safe(() => e.remove());
      continue;
    }
    // keep up with the hero
    if (V.dist(e.location, p.location) > 18) {
      const to = V.add(p.location, { x: rand(-2, 2), y: 0.5, z: rand(-2, 2) });
      line(dim, 'spidey:web_burst', e.location, to, 3, 6);
      safe(() => e.teleport(to));
    }
    // web shots at the nearest villain
    if ((allyNext.get(e.id) ?? 0) > t) continue;
    const foes = (safe(() => dim.getEntities({ location: e.location, maxDistance: 20, families: ['spidey_villain'] }), []) ?? [])
      .filter((x) => !x.hasTag(SUBDUED));
    const f = foes[0];
    if (!f) continue;
    allyNext.set(e.id, t + 30 + Math.floor(rand(0, 20)));
    safe(() => e.teleport(e.location, { facingLocation: center(f) }));
    safe(() => e.setProperty('spidey:anim', A_AIM));
    system.runTimeout(() => valid(e) && safe(() => e.setProperty('spidey:anim', 0)), 10);
    flashLine(dim, 6, LINE_WEB, () => (valid(e) && valid(f) ? { at: V.add(e.location, { x: 0, y: 1.3, z: 0 }), to: center(f) } : undefined), 2);
    sound(dim, 'spidey.thwip', e.location, 0.8, 1.1);
    safe(() => f.applyDamage(5, { cause: EntityDamageCause.entityAttack, damagingEntity: e }));
    effect(f, 'slowness', 30, 1, false);
  }
}

/** The finale's second line from each ally (when the Goblin goes down to the ground). */
export function allyCheer(dim: Dimension, at: Vector3) {
  for (const e of safe(() => dim.getEntities({ type: 'spidey:echo_spider', location: at, maxDistance: 64 }), []) ?? []) {
    const v = (safe(() => e.getProperty('spidey:variant')) as number | undefined) ?? 0;
    if (!ALLY_LINES[v]) continue;
    for (const p of allNear(dim, at, 64)) safe(() => p.sendMessage(`${ALLY_NAMES[v]}§f: "${ALLY_LINES[v][1]}"`));
  }
}

// ------------------------------------------------------------------ entrances
const ENTRANCE: Record<string, string> = {
  'spidey:doc_ock': 'You\'re not from around here. Neither am I. Shall we?',
  'spidey:sandman': 'I don\'t want to fight you, kid. But I will.',
  'spidey:electro': 'Hey, Spider-Man. Remember me? No? You will.',
  'spidey:lizard': 'You can\'t cure what isn\'t broken, Peter!',
  'spidey:goblin': 'There you are! Two more spiders came to watch you lose!',
};

/** A saga 5 villain arrives at their site: rift flash, an entrance cutscene, then the fight. */
export function spawnVillainFor(p: Player, type: string, at: Vector3, place: string) {
  const dim = p.dimension;
  let e: Entity;
  try {
    e = dim.spawnEntity(type, at);
  } catch (err) {
    console.warn(`[spidey] could not spawn ${type} at ${Math.floor(at.x)} ${Math.floor(at.y)} ${Math.floor(at.z)}: ${err}`);
    return;
  }
  safe(() => e.addTag('spidey_story'));
  particle(dim, 'spidey:echo_arrive', V.add(at, { x: 0, y: 1, z: 0 }));
  particle(dim, 'spidey:shockwave', at);
  sound(dim, 'spidey.rift', at, 1.6, 0.8);
  const b = brain(e);
  // nobody attacks during the entrance
  b.busyUntil = now() + 146;
  b.quipAt = now() + 600;
  b.hover = now() + 140;
  b.home = at;
  safe(() => e.setDynamicProperty('spidey:home', at));
  effect(e, 'slowness', 140, 255, false);
  effect(e, 'weakness', 140, 9, false);
  safe(() => e.teleport(at, { facingLocation: V.add(p.location, { x: 0, y: 1.6, z: 0 }) }));
  system.runTimeout(() => valid(e) && anim(e, b, A_ROAR, 40), 66);
  const name = VILLAIN_NAMES[type] ?? 'Villain';
  const line = ENTRANCE[type] ?? '...';
  const start = () => {
    if (type === 'spidey:goblin' && valid(p)) spawnAllies(p, p.location);
    for (const q of allNear(dim, at, 64)) {
      safe(() => q.sendMessage(`§c${name}:§f "${line}"`));
      if (q.id !== p.id) title(q, `§c§l${name.toUpperCase()}`, `§7${place}`, 60);
    }
    for (const q of allNear(dim, at, 64)) {
      tell(q, '§7Bring them down to §e12% health§7, then use an §bEcho Cure§7 next to them to send them home.');
    }
  };
  villainIntro(p, e, name, place, line, start);
}
