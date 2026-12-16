import { EntityDamageCause, Entity, Player, system, Vector3 } from '@minecraft/server';
import { data, PData, save } from './data';
import { act } from './pose';
import { addFocus, hostilesNear, isShootable, setVelocity, state, webbedLevel } from './powers';
import { addXp, rank } from './stats';
import { worn } from './suits';
import { actionbar, cmd, particle, psound, rand, safe, sound, V, valid, yawDir } from './util';

/**
 * Melee: every punch with powers is part of a combo.
 *  - ground string: jab, hook, kick, then a launching uppercut finisher
 *  - sneak + hit: launcher (knocks the enemy into the air, you follow them up)
 *  - in the air: juggling kicks keep you and the enemy up
 *  - sneak + hit on a fully webbed enemy: spin and throw them
 *  - sneak + hit with a full Focus bar on an enemy under half health: Takedown
 */
interface Combo {
  n: number;
  last: number;
  target?: string;
}

const combos = new Map<string, Combo>();
const COMBO_WINDOW = 36;
const GROUND = ['jab', 'hook', 'kick', 'uppercut'];
const AIR = ['kick', 'spin_kick', 'hook', 'kick'];

function symbiote(p: Player, d: PData) {
  return d.bonded || worn(p).full === 'black';
}

function hpOf(e: Entity) {
  const h = safe(() => e.getComponent('minecraft:health'));
  return h ? { cur: h.currentValue, max: h.effectiveMax } : undefined;
}

function isBoss(e: Entity) {
  return safe(() => e.matches({ families: ['spidey_boss'] }), false) === true || e.typeId === 'spidey:venom';
}

function hurt(p: Player, e: Entity, amount: number) {
  safe(() => e.applyDamage(amount, { cause: EntityDamageCause.entityAttack, damagingEntity: p }));
}

/** Extra damage lands after the target's hit-cooldown, so it is never swallowed by invulnerability frames. */
function hurtLater(p: Player, e: Entity, amount: number, ticks = 11) {
  system.runTimeout(() => {
    if (valid(e) && valid(p)) hurt(p, e, amount);
  }, ticks);
}

function knock(e: Entity, dir: Vector3, h: number, v: number) {
  system.run(() => {
    if (valid(e)) safe(() => e.applyKnockback({ x: dir.x * h, z: dir.z * h }, v));
  });
}

export function onMeleeHit(p: Player, target: Entity) {
  const d = data(p);
  if (!d.powers || !valid(target) || !isShootable(target)) return;
  const s = state(p);
  const now = system.currentTick;
  let c = combos.get(p.id);
  if (!c || now - c.last > COMBO_WINDOW) c = { n: 0, last: now };
  c.n++;
  c.last = now;
  c.target = target.id;
  combos.set(p.id, c);

  const sym = symbiote(p, d);
  const str = rank(d, 'strength', sym);
  const kbScale = 1 + str * 0.12;
  const dir = V.norm({ x: target.location.x - p.location.x, y: 0, z: target.location.z - p.location.z });
  const hp = hpOf(target);
  const boss = isBoss(target);
  const spark = sym ? 'spidey:hit_spark_dark' : 'spidey:hit_spark';
  const hitAt = V.add(target.location, { x: 0, y: 1.1, z: 0 });

  // Takedown
  if (p.isSneaking && s.focus >= 100 && hp && hp.cur <= hp.max * 0.5) {
    s.focus = 0;
    takedown(p, target, d, boss, dir);
    return;
  }
  // Web throw: grab a webbed-up enemy and hurl them
  if (p.isSneaking && webbedLevel(target) >= 3 && !boss) {
    act(p, 'throw');
    const f = yawDir(p.getRotation().y);
    knock(target, f, 2.4 * kbScale, 0.6);
    hurtLater(p, target, 6 + str * 0.6, 14);
    sound(p.dimension, 'spidey.whoosh', p.location, 1, 0.8);
    particle(p.dimension, 'spidey:wrap', hitAt);
    addFocus(p, 10);
    comboText(p, c.n, 'WEB THROW');
    return;
  }
  // Launcher
  if (p.isSneaking && p.isOnGround) {
    act(p, 'uppercut');
    knock(target, dir, 0.15, boss ? 0.45 : 1.05);
    system.runTimeout(() => {
      if (valid(p)) setVelocity(p, { x: dir.x * 0.25, y: 1.0, z: dir.z * 0.25 });
    }, 2);
    particle(p.dimension, spark, hitAt);
    sound(p.dimension, 'spidey.punch', hitAt, 1, 0.8);
    addFocus(p, 8);
    comboText(p, c.n, 'LAUNCHER');
    return;
  }
  // Air combo
  if (!p.isOnGround) {
    const move = AIR[(c.n - 1) % AIR.length];
    act(p, move);
    const finisher = c.n % 4 === 0;
    if (finisher) {
      knock(target, dir, 1.4 * kbScale, -0.9);
      hurtLater(p, target, 3 + str * 0.4);
      sound(p.dimension, 'spidey.heavy_impact', hitAt, 0.8, 1.3);
    } else {
      knock(target, dir, 0.12, boss ? 0.1 : 0.32);
      system.run(() => {
        if (valid(p)) setVelocity(p, { x: dir.x * 0.05, y: 0.3, z: dir.z * 0.05 });
      });
      sound(p.dimension, 'spidey.kick_hit', hitAt, 0.9, rand(1.0, 1.2));
    }
    particle(p.dimension, spark, hitAt);
    addFocus(p, 6);
    comboText(p, c.n, finisher ? 'SPIKE' : 'AIR');
    return;
  }
  // Ground string
  const move = GROUND[(c.n - 1) % GROUND.length];
  act(p, move);
  if (move === 'uppercut') {
    knock(target, dir, 0.9 * kbScale, boss ? 0.35 : 0.75);
    hurtLater(p, target, 2 + str * 0.5);
    particle(p.dimension, spark, hitAt);
    particle(p.dimension, 'spidey:shockwave', target.location);
    sound(p.dimension, 'spidey.heavy_impact', hitAt, 0.8, 1.2);
    if (str >= 6) safe(() => cmd(p, 'camerashake add @s 0.15 0.2 positional'));
    addFocus(p, 8);
    addXp(p, 1);
  } else {
    knock(target, dir, (move === 'kick' ? 0.75 : 0.4) * kbScale, 0.2);
    particle(p.dimension, spark, hitAt);
    sound(p.dimension, move === 'kick' ? 'spidey.kick_hit' : 'spidey.punch', hitAt, 0.9, rand(0.95, 1.15));
    addFocus(p, 5);
  }
  comboText(p, c.n);
}

function comboText(p: Player, n: number, move?: string) {
  if (n < 2 && !move) return;
  const s = state(p);
  const color = n >= 15 ? '§6' : n >= 8 ? '§e' : '§f';
  const focus = Math.floor(s.focus / 10);
  const bar = `§6${'■'.repeat(focus)}§8${'■'.repeat(10 - focus)}`;
  actionbar(p, `${color}§l${n}x COMBO${move ? ` §r§c${move}` : ''} §r§7FOCUS ${bar}`);
  s.lastAlert = system.currentTick;
  if (n > 0 && n % 10 === 0) {
    psound(p, 'spidey.combo', 0.8, 1 + Math.min(0.5, n / 60));
    addXp(p, 3);
  }
}

function takedown(p: Player, target: Entity, d: PData, boss: boolean, dir: Vector3) {
  const sym = symbiote(p, d);
  const str = rank(d, 'strength', sym);
  act(p, 'takedown');
  sound(p.dimension, 'spidey.combo', p.location, 1, 0.8);
  safe(() => p.camera.fade({ fadeColor: { red: 1, green: 1, blue: 1 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.05, fadeOutTime: 0.3 } }));
  setVelocity(p, { x: 0, y: 0.55, z: 0 });
  knock(target, dir, 0.1, 0.8);
  system.runTimeout(() => {
    if (!valid(target) || !valid(p)) return;
    const at = target.location;
    const hp = hpOf(target);
    const dmg = boss ? 18 + str * 1.5 + (sym ? 10 : 0) : (hp?.cur ?? 40) + 20;
    hurt(p, target, dmg);
    safe(() => target.applyKnockback({ x: dir.x * 1.2, z: dir.z * 1.2 }, -1.2));
    particle(p.dimension, sym ? 'spidey:shockwave_dark' : 'spidey:shockwave', at);
    particle(p.dimension, sym ? 'spidey:hit_spark_dark' : 'spidey:hit_spark', V.add(at, { x: 0, y: 1, z: 0 }));
    particle(p.dimension, 'spidey:web_burst', at);
    sound(p.dimension, 'spidey.heavy_impact', at, 1.3, 0.8);
    cmd(p, 'camerashake add @s 0.4 0.3 positional');
    actionbar(p, '§6§lTAKEDOWN!');
    state(p).lastAlert = system.currentTick;
    addXp(p, 10, 'Takedown');
  }, 9);
}

// ------------------------------------------------------------------ symbiote powers
const symReady = new Map<string, { lash: number; surge: number }>();

export function useSymbiotePower(p: Player) {
  const d = data(p);
  if (!d.powers || !symbiote(p, d)) {
    actionbar(p, '§8Nothing answers. §7(Bond with the symbiote or wear the full Symbiote Suit.)');
    return;
  }
  const s = state(p);
  const now = system.currentTick;
  let r = symReady.get(p.id);
  if (!r) {
    r = { lash: 0, surge: 0 };
    symReady.set(p.id, r);
  }
  if (p.isSneaking) {
    if (now < r.surge) {
      actionbar(p, `§8Symbiote Surge recharging: §f${Math.ceil((r.surge - now) / 20)}s`);
      return;
    }
    if (s.focus < 50) {
      actionbar(p, '§8Symbiote Surge needs §6half a Focus bar§8. Land some hits first.');
      return;
    }
    s.focus -= 50;
    r.surge = now + 300;
    surge(p, d);
    return;
  }
  if (now < r.lash) return;
  r.lash = now + 24;
  lash(p, d);
}

function lash(p: Player, d: PData) {
  act(p, 'tendril_lash');
  sound(p.dimension, 'spidey.tendril', p.location, 1, rand(0.9, 1.1));
  const c = V.add(p.location, { x: 0, y: 1.2, z: 0 });
  const str = rank(d, 'strength', true);
  const look = p.getViewDirection();
  const targets = hostilesNear(p, c, 6).filter((e) => {
    const to = V.norm(V.sub(e.location, p.location));
    return V.dot({ x: to.x, y: 0, z: to.z }, { x: look.x, y: 0, z: look.z }) > -0.2;
  });
  for (let i = 0; i < 6; i++) {
    const a = p.getRotation().y + (i - 2.5) * 22;
    const dir = yawDir(a);
    particle(p.dimension, 'spidey:tendril', V.add(c, V.mul(dir, 1.5 + (i % 2))));
  }
  for (const e of targets) {
    const to = V.add(e.location, { x: 0, y: 1, z: 0 });
    particle(p.dimension, 'spidey:tendril', to);
    particle(p.dimension, 'spidey:hit_spark_dark', to);
    hurt(p, e, 7 + str * 0.6);
    const out = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
    safe(() => e.applyKnockback({ x: out.x * 1.3, z: out.z * 1.3 }, 0.4));
  }
  if (targets.length) {
    addFocus(p, 4 + targets.length * 2);
    d.corruption = Math.min(100, d.corruption + 0.5);
    save(p);
  }
}

function surge(p: Player, d: PData) {
  act(p, 'surge');
  sound(p.dimension, 'spidey.surge', p.location, 1.3, 1);
  setVelocity(p, { x: 0, y: 0.45, z: 0 });
  particle(p.dimension, 'spidey:goo_spiral', p.location);
  safe(() => p.camera.fade({ fadeColor: { red: 0, green: 0, blue: 0 }, fadeTime: { fadeInTime: 0.1, holdTime: 0.1, fadeOutTime: 0.4 } }));
  system.runTimeout(() => {
    if (!valid(p)) return;
    const str = rank(d, 'strength', true);
    particle(p.dimension, 'spidey:shockwave_dark', p.location);
    particle(p.dimension, 'spidey:shockwave_dark', V.add(p.location, { x: 0, y: 1, z: 0 }));
    for (let i = 0; i < 10; i++) {
      const dir = yawDir(i * 36);
      particle(p.dimension, 'spidey:tendril', V.add(p.location, V.add(V.mul(dir, rand(2, 6)), { x: 0, y: rand(0.3, 2), z: 0 })));
    }
    sound(p.dimension, 'spidey.heavy_impact', p.location, 1.5, 0.6);
    cmd(p, 'camerashake add @s 0.5 0.5 positional');
    for (const e of hostilesNear(p, p.location, 8 + str * 0.3)) {
      const out = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
      hurt(p, e, 16 + str * 1.2);
      safe(() => e.applyKnockback({ x: out.x * 2.2, z: out.z * 2.2 }, 0.8));
      safe(() => e.addEffect('weakness', 100, { amplifier: 1, showParticles: false }));
    }
    d.corruption = Math.min(100, d.corruption + 3);
    save(p);
    addXp(p, 4);
  }, 10);
}

export function dropCombat(id: string) {
  combos.delete(id);
  symReady.delete(id);
}

/** Hero XP for defeating an enemy. */
export function killXp(p: Player, dead: Entity | undefined, maxHp: number, boss: boolean) {
  void dead;
  const xp = boss ? 150 : 5 + maxHp / 4;
  addXp(p, xp, boss ? 'Boss defeated' : undefined);
  addFocus(p, boss ? 30 : 6);
}

