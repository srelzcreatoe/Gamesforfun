import { Dimension, Entity, EntityDamageCause, Player, system, Vector3, world } from '@minecraft/server';
import { data } from './data';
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
}

const brains = new Map<string, Brain>();

function brain(e: Entity): Brain {
  let b = brains.get(e.id);
  if (!b) {
    const t = system.currentTick;
    b = { next: { leap: t + 80, gun: t + 60, blink: t + 200, pull: t + 100, roar: t + 40, spawn: t + 60, pulse: t + 80 },
      lastHurt: 0, phase: 0, animUntil: 0, leaping: 0, quipAt: t + 300 };
    brains.set(e.id, b);
  }
  return b;
}

export function forgetBrain(id: string) {
  brains.delete(id);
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

// ------------------------------------------------------------------ individual brains
function tickWolverine(e: Entity) {
  const b = brain(e);
  const t = system.currentTick;
  const target = nearestPlayer(e, 40);
  if (b.animUntil && t > b.animUntil) {
    safe(() => e.setProperty('spidey:anim', 0));
    b.animUntil = 0;
  }
  // healing factor
  if (t - b.lastHurt > 60 && t % 10 === 0) {
    heal(e, 2);
    if (hpFrac(e) < 1) particle(e.dimension, 'spidey:glow', V.add(e.location, { x: 0, y: 1, z: 0 }));
  }
  if (b.phase === 0 && hpFrac(e) < 0.4) {
    b.phase = 1;
    anim(e, b, 2, 40);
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
  if (b.leaping) {
    if (t - b.leaping > 6 && safe(() => e.isOnGround)) {
      b.leaping = 0;
      slam(e, b, b.phase ? 8 : 6, 3.5);
      sound(e.dimension, 'spidey.slash', e.location, 1.5, 0.9);
    }
    return;
  }
  if (t > b.next.leap && dist > 4 && dist < 18) {
    b.next.leap = t + (b.phase ? 70 : 110) + Math.floor(rand(0, 40));
    sound(e.dimension, 'spidey.snikt', e.location, 2, rand(0.9, 1.1));
    leap(e, b, target.location);
  }
}

function tickDeadpool(e: Entity) {
  const b = brain(e);
  const t = system.currentTick;
  const target = nearestPlayer(e, 40);
  if (b.animUntil && t > b.animUntil) {
    safe(() => e.setProperty('spidey:anim', 0));
    b.animUntil = 0;
  }
  if (t - b.lastHurt > 80 && t % 20 === 0) heal(e, 2);
  if (!target) return;
  quip(e, b, DEADPOOL_QUIPS, '§cDeadpool:');
  const dist = V.dist(target.location, e.location);
  // pistols
  if (t > b.next.gun && dist > 4.5 && dist < 30) {
    b.next.gun = t + 70 + Math.floor(rand(0, 40));
    anim(e, b, 3, 24);
    for (let i = 0; i < 3; i++) {
      system.runTimeout(() => {
        if (!valid(e) || !valid(target)) return;
        const from = V.add(e.location, { x: 0, y: 1.5, z: 0 });
        const aim = V.norm(V.sub(V.add(target.location, { x: rand(-0.3, 0.3), y: 1.0, z: rand(-0.3, 0.3) }), from));
        const bullet = safe(() => e.dimension.spawnEntity('spidey:bullet', V.add(from, V.mul(aim, 0.9))));
        const proj = bullet && safe(() => bullet.getComponent('minecraft:projectile'));
        if (proj) {
          proj.owner = e;
          proj.shoot(V.mul(aim, 2.6), { uncertainty: 1.5 });
        }
        sound(e.dimension, 'spidey.gunshot', from, 1.5, rand(0.9, 1.15));
      }, 6 + i * 5);
    }
  }
  // teleport behind the target
  if (t > b.next.blink && dist < 24) {
    b.next.blink = t + 180 + Math.floor(rand(0, 80));
    const behind = V.sub(target.location, V.mul(V.norm({ ...target.getViewDirection(), y: 0 }), 2.2));
    particle(e.dimension, 'spidey:glitch', e.location);
    sound(e.dimension, 'spidey.teleport', e.location, 1.5, 1.3);
    if (safe(() => e.tryTeleport(behind, { checkForBlocks: true, keepVelocity: false }))) {
      particle(e.dimension, 'spidey:glitch', behind);
      sound(e.dimension, 'spidey.slash', behind, 1.2, 1.1);
    }
  }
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
  if (shield) {
    // summon variant thugs to defend while the guardians fight
    if (t > b.next.spawn) {
      b.next.spawn = t + 240;
      const thugs = safe(() => e.dimension.getEntities({ type: 'spidey:thug', location: e.location, maxDistance: 40 }), []) ?? [];
      const anyone = safe(() => e.dimension.getPlayers({ location: e.location, maxDistance: 36 }), []) ?? [];
      if (anyone.length && thugs.length < 3) {
        for (let i = 0; i < 2; i++) {
          const ang = Math.random() * Math.PI * 2;
          const at = { x: e.location.x + Math.cos(ang) * 8, y: e.location.y - 23, z: e.location.z + Math.sin(ang) * 8 };
          const th = safe(() => e.dimension.spawnEntity('spidey:thug', at));
          if (th) particle(e.dimension, 'spidey:glitch', at);
        }
      }
    }
    return;
  }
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

function tickThug(e: Entity) {
  if (system.currentTick % 40 === 0 && Math.random() < 0.3) particle(e.dimension, 'spidey:glitch', e.location);
}

function tickSymbiote(e: Entity) {
  if (system.currentTick % 20 === 0) particle(e.dimension, 'spidey:goo', V.add(e.location, { x: 0, y: 0.4, z: 0 }));
}

const TICKERS: Record<string, (e: Entity) => void> = {
  'spidey:wolverine': tickWolverine,
  'spidey:deadpool': tickDeadpool,
  'spidey:venom': tickVenom,
  'spidey:incursion_core': tickCore,
  'spidey:thug': tickThug,
  'spidey:symbiote': tickSymbiote,
};

const DIMS = ['overworld', 'nether', 'the_end'];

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

export function onBossHurt(e: Entity, attacker?: Entity) {
  const b = brain(e);
  b.lastHurt = system.currentTick;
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
