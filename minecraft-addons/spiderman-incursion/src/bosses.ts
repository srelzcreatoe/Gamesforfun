import { Dimension, Entity, EntityDamageCause, Player, system, Vector3, world } from '@minecraft/server';
import { data } from './data';
import { BATTLE_DIM, CITY_DIM } from './dims';
import { forgetHench, tickHench } from './enemies';
import { setVelocity, state } from './powers';
import { worn } from './suits';
import {
  effect, healthOf, line, particle, pick, rand, safe, sound, tell, V, valid,
} from './util';

interface Brain {
  next: Record<string, number>;
  lastHurt: number;
  phase: number;
  animUntil: number;
  leaping: number;
  quipAt: number;
  combo: number;
  comboAt: number;
  lunging: number;
  surged: boolean;
  snack: number;
  snacked: boolean;
  dance: number;
  /** no new move starts before this tick (the current one is still playing out) */
  busy: number;
  /** Wolverine's counter stance */
  guardUntil: number;
  /** Venom's devour grab: until when, on whom, and how many hits you've landed to break out */
  grab: number;
  grabId: string;
  grabHits: number;
}

const brains = new Map<string, Brain>();

function brain(e: Entity): Brain {
  let b = brains.get(e.id);
  if (!b) {
    const t = system.currentTick;
    b = { next: { leap: t + 80, gun: t + 60, blink: t + 200, pull: t + 100, roar: t + 40, spawn: t + 60, pulse: t + 80,
      combo: t + 20, lunge: t + 50, nade: t + 140, dance: t + 300,
      toss: t + 60, counter: t + 140, charge: t + 90, dive: t + 170,
      snipe: t + 120, dash: t + 70, smoke: t + 190, spinshot: t + 150, sticky: t + 210,
      spikes: t + 60, pounce: t + 100, shriek: t + 220, devour: t + 160 },
      lastHurt: 0, phase: 0, animUntil: 0, leaping: 0, quipAt: t + 300, combo: 0, comboAt: 0, lunging: 0,
      surged: false, snack: 0, snacked: false, dance: 0, busy: 0, guardUntil: 0, grab: 0, grabId: '', grabHits: 0 };
    brains.set(e.id, b);
  }
  return b;
}

export function forgetBrain(id: string) {
  brains.delete(id);
  forgetHench(id);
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

function anim(e: Entity, b: Brain, n: number, ticks: number) {
  safe(() => e.setProperty('spidey:anim', n));
  b.animUntil = system.currentTick + ticks;
}

function stunned(e: Entity): boolean {
  const until = safe(() => e.getDynamicProperty('spidey:stun')) as number | undefined;
  return !!until && until > system.currentTick;
}

function heal(e: Entity, amount: number) {
  const hp = healthOf(e);
  if (hp && hp.currentValue > 0 && hp.currentValue < hp.effectiveMax) {
    safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount)));
  }
}

function hpFrac(e: Entity): number {
  const hp = healthOf(e);
  return hp ? hp.currentValue / hp.effectiveMax : 1;
}

function leap(e: Entity, b: Brain, target: Vector3, power = 1) {
  const to = V.sub(target, e.location);
  const h = Math.hypot(to.x, to.z) || 1;
  const sp = Math.min(1.6, h / 9) * power;
  safe(() => e.applyImpulse({ x: to.x / h * sp, y: 0.75 * power, z: to.z / h * sp }));
  anim(e, b, 1, 30);
  b.leaping = system.currentTick;
}

function slam(e: Entity, b: Brain, dmg: number, r: number) {
  anim(e, b, 5, 10);
  particle(e.dimension, 'spidey:shockwave', e.location);
  sound(e.dimension, 'spidey.rumble', e.location, 1, 1.2);
  for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: r }), []) ?? []) {
    safe(() => p.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: e }));
    const away = V.norm(V.sub(p.location, e.location));
    setVelocity(p, { x: away.x * 0.9, y: 0.5, z: away.z * 0.9 });
  }
}

/** What a boss has to say: it changes as the fight turns, and with the suit in front of it. */
interface Chatter {
  fresh: string[];                 // above two thirds of its health
  worn: string[];                  // the middle of the fight
  hurt: string[];                  // below a third
  suit?: Record<string, string[]>; // about what you are wearing
}

const DEADPOOL_QUIPS: Chatter = {
  fresh: [
    'Hello, person holding the phone! Yes, you. Sit up straight.',
    'Swinging? Show-off. I have a teleporter belt. It\'s cheating. I love it.',
    'I wrote this fight myself. In crayon. You\'re welcome.',
    'Quick question before the stabbing: do you do birthday parties?',
    'Everything here is cubes. I\'m cubes. Do NOT think about it too long.',
    'Nothing personal, kid. Somebody has to lose an Earth and I just did my laundry on mine.',
  ],
  worn: [
    'Ow! Okay! The spider bites!',
    'I\'m not losing, I\'m building suspense.',
    'You hit like someone who spent their stat points. RESPECT.',
    'If you web my mouth shut I\'ll just narrate in my head. LOUDER.',
    'Hang on, is that a boss health bar up there? Is that MINE? Why is it going DOWN?',
  ],
  hurt: [
    'Plot twist: I\'ve grown fond of my organs.',
    'My big hairy friend is going to be SO smug about this.',
    'You know there\'s a second boss, right? He\'s grumpier. And he smells like wet dog.',
    'Fine! Take the Earth! Mine had bad reviews anyway!',
  ],
  suit: {
    black: ['Ooh, the goth phase. We\'ve all had one.', 'Your outfit just licked its lips. Did anyone else see that?'],
    homemade: ['Did your aunt knit that? It\'s adorable. I\'m still going to stab it.'],
    cosmic: ['You brought the entire galaxy to a sword fight. Overdressed.'],
    doombreaker: ['Metal AND a cape budget? Who is your tailor, a dictator?'],
  },
};
const WOLVERINE_QUIPS: Chatter = {
  fresh: [
    'Hold still, bub.', 'Kid put down the mouth. Now you get me.',
    'I\'ve buried more teams than you\'ve had birthdays.', 'You got ten seconds to swing home. Nine.',
    'Quit bouncin\'. You\'re makin\' me dizzy.',
  ],
  worn: [
    'Not bad. Not good. Not bad.', 'That one\'s already healed. Got another?',
    'You fight like you got somethin\' to lose. Good. So do I.', 'Webs. In my hair. You\'re gonna regret that.',
  ],
  hurt: [
    'I ain\'t doin\' this because I hate you, kid. There\'s people on my side too.',
    'Everybody I know is on that other Earth. You get that? EVERYBODY.',
    'Bones don\'t break. Rest of me\'s startin\' to complain.', 'Finish it or get outta my way.',
  ],
  suit: {
    black: ['That thing on you stinks. Take it off before it takes you.', 'I can smell two heartbeats. Only one of \'em\'s yours.'],
    doombreaker: ['I know that metal. Never liked the guy who wore it.'],
  },
};
const VENOM_QUIPS: Chatter = {
  fresh: ['WE REMEMBER YOUR HEARTBEAT.', 'WE KNOW EVERY PLACE YOU HIDE, SPIDER.', 'YOU THREW US AWAY.'],
  worn: ['YES. FIGHT. IT MAKES YOU TASTE BETTER.', 'YOU WERE NOTHING WITHOUT US.', 'WE WERE PERFECT TOGETHER.'],
  hurt: ['YOU CANNOT KILL A HUNGER!', 'NO MORE BELLS. NO MORE FIRE. ONLY US!', 'COME BACK TO US!'],
  suit: {
    black: ['OUR CHILD IS WEARING YOU.', 'IT WHISPERS TO US. IT TELLS US YOU ARE AFRAID.'],
    antivenom: ['THE WHITE ONE BURNS. TAKE IT OFF!'],
  },
};

function quip(e: Entity, b: Brain, lines: Chatter, who: string, target?: Player) {
  if (system.currentTick < b.quipAt) return;
  b.quipAt = system.currentTick + 400 + Math.floor(rand(0, 300));
  const left = hpFrac(e);
  let set = left > 0.66 ? lines.fresh : left > 0.33 ? lines.worn : lines.hurt;
  if (lines.suit && target && Math.random() < 0.3) {
    const suit = worn(target).full;
    set = (suit && lines.suit[suit]) ?? set;
  }
  const msg = `${who}§f "${pick(set)}"`;
  for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
    safe(() => p.sendMessage(msg));
  }
  if (e.typeId === 'spidey:deadpool') anim(e, b, 7, 30);
}

// ------------------------------------------------------------------ shared fighting moves
// spidey:anim states (see the humanoid animations in tools/build_packs.py)
// 1 leap, 3 aim, 4 stunned and 5 slam are set by leap(), slam() and the Venom/bell code
const A_ROAR = 2;
const A_GUARD = 6;
const A_TAUNT = 7;
const A_SLASH = 9;
const A_UPPER = 10;
const A_LUNGE = 11;
const A_SPIN = 12;
const A_THROW = 13;
const A_GUNS = 14;
const A_DANCE = 15;

/** The two Incursion guardians hit this much harder than the base numbers below. */
const BUFF = 1.6;

/**
 * A guardian arriving for the fight (see the arena in incursion.ts): Wolverine is dropped from the
 * rooftops and lands with a slam, Deadpool takes a bow. Both get a moment before they attack.
 */
/**
 * Keeps a boss still and harmless for `ticks` (while an entrance cutscene plays): no moves start,
 * it can't walk, and its punches do nothing.
 */
export function holdBoss(e: Entity, ticks: number) {
  const b = brain(e);
  const t = system.currentTick;
  b.busy = Math.max(b.busy, t + ticks);
  for (const k of Object.keys(b.next)) b.next[k] = Math.max(b.next[k], t + ticks);
  effect(e, 'slowness', ticks, 255, false);
  effect(e, 'weakness', ticks, 9, false);
}

export function bossEntrance(e: Entity) {
  const b = brain(e);
  const t = system.currentTick;
  for (const k of Object.keys(b.next)) b.next[k] = Math.max(b.next[k], t + 50);
  if (e.typeId === 'spidey:wolverine') {
    b.leaping = t;
    anim(e, b, 1, 40);
  } else {
    anim(e, b, A_TAUNT, 40);
  }
}

function say(e: Entity, who: string, msg: string) {
  for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
    safe(() => p.sendMessage(`${who}§f "${msg}"`));
  }
}

/** Turn toward the target and step in a little (keeps a combo connected). */
function pressOn(e: Entity, target: Player, push = 0.12) {
  const to = V.sub(target.location, e.location);
  const h = Math.hypot(to.x, to.z) || 1;
  safe(() => e.teleport(e.location, { facingLocation: V.add(target.location, { x: 0, y: 1.2, z: 0 }) }));
  if (h > 1.6) safe(() => e.applyImpulse({ x: to.x / h * push, y: 0, z: to.z / h * push }));
}

/** A melee hit that lands only if the target is still in reach and in front. */
function strike(e: Entity, target: Player, dmg: number, reach: number, push: number, lift: number, fx: string): boolean {
  if (!valid(target) || !valid(e)) return false;
  const to = V.sub(target.location, e.location);
  if (V.len(to) > reach) return false;
  safe(() => target.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: e }));
  const h = Math.hypot(to.x, to.z) || 1;
  if (push || lift) setVelocity(target, { x: to.x / h * push, y: lift, z: to.z / h * push });
  const at = V.add(target.location, { x: 0, y: 1.1, z: 0 });
  particle(e.dimension, fx, at);
  particle(e.dimension, 'spidey:hit_spark', at);
  return true;
}

/** Logs each special move as it starts (scriptevent spidey:vdebug). */
export const bdebug = { on: false };

/** Venom hits this much harder than its base numbers (it's meant to out-muscle every suit). */
const VBUFF = 1.5;

function ready(b: Brain, key: string, t: number): boolean {
  return t > (b.next[key] ?? 0);
}

/** Puts a move on cooldown: `base` ticks plus up to 30% more, scaled by `mult` (rage phases go faster). */
function cool(b: Brain, key: string, base: number, mult = 1) {
  if (bdebug.on) console.warn(`[spidey] boss move ${key}`);
  b.next[key] = system.currentTick + Math.floor((base + rand(0, base * 0.3)) * mult);
}

function hurt(e: Entity, p: Player, dmg: number) {
  safe(() => p.applyDamage(dmg, { cause: EntityDamageCause.entityAttack, damagingEntity: e }));
}

function flatTo(from: Vector3, to: Vector3): Vector3 {
  return V.norm({ x: to.x - from.x, y: 0, z: to.z - from.z });
}

function playersNear(dim: Dimension, at: Vector3, r: number): Player[] {
  return safe(() => dim.getPlayers({ location: at, maxDistance: r }), []) ?? [];
}

/** The warning before a big hit: a red ring where it lands and a rising tone. */
function telegraph(dim: Dimension, at: Vector3, pitch = 1) {
  particle(dim, 'spidey:telegraph', V.add(at, { x: 0, y: 0.1, z: 0 }));
  sound(dim, 'spidey.sense', at, 0.8, pitch);
}

/** A red dotted line along the floor where a rush or a spike line is about to go. */
function dangerLine(dim: Dimension, from: Vector3, dir: Vector3, len: number) {
  for (let k = 1; k <= len; k++) particle(dim, 'spidey:sense_danger', V.add(from, { x: dir.x * k, y: 0.25, z: dir.z * k }));
}

/** The floor under a spot (the spot itself if nothing solid is within 12 blocks). */
function groundAt(dim: Dimension, at: Vector3): Vector3 {
  for (let dy = 0; dy < 12; dy++) {
    const b = safe(() => dim.getBlock({ x: at.x, y: at.y - dy - 0.5, z: at.z }));
    if (b && !b.isAir && !b.isLiquid) return { x: at.x, y: Math.floor(at.y - dy - 0.5) + 1, z: at.z };
  }
  return at;
}

/** True while the player is in the middle of a dodge (their dodge i-frames). */
function dodging(p: Player): boolean {
  return safe(() => state(p).invulnUntil > system.currentTick, false) ?? false;
}

/**
 * Rushes `e` in a straight, flat line: `steps` ticks of `stride` blocks. Each player in `reach`
 * is hit once. It steps up and down single blocks, stops at the edge of a real drop, and stops
 * (calling `wall`) when it runs into something.
 */
function rush(e: Entity, dir: Vector3, steps: number, stride: number, reach: number,
  hit: (p: Player) => void, wall?: () => void, fx = 'spidey:trail') {
  const dim = e.dimension;
  const done = new Set<string>();
  let stopped = false;
  for (let i = 0; i < steps; i++) {
    system.runTimeout(() => {
      if (stopped || !valid(e)) return;
      let next = V.add(e.location, { x: dir.x * stride, y: 0, z: dir.z * stride });
      const below = safe(() => dim.getBlock({ x: next.x, y: next.y - 0.5, z: next.z }));
      if (below && below.isAir) {
        // a one-block step down is fine; a real drop (a ledge, a roof edge) ends the rush
        const deeper = safe(() => dim.getBlock({ x: next.x, y: next.y - 1.5, z: next.z }));
        if (!deeper || deeper.isAir) {
          stopped = true;
          return;
        }
        next = V.add(next, { x: 0, y: -1, z: 0 });
      }
      const face = V.add(next, { x: dir.x * 3, y: 1.4, z: dir.z * 3 });
      let ok = safe(() => e.tryTeleport(next, { checkForBlocks: true, keepVelocity: false, facingLocation: face }));
      if (!ok) {
        next = V.add(next, { x: 0, y: 1, z: 0 });
        ok = safe(() => e.tryTeleport(next, { checkForBlocks: true, keepVelocity: false, facingLocation: face }));
      }
      if (!ok) {
        stopped = true;
        wall?.();
        return;
      }
      particle(dim, fx, V.add(next, { x: 0, y: 1, z: 0 }));
      particle(dim, 'spidey:smoke', V.add(next, { x: 0, y: 0.1, z: 0 }));
      for (const p of playersNear(dim, next, reach + 1)) {
        if (done.has(p.id) || V.dist(p.location, next) > reach) continue;
        done.add(p.id);
        hit(p);
      }
    }, i);
  }
}

// ------------------------------------------------------------------ Wolverine
// Fights up close: three-hit claw combos, a low pounce that pins you for a flurry of slashes,
// leaping slams, blocking with crossed claws (and countering), a healing factor that surges
// once when he's nearly down, and a berserker rage below 40%.
function tickWolverine(e: Entity) {
  const b = brain(e);
  const t = system.currentTick;
  const target = nearestPlayer(e, 40);
  if (b.animUntil && t > b.animUntil) {
    safe(() => e.setProperty('spidey:anim', 0));
    b.animUntil = 0;
  }
  if (stunned(e)) return;
  const berserk = b.phase === 1;
  // healing factor: wounds close whenever he isn't being hit
  if (t - b.lastHurt > 50 && t % 10 === 0) {
    heal(e, berserk ? 3 : 2);
    if (hpFrac(e) < 1) particle(e.dimension, 'spidey:glow', V.add(e.location, { x: 0, y: 1, z: 0 }));
  }
  if (!b.surged && hpFrac(e) < 0.15) {
    b.surged = true;
    heal(e, (healthOf(e)?.effectiveMax ?? 100) * 0.3);
    anim(e, b, A_ROAR, 30);
    sound(e.dimension, 'spidey.roar', e.location, 2, 1.1);
    for (let i = 0; i < 5; i++) particle(e.dimension, 'spidey:glow', V.add(e.location, { x: 0, y: 0.4 + i * 0.4, z: 0 }));
    say(e, '§eWolverine:', 'Healin\' factor, bub. I don\'t stay down.');
  }
  if (b.phase === 0 && hpFrac(e) < 0.5) {
    b.phase = 1;
    anim(e, b, A_ROAR, 40);
    sound(e.dimension, 'spidey.roar', e.location, 2, 1.25);
    effect(e, 'speed', 99999, 1, false);
    effect(e, 'strength', 99999, 1, false);
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
      safe(() => p.onScreenDisplay.setTitle('', { subtitle: '§6Wolverine goes §lBERSERK', fadeInDuration: 5, stayDuration: 40, fadeOutDuration: 10 }));
    }
  }
  if (!target) return;
  quip(e, b, WOLVERINE_QUIPS, '§eWolverine:', target);
  const dist = V.dist(target.location, e.location);
  const dmg = (berserk ? 1.4 : 1) * BUFF;

  // a claw combo in progress: slash, slash, rising stab that launches you
  if (b.combo > 0) {
    pressOn(e, target, 0.1);
    if (t < b.comboAt) return;
    const step = b.combo;
    if (step <= 2) {
      anim(e, b, A_SLASH, 7);
      sound(e.dimension, 'spidey.slash', e.location, 1.3, step === 1 ? 1.0 : 1.15);
      strike(e, target, 4 * dmg, 3.4, 0.35, 0.1, 'spidey:claw_slash');
      b.combo++;
      b.comboAt = t + (berserk ? 5 : 7);
    } else {
      anim(e, b, A_UPPER, 9);
      sound(e.dimension, 'spidey.snikt', e.location, 1.5, 0.9);
      if (strike(e, target, 5 * dmg, 3.4, 0.25, 0.75, 'spidey:claw_slash')) effect(target, 'wither', 40, 0);
      b.combo = 0;
    }
    return;
  }
  // the pounce: if it reaches you, you're pinned while he slashes
  if (b.lunging) {
    if (dist < 2.3) {
      b.lunging = 0;
      effect(target, 'slowness', 25, 5, true);
      say(e, '§eWolverine:', 'Gotcha.');
      for (let i = 0; i < 4; i++) {
        system.runTimeout(() => {
          if (!valid(e) || !valid(target)) return;
          anim(e, b, A_SLASH, 4);
          sound(e.dimension, 'spidey.slash', e.location, 1.2, 1 + i * 0.08);
          strike(e, target, 2.5 * dmg, 3.2, 0.1, 0, 'spidey:claw_slash');
        }, 3 + i * 4);
      }
      b.next.combo = t + 30;
    } else if (t - b.lunging > 12) {
      b.lunging = 0;
    }
    return;
  }
  if (b.leaping) {
    if (t - b.leaping > 6 && safe(() => e.isOnGround)) {
      b.leaping = 0;
      slam(e, b, (berserk ? 8 : 6) * BUFF, 4);
      sound(e.dimension, 'spidey.slash', e.location, 1.5, 0.9);
    }
    return;
  }
  // counter stance: he just turns to face you, claws crossed (onBossHurt does the counter)
  if (b.guardUntil > t) {
    pressOn(e, target, 0);
    if (t % 6 === 0) particle(e.dimension, 'spidey:hit_spark', V.add(e.location, { x: 0, y: 1.4, z: 0 }));
    return;
  }
  if (t < b.busy) return;
  if (wolverineSpecials(e, b, target, dist, t, berserk, dmg)) return;
  // berserker cyclone: spins through everything around him and drags you in
  if (berserk && dist < 7 && t > (b.next.cyclone ?? 0)) {
    b.next.cyclone = t + 160 + Math.floor(rand(0, 60));
    b.next.combo = t + 40;
    say(e, '§eWolverine:', pick(['RRRAAAGH!', 'Get over here!', 'Snikt, bub.']));
    sound(e.dimension, 'spidey.roar', e.location, 2, 1.3);
    for (let i = 0; i < 6; i++) {
      system.runTimeout(() => {
        if (!valid(e)) return;
        anim(e, b, A_SPIN, 6);
        sound(e.dimension, 'spidey.slash', e.location, 1.4, 0.9 + i * 0.07);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + i;
          particle(e.dimension, 'spidey:claw_slash', V.add(e.location, { x: Math.cos(a) * 2.2, y: 1, z: Math.sin(a) * 2.2 }));
        }
        for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 7 }), []) ?? []) {
          const d = V.dist(p.location, e.location);
          if (d < 3.2) strike(e, p, 2.5 * BUFF, 3.4, 0.15, 0.05, 'spidey:claw_slash');
          else {
            const to = V.norm(V.sub(e.location, p.location));
            setVelocity(p, { x: to.x * 0.55, y: 0.05, z: to.z * 0.55 });
          }
        }
      }, 4 + i * 4);
    }
    return;
  }
  if (dist < 3.0 && t > b.next.combo) {
    b.combo = 1;
    b.comboAt = t + 4;
    b.next.combo = t + (berserk ? 26 : 44) + Math.floor(rand(0, 15));
    sound(e.dimension, 'spidey.snikt', e.location, 1.4, rand(0.95, 1.1));
    return;
  }
  if (dist > 4.5 && dist < 12 && t > b.next.lunge) {
    b.next.lunge = t + (berserk ? 60 : 90) + Math.floor(rand(0, 30));
    const to = V.sub(target.location, e.location);
    const h = Math.hypot(to.x, to.z) || 1;
    anim(e, b, A_LUNGE, 14);
    sound(e.dimension, 'spidey.snikt', e.location, 2, 1.05);
    if (Math.random() < 0.4) say(e, '§eWolverine:', 'C\'mere, bub!');
    safe(() => e.applyImpulse({ x: to.x / h * 1.45, y: 0.28, z: to.z / h * 1.45 }));
    b.lunging = t;
    return;
  }
  if (t > b.next.leap && dist > 6 && dist < 18) {
    b.next.leap = t + (berserk ? 80 : 120) + Math.floor(rand(0, 40));
    sound(e.dimension, 'spidey.snikt', e.location, 2, rand(0.9, 1.1));
    leap(e, b, target.location);
  }
}


/**
 * Wolverine's heavier moves, each on its own cooldown (shorter when he's berserk):
 * grab-and-toss, a counter stance, a berserker charge you can sidestep, and an adamantium dive.
 */
function wolverineSpecials(e: Entity, b: Brain, target: Player, dist: number, t: number, berserk: boolean, dmg: number): boolean {
  const dim = e.dimension;
  const cd = berserk ? 0.7 : 1;
  // grab and toss: right up close he grabs you and throws you across the street
  if (dist < 2.6 && ready(b, 'toss', t)) {
    cool(b, 'toss', 220, cd);
    b.busy = t + 24;
    anim(e, b, A_THROW, 20);
    sound(dim, 'spidey.snikt', e.location, 1.2, 0.8);
    system.runTimeout(() => {
      if (!valid(e) || !valid(target) || V.dist(e.location, target.location) > 3.2 || dodging(target)) return;
      effect(target, 'slowness', 14, 6, true);
      hurt(e, target, 4 * dmg);
      particle(dim, 'spidey:hit_spark', V.add(target.location, { x: 0, y: 1.2, z: 0 }));
      say(e, '§eWolverine:', pick(['Outta my face!', 'Fly, bug!', 'Up ya go, bub.']));
      system.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        const f = flatTo(e.location, target.location);
        setVelocity(target, { x: f.x * 1.7, y: 0.75, z: f.z * 1.7 });
        sound(dim, 'spidey.whoosh', target.location, 1.2, 0.8);
        particle(dim, 'spidey:impact_flash', V.add(target.location, { x: 0, y: 1, z: 0 }));
      }, 8);
    }, 6);
    return true;
  }
  // counter stance: after you've been hitting him, he waits for your next swing
  if (dist < 6 && t - b.lastHurt < 60 && ready(b, 'counter', t)) {
    cool(b, 'counter', 280, cd);
    b.guardUntil = t + 34;
    b.busy = t + 36;
    anim(e, b, A_GUARD, 34);
    sound(dim, 'spidey.snikt', e.location, 1.5, 1.7);
    say(e, '§eWolverine:', pick(['Go on. Take a swing.', 'C\'mon, kid. Hit me.', 'I\'m waitin\'.']));
    return true;
  }
  // berserker charge: a roar, then a straight rush. Sidestep it; into a wall, it dazes him.
  if (dist > 6 && dist < 16 && ready(b, 'charge', t)) {
    cool(b, 'charge', 220, cd);
    b.busy = t + 36;
    const dir = flatTo(e.location, target.location);
    anim(e, b, A_ROAR, 14);
    sound(dim, 'spidey.roar', e.location, 2, 1.2);
    dangerLine(dim, e.location, dir, Math.min(18, Math.ceil(dist) + 4));
    system.runTimeout(() => {
      if (!valid(e)) return;
      anim(e, b, A_LUNGE, 16);
      sound(dim, 'spidey.whoosh', e.location, 1.6, 0.7);
      rush(e, dir, 16, 1.25, 1.9, p => {
        hurt(e, p, 7 * dmg);
        setVelocity(p, { x: dir.x * 1.2, y: 0.85, z: dir.z * 1.2 });
        particle(dim, 'spidey:impact_flash', V.add(p.location, { x: 0, y: 1, z: 0 }));
        sound(dim, 'spidey.heavy_impact', p.location, 1.6, 0.9);
      }, () => {
        if (!valid(e)) return;
        safe(() => e.setDynamicProperty('spidey:stun', system.currentTick + 40));
        anim(e, b, 4, 40);
        particle(dim, 'spidey:shockwave', e.location);
        sound(dim, 'spidey.heavy_impact', e.location, 1.6, 0.6);
        say(e, '§eWolverine:', 'Ow. Who put a wall there?');
      }, 'spidey:claw_slash');
    }, 14);
    return true;
  }
  // adamantium dive: straight up, a red ring where you stand, then down claws-first
  if (dist > 5 && dist < 20 && ready(b, 'dive', t)) {
    cool(b, 'dive', 300, cd);
    b.busy = t + 42;
    say(e, '§eWolverine:', pick(['Heads up, bub!', 'Look out below!']));
    anim(e, b, 1, 26);
    sound(dim, 'spidey.snikt', e.location, 2, 0.8);
    safe(() => e.applyImpulse({ x: 0, y: 1.5, z: 0 }));
    system.runTimeout(() => {
      if (!valid(e) || !valid(target)) return;
      const spot = groundAt(dim, target.location);
      for (let i = 0; i < 4; i++) system.runTimeout(() => telegraph(dim, spot, 1 + i * 0.15), i * 4);
      system.runTimeout(() => {
        if (!valid(e)) return;
        line(dim, 'spidey:claw_slash', V.add(e.location, { x: 0, y: 1, z: 0 }), V.add(spot, { x: 0, y: 1, z: 0 }), 1.2, 20);
        if (!safe(() => e.tryTeleport(spot, { checkForBlocks: true, keepVelocity: false }))) return;
        anim(e, b, 5, 12);
        particle(dim, 'spidey:shockwave', spot);
        particle(dim, 'spidey:impact_flash', V.add(spot, { x: 0, y: 0.6, z: 0 }));
        sound(dim, 'spidey.heavy_impact', spot, 2, 0.7);
        sound(dim, 'spidey.slash', spot, 1.6, 0.8);
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          particle(dim, 'spidey:claw_slash', V.add(spot, { x: Math.cos(a) * 2.4, y: 0.6, z: Math.sin(a) * 2.4 }));
        }
        for (const p of playersNear(dim, spot, 3.4)) {
          hurt(e, p, 9 * dmg);
          effect(p, 'wither', 60, 0);
          const away = flatTo(spot, p.location);
          setVelocity(p, { x: away.x, y: 0.6, z: away.z });
        }
      }, 16);
    }, 10);
    return true;
  }
  return false;
}

/** The counter from Wolverine's stance: he shrugs off your hit and answers with a rising slash. */
function wolverineCounter(e: Entity, b: Brain, p: Player) {
  const dim = e.dimension;
  b.guardUntil = 0;
  b.busy = system.currentTick + 16;
  if (bdebug.on) console.warn('[spidey] boss move counter-hit');
  if (V.dist(e.location, p.location) > 3.5) {
    const to = V.add(p.location, V.mul(flatTo(p.location, e.location), 1.5));
    particle(dim, 'spidey:trail', V.add(e.location, { x: 0, y: 1, z: 0 }));
    safe(() => e.tryTeleport(to, { checkForBlocks: true, keepVelocity: false, facingLocation: p.location }));
  }
  anim(e, b, A_UPPER, 10);
  sound(dim, 'spidey.snikt', e.location, 1.6, 1.4);
  sound(dim, 'spidey.heavy_impact', e.location, 1.2, 1.1);
  if (strike(e, p, 7 * BUFF * (b.phase ? 1.4 : 1), 4.5, 0.6, 0.85, 'spidey:claw_slash')) effect(p, 'wither', 60, 0);
  safe(() => p.onScreenDisplay.setTitle(' ', { subtitle: '§6COUNTERED', fadeInDuration: 0, stayDuration: 20, fadeOutDuration: 6 }));
  say(e, '§eWolverine:', pick(['Too slow.', 'Nice try, kid.', 'Read ya like a book.']));
}

// ------------------------------------------------------------------ Deadpool
// Unpredictable: katana combos with a spinning finisher, gun-kata bursts from both pistols, a
// teleport belt that drops him behind you for a backstab, grenades, mid-fight dance breaks that
// leave him wide open, a chimichanga break to heal, and a second wind at half health.
function tickDeadpool(e: Entity) {
  const b = brain(e);
  const t = system.currentTick;
  const target = nearestPlayer(e, 40);
  if (b.animUntil && t > b.animUntil) {
    safe(() => e.setProperty('spidey:anim', 0));
    b.animUntil = 0;
  }
  if (stunned(e)) return;
  if (t - b.lastHurt > 80 && t % 20 === 0) heal(e, 2);
  const max = b.phase === 1;
  if (b.phase === 0 && hpFrac(e) < 0.5) {
    b.phase = 1;
    anim(e, b, A_TAUNT, 30);
    effect(e, 'speed', 99999, 1, false);
    say(e, '§cDeadpool:', 'Okay! Safety\'s off! ...There was a safety?');
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
      safe(() => p.onScreenDisplay.setTitle('', { subtitle: '§cDeadpool stops holding back', fadeInDuration: 5, stayDuration: 40, fadeOutDuration: 10 }));
    }
  }
  // the chimichanga break: heals unless you hit him (onBossHurt cancels it)
  if (b.snack) {
    if (t >= b.snack) {
      b.snack = 0;
      heal(e, (healthOf(e)?.effectiveMax ?? 100) * 0.25);
      particle(e.dimension, 'spidey:glow', V.add(e.location, { x: 0, y: 1, z: 0 }));
      say(e, '§cDeadpool:', 'Mmm. Cube-shaped chimichanga. Ten out of ten.');
    }
    return;
  }
  if (!b.snacked && hpFrac(e) < 0.2) {
    b.snacked = true;
    b.snack = t + 50;
    anim(e, b, A_TAUNT, 50);
    say(e, '§cDeadpool:', 'Time out! Snack break. Nobody hit me. ...Please?');
    return;
  }
  // dancing: wide open until it ends
  if (b.dance) {
    if (t >= b.dance) b.dance = 0;
    return;
  }
  if (!target) return;
  quip(e, b, DEADPOOL_QUIPS, '§cDeadpool:', target);
  const dist = V.dist(target.location, e.location);
  const cd = max ? 0.65 : 1;

  if (b.combo > 0) {
    pressOn(e, target, 0.12);
    if (t < b.comboAt) return;
    if (b.combo <= 2) {
      anim(e, b, A_SLASH, 7);
      sound(e.dimension, 'spidey.slash', e.location, 1.2, b.combo === 1 ? 1.2 : 1.35);
      strike(e, target, 3.5 * BUFF, 3.3, 0.3, 0.05, 'spidey:katana_slash');
      b.combo++;
      b.comboAt = t + 6;
    } else {
      // spinning finisher hits everyone around him
      anim(e, b, A_SPIN, 12);
      sound(e.dimension, 'spidey.whoosh', e.location, 1.3, 0.8);
      sound(e.dimension, 'spidey.slash', e.location, 1.4, 0.9);
      for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 3.6 }), []) ?? []) {
        strike(e, p, 5 * BUFF, 3.6, 0.9, 0.4, 'spidey:katana_slash');
      }
      b.combo = 0;
    }
    return;
  }
  if (dist < 3 && t > b.next.combo) {
    b.combo = 1;
    b.comboAt = t + 3;
    b.next.combo = t + Math.floor((45 + rand(0, 20)) * cd);
    return;
  }
  // second wind: three teleport slashes in a row from different sides
  if (max && t > (b.next.chain ?? 0) && dist < 16) {
    b.next.chain = t + 220 + Math.floor(rand(0, 60));
    b.next.combo = t + 50;
    say(e, '§cDeadpool:', pick(['Teleport combo! I\'ve been saving this one.', 'Bamf! Bamf! Bamf! ...Wrong guy. Still cool.']));
    for (let i = 0; i < 3; i++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        const a = rand(0, Math.PI * 2);
        const to = V.add(target.location, { x: Math.cos(a) * 1.8, y: 0, z: Math.sin(a) * 1.8 });
        particle(e.dimension, 'spidey:glitch', e.location);
        sound(e.dimension, 'spidey.teleport', e.location, 1.2, 1.4 + i * 0.1);
        if (!safe(() => e.tryTeleport(to, { checkForBlocks: true, keepVelocity: false, facingLocation: target.location }))) return;
        particle(e.dimension, 'spidey:glitch', to);
        anim(e, b, A_SLASH, 6);
        sound(e.dimension, 'spidey.slash', to, 1.3, 1.2);
        strike(e, target, 3 * BUFF, 3.4, 0.4, i === 2 ? 0.6 : 0.1, 'spidey:katana_slash');
      }, 2 + i * 8);
    }
    return;
  }
  if (t < b.busy) return;
  if (deadpoolSpecials(e, b, target, dist, t, cd)) return;
  // teleport behind you, then a backstab
  if (t > b.next.blink && dist < 24 && dist > 3) {
    b.next.blink = t + Math.floor((160 + rand(0, 80)) * cd);
    const back = V.norm({ x: target.getViewDirection().x, y: 0, z: target.getViewDirection().z });
    const behind = V.sub(target.location, V.mul(back, 2.0));
    particle(e.dimension, 'spidey:glitch', e.location);
    sound(e.dimension, 'spidey.teleport', e.location, 1.5, 1.3);
    if (safe(() => e.tryTeleport(behind, { checkForBlocks: true, keepVelocity: false }))) {
      particle(e.dimension, 'spidey:glitch', behind);
      if (Math.random() < 0.5) say(e, '§cDeadpool:', pick(['Peekaboo!', 'Behind you! Classic.', 'Knock knock.']));
      b.combo = 1;
      b.comboAt = t + 6;
    }
    return;
  }
  // grenade
  if (t > b.next.nade && dist > 5 && dist < 20) {
    b.next.nade = t + Math.floor((200 + rand(0, 80)) * cd);
    anim(e, b, A_THROW, 12);
    say(e, '§cDeadpool:', 'Fire in the hole!');
    const n = max ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const aim = V.add(target.location, i ? { x: rand(-3, 3), y: 0, z: rand(-3, 3) } : V.zero());
      system.runTimeout(() => valid(e) && grenade(e, aim), 6 + i * 4);
    }
    return;
  }
  // a dance break when you're far away (he takes extra damage while dancing)
  if (t > b.next.dance && dist > 8 && Math.random() < 0.02) {
    b.next.dance = t + 600;
    b.dance = t + 40;
    anim(e, b, A_DANCE, 40);
    say(e, '§cDeadpool:', pick(['Hit it!', 'Gimme a beat!', 'You may now applaud.']));
    return;
  }
  // gun-kata: both pistols, alternating
  if (t > b.next.gun && dist > 4 && dist < 30) {
    b.next.gun = t + Math.floor((70 + rand(0, 40)) * cd);
    anim(e, b, A_GUNS, 30);
    const shots = max ? 8 : 6;
    for (let i = 0; i < shots; i++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        const yaw = safe(() => e.getRotation().y, 0) ?? 0;
        const r = yaw * Math.PI / 180;
        const side = (i % 2 ? 0.35 : -0.35);
        const from = V.add(e.location, { x: -Math.cos(r) * side, y: 1.45, z: -Math.sin(r) * side });
        const aim = V.norm(V.sub(V.add(target.location, { x: rand(-0.4, 0.4), y: 1.0, z: rand(-0.4, 0.4) }), from));
        const bullet = safe(() => e.dimension.spawnEntity('spidey:bullet', V.add(from, V.mul(aim, 0.9))));
        const proj = bullet && safe(() => bullet.getComponent('minecraft:projectile'));
        if (proj) {
          proj.owner = e;
          proj.shoot(V.mul(aim, 2.6), { uncertainty: 2 });
        }
        particle(e.dimension, 'spidey:muzzle', V.add(from, V.mul(aim, 0.7)));
        sound(e.dimension, 'spidey.gunshot', from, 1.4, rand(0.9, 1.2));
      }, 4 + i * 3);
    }
  }
}


/** Fires one of Deadpool's pistol bullets from `from` along `dir`. */
function fireBullet(e: Entity, from: Vector3, dir: Vector3, speed = 2.4, spread = 1.5) {
  const bullet = safe(() => e.dimension.spawnEntity('spidey:bullet', V.add(from, V.mul(dir, 0.9))));
  const proj = bullet && safe(() => bullet.getComponent('minecraft:projectile'));
  if (proj) {
    proj.owner = e;
    proj.shoot(V.mul(dir, speed), { uncertainty: spread });
  }
  particle(e.dimension, 'spidey:muzzle', V.add(from, V.mul(dir, 0.7)));
  sound(e.dimension, 'spidey.gunshot', from, 1.3, rand(0.9, 1.2));
}

/**
 * Deadpool's extra moves, each on its own cooldown (shorter in his second wind): a sniper shot
 * down a red laser, a katana dash, a smoke-bomb vanish, a spinning bullet ring and a sticky bomb.
 */
function deadpoolSpecials(e: Entity, b: Brain, target: Player, dist: number, t: number, cd: number): boolean {
  const dim = e.dimension;
  // sniper: a red laser tracks you, locks for a moment (move!), then one heavy shot down the line
  if (dist > 12 && dist < 40 && ready(b, 'snipe', t)) {
    cool(b, 'snipe', 340, cd);
    b.busy = t + 40;
    anim(e, b, A_GUNS, 38);
    say(e, '§cDeadpool:', pick(['Sniper mode. Hold still, this is a one-take shot.', 'Red dot means you\'re special!']));
    let aim = V.add(target.location, { x: 0, y: 1, z: 0 });
    const muzzle = () => V.add(e.location, { x: 0, y: 1.5, z: 0 });
    for (let i = 0; i <= 30; i += 2) {
      system.runTimeout(() => {
        if (!valid(e)) return;
        if (i < 22 && valid(target)) aim = V.add(target.location, { x: 0, y: 1, z: 0 });
        const from = muzzle();
        const dir = V.norm(V.sub(aim, from));
        line(dim, 'spidey:sense_danger', from, V.add(from, V.mul(dir, Math.min(42, V.dist(from, aim) + 3))), 0.7, 64);
        if (i === 22) sound(dim, 'spidey.sense', from, 1.4, 2);
        safe(() => e.teleport(e.location, { facingLocation: aim }));
      }, i);
    }
    system.runTimeout(() => {
      if (!valid(e)) return;
      const from = muzzle();
      const dir = V.norm(V.sub(aim, from));
      const block = safe(() => dim.getBlockFromRay(from, dir, { maxDistance: 45, includePassableBlocks: false }));
      const reach = block ? V.dist(from, block.block.location) : 45;
      line(dim, 'spidey:trail', from, V.add(from, V.mul(dir, reach)), 0.6, 80);
      particle(dim, 'spidey:muzzle', V.add(from, V.mul(dir, 0.8)));
      sound(dim, 'spidey.gunshot', from, 3, 0.55);
      sound(dim, 'spidey.heavy_impact', from, 1.2, 1.6);
      for (const p of playersNear(dim, from, 46)) {
        const rel = V.sub(V.add(p.location, { x: 0, y: 1, z: 0 }), from);
        const along = V.dot(rel, dir);
        if (along < 0 || along > reach) continue;
        if (V.len(V.sub(rel, V.mul(dir, along))) > 1.1) continue;
        hurt(e, p, 7 * BUFF);
        setVelocity(p, { x: dir.x * 0.8, y: 0.3, z: dir.z * 0.8 });
        particle(dim, 'spidey:impact_flash', V.add(p.location, { x: 0, y: 1, z: 0 }));
      }
    }, 32);
    return true;
  }
  // katana dash: a flash of steel straight through you and out the other side
  if (dist > 4 && dist < 12 && ready(b, 'dash', t)) {
    cool(b, 'dash', 180, cd);
    b.busy = t + 22;
    const dir = flatTo(e.location, target.location);
    const total = dist + 3;
    anim(e, b, A_LUNGE, 14);
    sound(dim, 'spidey.snikt', e.location, 1.4, 1.8);
    dangerLine(dim, e.location, dir, Math.ceil(total));
    system.runTimeout(() => {
      if (!valid(e)) return;
      if (Math.random() < 0.4) say(e, '§cDeadpool:', pick(['Zoom zoom!', 'Swish! Did it look cool? Tell me it looked cool.']));
      sound(dim, 'spidey.whoosh', e.location, 1.5, 1.2);
      rush(e, dir, 6, total / 6, 1.8, p => {
        hurt(e, p, 6 * BUFF);
        effect(p, 'wither', 40, 0);
        sound(dim, 'spidey.slash', p.location, 1.4, 1.1);
      }, undefined, 'spidey:katana_slash');
      system.runTimeout(() => valid(e) && anim(e, b, A_SLASH, 8), 6);
    }, 8);
    return true;
  }
  // smoke bomb: a cloud, he vanishes, and then he's behind you
  if (dist < 7 && ready(b, 'smoke', t)) {
    cool(b, 'smoke', 320, cd);
    b.busy = t + 40;
    say(e, '§cDeadpool:', pick(['Ninja vanish!', 'Smoke bomb! Very ninja. Much stealth.']));
    sound(dim, 'spidey.web_bomb', e.location, 1.5, 0.5);
    for (let i = 0; i < 14; i++) {
      particle(dim, 'spidey:smoke', V.add(e.location, { x: rand(-2.5, 2.5), y: rand(0.2, 2.2), z: rand(-2.5, 2.5) }));
    }
    for (const p of playersNear(dim, e.location, 6)) {
      effect(p, 'blindness', 50, 0);
      effect(p, 'slowness', 30, 0);
    }
    effect(e, 'invisibility', 40, 0);
    system.runTimeout(() => {
      if (!valid(e)) return;
      safe(() => e.removeEffect('invisibility'));
      if (!valid(target)) return;
      const back = V.norm({ x: target.getViewDirection().x, y: 0, z: target.getViewDirection().z });
      const behind = V.sub(target.location, V.mul(back, 2));
      if (safe(() => e.tryTeleport(behind, { checkForBlocks: true, keepVelocity: false, facingLocation: target.location }))) {
        particle(dim, 'spidey:smoke', V.add(behind, { x: 0, y: 1, z: 0 }));
        sound(dim, 'spidey.teleport', behind, 1.2, 1.5);
        say(e, '§cDeadpool:', 'Surprise!');
        b.combo = 1;
        b.comboAt = system.currentTick + 4;
      }
    }, 30);
    return true;
  }
  // bullet ballet: a full spin, both pistols blazing in a ring
  if (dist < 10 && ready(b, 'spinshot', t)) {
    cool(b, 'spinshot', 260, cd);
    b.busy = t + 32;
    say(e, '§cDeadpool:', pick(['Bullet ballet!', 'Everybody get down! ...Or up. Up works.']));
    anim(e, b, A_SPIN, 28);
    for (let i = 0; i < 16; i++) {
      system.runTimeout(() => {
        if (!valid(e)) return;
        const a = i * (Math.PI / 4) + i * 0.2;
        const dir = { x: Math.cos(a), y: 0, z: Math.sin(a) };
        fireBullet(e, V.add(e.location, { x: 0, y: 1.4, z: 0 }), dir, 2.2, 1);
      }, 4 + Math.floor(i * 1.5));
    }
    return true;
  }
  // sticky bomb: it sticks to you and beeps. Dodge to shake it off before it goes off.
  if (dist > 4 && dist < 18 && ready(b, 'sticky', t)) {
    cool(b, 'sticky', 300, cd);
    b.busy = t + 16;
    anim(e, b, A_THROW, 12);
    say(e, '§cDeadpool:', pick(['Sticky bomb! It\'s like a hug, but it explodes.', 'Catch!']));
    const from = V.add(e.location, { x: 0, y: 1.8, z: 0 });
    for (let i = 1; i <= 10; i++) {
      system.runTimeout(() => {
        if (!valid(target)) return;
        const k = i / 10;
        const to = V.add(target.location, { x: 0, y: 1.1, z: 0 });
        particle(dim, 'spidey:grenade', V.add(V.lerp(from, to, k), { x: 0, y: Math.sin(k * Math.PI) * 2.5, z: 0 }));
      }, i);
    }
    let stuck = true;
    let pos = target.location;
    system.runTimeout(() => {
      if (!valid(target)) return;
      if (dodging(target)) stuck = false;
      pos = target.location;
      safe(() => target.onScreenDisplay.setTitle(' ', { subtitle: stuck ? '§cSTICKY BOMB! §7Dodge!' : '§aDodged!', fadeInDuration: 0, stayDuration: 30, fadeOutDuration: 6 }));
    }, 10);
    for (let k = 12; k <= 50; k += 3) {
      system.runTimeout(() => {
        if (valid(target) && stuck) {
          if (dodging(target)) {
            stuck = false;
            sound(dim, 'spidey.whoosh', target.location, 1, 1.6);
            safe(() => target.onScreenDisplay.setTitle(' ', { subtitle: '§aShook it off!', fadeInDuration: 0, stayDuration: 16, fadeOutDuration: 6 }));
          } else {
            pos = target.location;
          }
        }
        particle(dim, 'spidey:grenade', V.add(pos, { x: 0, y: stuck ? 1.1 : 0.15, z: 0 }));
        sound(dim, 'spidey.sense', pos, 0.6, 1 + (k - 12) / 30);
      }, k);
    }
    system.runTimeout(() => {
      const at = V.add(pos, { x: 0, y: 0.5, z: 0 });
      particle(dim, 'spidey:shockwave', pos);
      particle(dim, 'spidey:impact_flash', at);
      particle(dim, 'spidey:smoke', at);
      sound(dim, 'spidey.heavy_impact', pos, 2, 0.6);
      for (const p of playersNear(dim, pos, 3.2)) {
        if (dodging(p)) continue;
        hurt(e, p, 5 * BUFF);
        const away = flatTo(pos, p.location);
        setVelocity(p, { x: away.x * 0.6, y: 0.8, z: away.z * 0.6 });
      }
    }, 52);
    return true;
  }
  return false;
}

/** A thrown grenade: it arcs to `to`, blinks, and goes off (hurts players, breaks no blocks). */
function grenade(e: Entity, to: Vector3) {
  const dim = e.dimension;
  const from = V.add(e.location, { x: 0, y: 1.8, z: 0 });
  const flight = 16;
  for (let i = 1; i <= flight; i++) {
    system.runTimeout(() => {
      const k = i / flight;
      const pos = V.add(V.lerp(from, to, k), { x: 0, y: Math.sin(k * Math.PI) * 3.5 + (1 - k) * 0.2, z: 0 });
      particle(dim, 'spidey:grenade', pos);
    }, i);
  }
  for (let i = 0; i < 4; i++) system.runTimeout(() => particle(dim, 'spidey:grenade', V.add(to, { x: 0, y: 0.15, z: 0 })), flight + i * 4);
  system.runTimeout(() => {
    particle(dim, 'spidey:shockwave', to);
    particle(dim, 'spidey:smoke', V.add(to, { x: 0, y: 0.5, z: 0 }));
    sound(dim, 'spidey.heavy_impact', to, 2, 0.6);
    safe(() => dim.createExplosion(V.add(to, { x: 0, y: 0.3, z: 0 }), 2.8, { breaksBlocks: false, causesFire: false, source: valid(e) ? e : undefined }));
  }, flight + 16);
}

function tickVenom(e: Entity) {
  const b = brain(e);
  const t = system.currentTick;
  if (b.animUntil && t > b.animUntil && !stunned(e)) {
    safe(() => e.setProperty('spidey:anim', 0));
    b.animUntil = 0;
  }
  if (stunned(e)) {
    if (t % 6 === 0) particle(e.dimension, 'spidey:goo', V.add(e.location, { x: 0, y: 2, z: 0 }));
    b.animUntil = t + 2;
    return;
  }
  const target = nearestPlayer(e, 40);
  if (!target) return;
  quip(e, b, VENOM_QUIPS, '§8Venom:', target);
  const dist = V.dist(target.location, e.location);
  if (t % 30 === 0) particle(e.dimension, 'spidey:goo', V.add(e.location, { x: 0, y: 1.5, z: 0 }));
  if (b.phase === 0 && hpFrac(e) < 0.5) {
    b.phase = 1;
    anim(e, b, 2, 40);
    sound(e.dimension, 'spidey.roar', e.location, 2.5, 0.8);
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 14 }), []) ?? []) {
      effect(p, 'slowness', 60, 1, true);
      effect(p, 'darkness', 60, 0);
    }
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
      safe(() => p.sendMessage('§8Venom:§f "WE ARE NOT FINISHED WITH YOU."'));
      safe(() => p.onScreenDisplay.setTitle(' ', { subtitle: '§8Venom §lRAGES', fadeInDuration: 5, stayDuration: 40, fadeOutDuration: 10 }));
    }
    effect(e, 'speed', 99999, 1, false);
    effect(e, 'strength', 99999, 1, false);
  }
  const rage = b.phase === 1;
  if (rage && t % 8 === 0) particle(e.dimension, 'spidey:goo_spiral', V.add(e.location, { x: 0, y: 0.2, z: 0 }));
  if (b.grab) {
    devourTick(e, b, t, rage);
    return;
  }
  if (b.leaping) {
    if (t - b.leaping > 6 && safe(() => e.isOnGround)) {
      b.leaping = 0;
      slam(e, b, 7 * VBUFF * (rage ? 1.3 : 1), 4);
    }
    return;
  }
  if (t < b.busy) return;
  if (venomSpecials(e, b, target, dist, t, rage)) return;
  // tendril grab: yank the player in
  if (t > b.next.pull && dist > 5 && dist < 18) {
    b.next.pull = t + Math.floor((120 + rand(0, 60)) * (rage ? 0.7 : 1));
    anim(e, b, 3, 16);
    sound(e.dimension, 'spidey.symbiote', e.location, 2, 0.8);
    for (let i = 0; i < 6; i++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        line(e.dimension, 'spidey:web_dot_dark', V.add(e.location, { x: 0, y: 2, z: 0 }),
          V.add(target.location, { x: 0, y: 1, z: 0 }), 0.4, 60);
        if (i === 5) {
          const to = V.norm(V.sub(e.location, target.location));
          setVelocity(target, { x: to.x * 1.3, y: 0.45, z: to.z * 1.3 });
        }
      }, i * 2);
    }
    return;
  }
  if (t > b.next.leap && dist > 6 && dist < 20) {
    b.next.leap = t + 140 + Math.floor(rand(0, 60));
    sound(e.dimension, 'spidey.roar', e.location, 1.5, 1.1);
    leap(e, b, target.location, 1.1);
  }
}


/**
 * Venom's moves, each on its own cooldown (shorter in its rage phase): a line of spikes through
 * the street, a web pounce into a two-claw combo, a shriek, and a devouring grab you have to
 * punch your way out of.
 */
function venomSpecials(e: Entity, b: Brain, target: Player, dist: number, t: number, rage: boolean): boolean {
  const dim = e.dimension;
  const cd = rage ? 0.7 : 1;
  const dmg = VBUFF * (rage ? 1.3 : 1);
  // devour: grabbed right up close (hit it three times to break free)
  if (dist < 2.8 && ready(b, 'devour', t)) {
    cool(b, 'devour', 320, cd);
    b.grab = t + 50;
    b.grabId = target.id;
    b.grabHits = 0;
    b.busy = t + 54;
    anim(e, b, 3, 50);
    sound(dim, 'spidey.symbiote', e.location, 2, 0.6);
    sound(dim, 'spidey.hiss', e.location, 1.6, 0.8);
    say(e, '§8Venom:', pick(['WE ARE SO... HUNGRY.', 'Mmm. Brave little spider.', 'WE WILL EAT YOUR WEBS FIRST.']));
    safe(() => target.onScreenDisplay.setTitle(' ', { subtitle: '§fHit Venom to break free!', fadeInDuration: 0, stayDuration: 40, fadeOutDuration: 6 }));
    return true;
  }
  // spike line: tendrils burst out of the ground in a line toward you (sidestep it)
  if (dist > 2.5 && dist < 14 && ready(b, 'spikes', t)) {
    cool(b, 'spikes', 150, cd);
    b.busy = t + 28;
    anim(e, b, 5, 12);
    sound(dim, 'spidey.rumble', e.location, 1.5, 0.7);
    sound(dim, 'spidey.symbiote', e.location, 1.5, 0.9);
    const dir = flatTo(e.location, target.location);
    const start = e.location;
    dangerLine(dim, start, dir, 14);
    const done = new Set<string>();
    for (let k = 1; k <= 11; k++) {
      system.runTimeout(() => {
        const at = V.add(start, { x: dir.x * k * 1.3, y: 0, z: dir.z * k * 1.3 });
        particle(dim, 'spidey:tendril', V.add(at, { x: 0, y: 0.2, z: 0 }));
        particle(dim, 'spidey:goo', V.add(at, { x: 0, y: 0.9, z: 0 }));
        if (k % 3 === 0) particle(dim, 'spidey:shockwave_dark', at);
        if (k % 2 === 0) sound(dim, 'spidey.tendril', at, 0.9, rand(0.8, 1.1));
        for (const p of playersNear(dim, at, 2.6)) {
          if (done.has(p.id)) continue;
          if (Math.hypot(p.location.x - at.x, p.location.z - at.z) > 1.6 || Math.abs(p.location.y - at.y) > 2.5) continue;
          done.add(p.id);
          hurt(e, p, 5 * dmg);
          setVelocity(p, { x: dir.x * 0.3, y: 0.85, z: dir.z * 0.3 });
          particle(dim, 'spidey:hit_spark_dark', V.add(p.location, { x: 0, y: 1, z: 0 }));
        }
      }, 4 + k * 2);
    }
    return true;
  }
  // web pounce: a black web line to you, it zips in and rakes you twice
  if (dist > 7 && dist < 22 && ready(b, 'pounce', t)) {
    cool(b, 'pounce', 180, cd);
    b.busy = t + 32;
    anim(e, b, 3, 10);
    sound(dim, 'spidey.thwip', e.location, 1.4, 0.6);
    for (let i = 0; i < 5; i++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        line(dim, 'spidey:web_dot_dark', V.add(e.location, { x: 0, y: 2.2, z: 0 }), V.add(target.location, { x: 0, y: 1, z: 0 }), 0.45, 60);
      }, i * 2);
    }
    system.runTimeout(() => {
      if (!valid(e) || !valid(target)) return;
      const dir = flatTo(e.location, target.location);
      const d = Math.hypot(target.location.x - e.location.x, target.location.z - e.location.z);
      anim(e, b, A_LUNGE, 8);
      sound(dim, 'spidey.zip', e.location, 1.4, 0.7);
      rush(e, dir, 5, Math.max(0, (d - 1.8) / 5), 0, () => undefined, undefined, 'spidey:hit_spark_dark');
      for (let i = 0; i < 2; i++) {
        system.runTimeout(() => {
          if (!valid(e) || !valid(target)) return;
          anim(e, b, A_SLASH, 6);
          sound(dim, 'spidey.slash', e.location, 1.4, 0.7 + i * 0.1);
          strike(e, target, 4 * dmg, 3.6, 0.4, i ? 0.6 : 0.15, 'spidey:claw_slash');
        }, 7 + i * 6);
      }
    }, 9);
    return true;
  }
  // shriek: a deafening roar that blasts you back and leaves you reeling
  if (dist < 8 && ready(b, 'shriek', t)) {
    cool(b, 'shriek', 300, cd);
    b.busy = t + 30;
    anim(e, b, 2, 30);
    sound(dim, 'spidey.roar', e.location, 3, 0.55);
    sound(dim, 'spidey.hiss', e.location, 2, 0.7);
    for (let i = 0; i < 3; i++) system.runTimeout(() => valid(e) && particle(dim, 'spidey:shockwave_dark', e.location), i * 4);
    for (const p of playersNear(dim, e.location, 8)) {
      hurt(e, p, 3 * dmg);
      const away = flatTo(e.location, p.location);
      setVelocity(p, { x: away.x * 1.3, y: 0.5, z: away.z * 1.3 });
      effect(p, 'nausea', 80, 0);
      effect(p, 'slowness', 40, 1);
    }
    return true;
  }
  return false;
}

/** While Venom holds you: you're pinned in front of it and bitten until you break out or it throws you. */
function devourTick(e: Entity, b: Brain, t: number, rage: boolean) {
  const dim = e.dimension;
  const p = safe(() => world.getEntity(b.grabId)) as Player | undefined;
  const f = safe(() => flatTo(e.location, V.add(e.location, e.getViewDirection())), { x: 0, y: 0, z: 1 }) ?? { x: 0, y: 0, z: 1 };
  if (!p || !valid(p) || V.dist(p.location, e.location) > 7 || t >= b.grab) {
    // time's up: it hurls you away
    b.grab = 0;
    anim(e, b, A_THROW, 10);
    if (p && valid(p) && V.dist(p.location, e.location) <= 7) {
      hurt(e, p, 4 * VBUFF);
      setVelocity(p, { x: f.x * 1.4, y: 0.6, z: f.z * 1.4 });
      sound(dim, 'spidey.whoosh', p.location, 1.2, 0.7);
    }
    return;
  }
  if (t % 2 === 0) {
    const at = V.add(e.location, { x: f.x * 1.7, y: 1.2, z: f.z * 1.7 });
    const look = V.add(e.location, { x: 0, y: 2.4, z: 0 });
    if (!safe(() => p.tryTeleport(at, { facingLocation: look, checkForBlocks: true }), false)) {
      safe(() => p.tryTeleport(V.add(e.location, { x: 0, y: 0.2, z: 0 }), { facingLocation: look, checkForBlocks: true }));
    }
  }
  if ((b.grab - t) % 12 === 0) {
    hurt(e, p, 3 * VBUFF * (rage ? 1.3 : 1));
    heal(e, 8);
    particle(dim, 'spidey:goo', V.add(p.location, { x: 0, y: 1.2, z: 0 }));
    particle(dim, 'spidey:hit_spark_dark', V.add(p.location, { x: 0, y: 1.2, z: 0 }));
    sound(dim, 'spidey.hiss', e.location, 1.4, rand(0.8, 1));
  }
}

function tickCore(e: Entity) {
  const b = brain(e);
  const t = system.currentTick;
  const shield = safe(() => e.getProperty('spidey:shield')) as boolean | undefined;
  if (t % 8 === 0) particle(e.dimension, 'spidey:rift_spark', V.add(e.location, { x: 0, y: 1.5, z: 0 }));
  if (t % 80 === 0) sound(e.dimension, 'spidey.core_hum', e.location, 1.5, shield ? 1 : 0.7);
  // keep the core hovering in place
  if (t % 20 === 0) {
    const home = safe(() => e.getDynamicProperty('spidey:home')) as Vector3 | undefined;
    if (!home) safe(() => e.setDynamicProperty('spidey:home', e.location));
    else if (V.dist(home, e.location) > 0.5) safe(() => e.teleport(home));
  }
  // shielded while its guardians stand (the fight is one-on-one: it summons nobody)
  if (shield) return;
  // exposed: energy pulses punish players who hug it
  if (t > b.next.pulse) {
    b.next.pulse = t + 50;
    particle(e.dimension, 'spidey:shockwave', V.add(e.location, { x: 0, y: 1, z: 0 }));
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 5 }), []) ?? []) {
      safe(() => p.applyDamage(3, { cause: EntityDamageCause.magic }));
      const away = V.norm(V.sub(p.location, e.location));
      setVelocity(p, { x: away.x * 1.1, y: 0.4, z: away.z * 1.1 });
    }
  }
}

function tickSymbiote(e: Entity) {
  const t = system.currentTick;
  if (t % 20 === 0) particle(e.dimension, 'spidey:goo', V.add(e.location, { x: 0, y: 0.4, z: 0 }));
  // it never stays in water or lava (or stuck in a bubble column): it crawls out onto dry ground nearby
  if (t % 10 !== 0) return;
  const here = safe(() => e.dimension.getBlock(e.location));
  const wet = safe(() => e.isInWater, false) || !!here?.isLiquid || here?.typeId === 'minecraft:bubble_column';
  if (!wet) return;
  const dryAt = dryGroundNear(e.dimension, e.location);
  if (dryAt) {
    particle(e.dimension, 'spidey:goo', e.location);
    safe(() => e.teleport(dryAt));
    particle(e.dimension, 'spidey:goo', dryAt);
  } else {
    safe(() => e.applyImpulse({ x: 0, y: 0.4, z: 0 }));
  }
}

/** The nearest spot within 8 blocks that has solid, non-liquid ground and air above it. */
export function dryGroundNear(dim: Dimension, at: Vector3): Vector3 | undefined {
  for (let r = 1; r <= 8; r++) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const x = Math.floor(at.x + Math.cos(a) * r), z = Math.floor(at.z + Math.sin(a) * r);
      const top = safe(() => dim.getTopmostBlock({ x, z }, Math.floor(at.y) + 6));
      if (!top || top.isLiquid || top.typeId === 'minecraft:magma' || Math.abs(top.location.y - at.y) > 8) continue;
      const above = safe(() => dim.getBlock({ x, y: top.location.y + 1, z }));
      if (above && (above.isLiquid || !above.isAir)) continue;
      return { x: x + 0.5, y: top.location.y + 1, z: z + 0.5 };
    }
  }
  return undefined;
}

const TICKERS: Record<string, (e: Entity) => void> = {
  'spidey:wolverine': tickWolverine,
  'spidey:deadpool': tickDeadpool,
  'spidey:venom': tickVenom,
  'spidey:incursion_core': tickCore,
  'spidey:thug': tickHench,
  'spidey:symbiote': tickSymbiote,
};

const DIMS = ['overworld', 'nether', 'the_end', CITY_DIM, BATTLE_DIM];

export function tickBosses() {
  for (const id of DIMS) {
    const dim: Dimension = world.getDimension(id);
    for (const type of Object.keys(TICKERS)) {
      const list = safe(() => dim.getEntities({ type }), []) ?? [];
      for (const e of list) {
        try {
          TICKERS[type](e);
        } catch (err) {
          console.warn(`[spidey] ${type} brain error: ${err}`);
        }
      }
    }
  }
}

export function onBossHurt(e: Entity, attacker?: Entity, amount = 0) {
  const b = brain(e);
  b.lastHurt = system.currentTick;
  const fromPlayer = attacker?.typeId === 'minecraft:player';
  if (e.typeId === 'spidey:wolverine' && fromPlayer && amount > 0 && b.guardUntil > system.currentTick) {
    // caught in the counter stance: the hit glances off and he answers
    heal(e, amount);
    wolverineCounter(e, b, attacker as Player);
    return;
  }
  if (e.typeId === 'spidey:venom' && fromPlayer && b.grab && attacker!.id === b.grabId) {
    b.grabHits++;
    particle(e.dimension, 'spidey:hit_spark', V.add(e.location, { x: 0, y: 2, z: 0 }));
    if (b.grabHits >= 3) {
      b.grab = 0;
      if (bdebug.on) console.warn('[spidey] boss move broke-free');
      safe(() => e.setDynamicProperty('spidey:stun', system.currentTick + 40));
      anim(e, b, 4, 40);
      sound(e.dimension, 'spidey.roar', e.location, 1.6, 1.4);
      const away = flatTo(e.location, attacker!.location);
      setVelocity(attacker as Player, { x: away.x * 0.8, y: 0.4, z: away.z * 0.8 });
      safe(() => (attacker as Player).onScreenDisplay.setTitle(' ', { subtitle: '§aBroke free!', fadeInDuration: 0, stayDuration: 20, fadeOutDuration: 6 }));
    }
  }
  if (e.typeId === 'spidey:wolverine' && fromPlayer && amount > 0 && !b.combo && !b.lunging && !b.leaping && !stunned(e)) {
    // blocks with crossed claws (more often when calm), then counters
    const facing = V.dot(V.norm(V.sub(attacker!.location, e.location)), e.getViewDirection()) > 0.3;
    if (facing && Math.random() < (b.phase ? 0.12 : 0.25)) {
      heal(e, amount * 0.7);
      anim(e, b, A_GUARD, 8);
      sound(e.dimension, 'spidey.snikt', e.location, 1.4, 1.6);
      particle(e.dimension, 'spidey:hit_spark', V.add(e.location, { x: 0, y: 1.4, z: 0 }));
      if (Math.random() < 0.3) say(e, '§eWolverine:', 'Nice try.');
      b.next.combo = system.currentTick + 4;
    }
  }
  if (e.typeId === 'spidey:deadpool') {
    if (b.snack) {
      b.snack = 0;
      say(e, '§cDeadpool:', 'RUDE! That was my snack!');
    }
    // caught mid-dance: hurts more
    if (b.dance && amount > 0) {
      const hp = healthOf(e);
      if (hp && hp.currentValue > amount * 0.5) safe(() => hp.setCurrentValue(hp.currentValue - amount * 0.5));
    }
  }
  if (e.typeId === 'spidey:deadpool' && attacker?.typeId === 'minecraft:player' && Math.random() < 0.08) {
    b.quipAt = 0;
  }
  if (e.typeId === 'spidey:venom' && stunned(e)) {
    // the bell's toll leaves it vulnerable
    const hp = healthOf(e);
    if (hp && hp.currentValue > 3) safe(() => hp.setCurrentValue(hp.currentValue - 3));
  }
}

export function onBossDeath(type: string, at: Vector3, dim: Dimension) {
  if (type === 'spidey:venom') {
    particle(dim, 'spidey:goo', at);
    sound(dim, 'spidey.symbiote', at, 2, 0.6);
    for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 64 }), []) ?? []) {
      tell(p, '§fThe symbiote shrieks and dissolves into the ground. §7(For now.)');
      const d = data(p);
      d.stats.bosses++;
    }
  }
  if (type === 'spidey:wolverine' || type === 'spidey:deadpool') {
    particle(dim, 'spidey:glitch', at);
    for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 80 }), []) ?? []) data(p).stats.bosses++;
  }
}
