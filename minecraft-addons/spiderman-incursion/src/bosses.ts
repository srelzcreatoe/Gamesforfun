import { Dimension, Entity, EntityDamageCause, Player, system, Vector3, world } from '@minecraft/server';
import { data } from './data';
import { CITY_DIM } from './dims';
import { forgetHench, tickHench } from './enemies';
import { setVelocity } from './powers';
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
}

const brains = new Map<string, Brain>();

function brain(e: Entity): Brain {
  let b = brains.get(e.id);
  if (!b) {
    const t = system.currentTick;
    b = { next: { leap: t + 80, gun: t + 60, blink: t + 200, pull: t + 100, roar: t + 40, spawn: t + 60, pulse: t + 80,
      combo: t + 20, lunge: t + 50, nade: t + 140, dance: t + 300 },
      lastHurt: 0, phase: 0, animUntil: 0, leaping: 0, quipAt: t + 300, combo: 0, comboAt: 0, lunging: 0,
      surged: false, snack: 0, snacked: false, dance: 0 };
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

const DEADPOOL_QUIPS = [
  'Is this thing on? Hello, person holding the phone!',
  'Fun fact: I wrote half of this boss fight myself.',
  'Swinging around like that? Show-off. I have a teleporter belt, which is cheating, which is better.',
  'Hey Logan, should we tell the kid this is a multiverse thing? ...No? Cool.',
  'You know these blocks are cubes, right? Everything is cubes. My face is cubes. Don\'t look at my face.',
  'Pew pew! Sorry, the sound effects guy quit.',
  'Somebody check if I\'m still rated for all ages.',
  'If you web my mouth shut I\'ll just narrate in my head. LOUDER.',
];
const WOLVERINE_QUIPS = [
  'Hold still, bub.', 'Stop bouncin\' around!', 'I\'ve been doin\' this longer than you\'ve been alive.',
  'Webs? Seriously?', 'Heal factor, kid. You can\'t outlast me.',
];

function quip(e: Entity, b: Brain, lines: string[], who: string) {
  if (system.currentTick < b.quipAt) return;
  b.quipAt = system.currentTick + 400 + Math.floor(rand(0, 300));
  const msg = `${who}§f "${pick(lines)}"`;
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
  quip(e, b, WOLVERINE_QUIPS, '§eWolverine:');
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

// ------------------------------------------------------------------ Deadpool
// Unpredictable: katana combos with a spinning finisher, gun-kata bursts from both pistols, a
// teleport belt that drops him behind you for a backstab, grenades, mid-fight dance breaks that
// leave him wide open, a chimichanga break to heal, and "Maximum Effort" below 40%.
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
    say(e, '§cDeadpool:', 'Maximum... EFFORT!');
    for (const p of safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 48 }), []) ?? []) {
      safe(() => p.onScreenDisplay.setTitle('', { subtitle: '§cMAXIMUM EFFORT', fadeInDuration: 5, stayDuration: 40, fadeOutDuration: 10 }));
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
  quip(e, b, DEADPOOL_QUIPS, '§cDeadpool:');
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
  // Maximum Effort: three teleport slashes in a row from different sides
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
    }
  }
  if (b.leaping) {
    if (t - b.leaping > 6 && safe(() => e.isOnGround)) {
      b.leaping = 0;
      slam(e, b, 7, 4);
    }
    return;
  }
  // tendril grab: yank the player in
  if (t > b.next.pull && dist > 5 && dist < 18) {
    b.next.pull = t + 120 + Math.floor(rand(0, 60));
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

const DIMS = ['overworld', 'nether', 'the_end', CITY_DIM];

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
