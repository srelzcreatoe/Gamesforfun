import { EntityDamageCause, Entity, Player, system, Vector3 } from '@minecraft/server';
import { damageMult } from './buffs';
import { data, PData } from './data';
import { hasSkill } from './perks';
import { act } from './pose';
import { addFocus, aimTarget, diveSlam, hostilesNear, isShootable, setVelocity, state, webbedLevel } from './powers';
import { addXp, knockScale, meleeBonus } from './stats';
import { symActive } from './suits';
import { actionbar, cmd, effect, particle, psound, rand, safe, sound, V, valid, yawDir } from './util';

/**
 * Melee. Every punch with powers is part of a combo, and every hit deals extra damage from your
 * Strength points (shown as a floating number):
 *  - ground string: jab, hook, kick, then a launching uppercut finisher
 *  - sneak + hit: launcher (knocks the enemy into the air, you follow them up)
 *  - in the air: juggling kicks keep you and the enemy up; every 4th hit spikes them down
 *  - sneak + hit on a fully webbed enemy: spin and throw them
 *  - sneak + hit with a full Focus bar on an enemy under half health: Takedown
 * The Spider Strike ability does the same moves from a button: it dashes to the nearest enemy.
 */
interface Combo {
  n: number;
  last: number;
  target?: string;
}

const combos = new Map<string, Combo>();
const comboWindow = (d: PData) => (hasSkill(d, 'combo_master') ? 54 : 36);

/** The running combo count (0 once the combo has dropped). */
export function comboCount(p: Player): number {
  const c = combos.get(p.id);
  if (!c) return 0;
  return system.currentTick - c.last > comboWindow(data(p)) ? 0 : c.n;
}
const GROUND = ['jab', 'hook', 'kick', 'jab', 'spin_kick', 'uppercut'];
const AIR = ['kick', 'spin_kick', 'hook', 'kick'];

function symbiote(p: Player, d: PData) {
  return symActive(p, d);
}

function hpOf(e: Entity) {
  const h = safe(() => e.getComponent('minecraft:health'));
  return h ? { cur: h.currentValue, max: h.effectiveMax } : undefined;
}

function isBoss(e: Entity) {
  return safe(() => e.matches({ families: ['spidey_boss'] }), false) === true || e.typeId === 'spidey:venom';
}

/** A floating damage number above whatever was hit. */
export function popup(e: Entity, amount: number, color = '§f') {
  const dim = safe(() => e.dimension);
  const at = safe(() => e.location);
  if (!dim || !at) return;
  const h = safe(() => e.getComponent('minecraft:collision_box'));
  void h;
  const start = V.add(at, { x: rand(-0.4, 0.4), y: 2.1, z: rand(-0.4, 0.4) });
  const tag = safe(() => dim.spawnEntity('spidey:popup', start));
  if (!tag) return;
  safe(() => (tag.nameTag = `${color}§l${amount >= 10 ? Math.round(amount) : Math.round(amount * 10) / 10}`));
  let t = 0;
  const id = system.runInterval(() => {
    t++;
    if (!valid(tag) || t > 14) {
      system.clearRun(id);
      if (valid(tag)) safe(() => tag.remove());
      return;
    }
    safe(() => tag.teleport(V.add(start, { x: 0, y: t * 0.06, z: 0 })));
  }, 1);
}

export function hurt(p: Player, e: Entity, amount: number, color = '§e') {
  if (amount <= 0) return;
  const ok = safe(() => e.applyDamage(amount, { cause: EntityDamageCause.entityAttack, damagingEntity: p }), false);
  if (ok) popup(e, amount, color);
}

/** Extra damage lands after the target's hit-cooldown, so it is never swallowed by invulnerability frames. */
function hurtLater(p: Player, e: Entity, amount: number, ticks = 10, color = '§e') {
  system.runTimeout(() => {
    if (valid(e) && valid(p)) hurt(p, e, amount, color);
  }, ticks);
}

function knock(e: Entity, dir: Vector3, h: number, v: number) {
  system.run(() => {
    if (valid(e)) safe(() => e.applyKnockback({ x: dir.x * h, z: dir.z * h }, v));
  });
}

export interface HitOptions {
  /** the hit came from the Spider Strike button, not a real punch: deal the base damage too */
  ability?: boolean;
  /** force the launcher (Spider Strike + sneak) */
  launcher?: boolean;
  /** a real punch thrown while holding Spider Strike: the full Strike hit, double the bonus damage */
  strike?: boolean;
}

/**
 * A heavy hit: a flash at the point of impact, a screen shake, and a two-tick freeze on the target
 * (hit-stop) before the knockback sends it flying.
 */
function heavyImpact(p: Player, target: Entity, at: Vector3, sym: boolean, launch: () => void, shake = 0.22) {
  particle(p.dimension, 'spidey:impact_flash', at);
  particle(p.dimension, sym ? 'spidey:hit_spark_dark' : 'spidey:hit_spark', at);
  particle(p.dimension, sym ? 'spidey:shockwave_dark' : 'spidey:shockwave', target.location);
  sound(p.dimension, 'spidey.heavy_impact', at, 1, rand(1.0, 1.25));
  safe(() => cmd(p, `camerashake add @s ${shake} 0.14 positional`));
  if (valid(target)) {
    safe(() => target.clearVelocity());
    effect(target, 'slowness', 3, 9);
  }
  system.runTimeout(launch, 2);
}

export function onMeleeHit(p: Player, target: Entity, o: HitOptions = {}) {
  const d = data(p);
  if (!d.powers || !valid(target) || !isShootable(target)) return;
  const s = state(p);
  const now = system.currentTick;
  let c = combos.get(p.id);
  if (!c || now - c.last > comboWindow(d)) c = { n: 0, last: now };
  c.n++;
  c.last = now;
  c.target = target.id;
  combos.set(p.id, c);

  const sym = symbiote(p, d);
  // the first hit after a perfect dodge is a counter: heavier, and it always staggers
  const counter = now <= s.counterUntil;
  if (counter) s.counterUntil = 0;
  const bonus = meleeBonus(d, sym) * damageMult(p, d, target) * (counter ? 1.6 : 1);
  const kbScale = knockScale(d, sym);
  const dir = V.norm({ x: target.location.x - p.location.x, y: 0, z: target.location.z - p.location.z });
  const hp = hpOf(target);
  const boss = isBoss(target);
  const spark = sym ? 'spidey:hit_spark_dark' : 'spidey:hit_spark';
  const hitAt = V.add(target.location, { x: 0, y: 1.1, z: 0 });
  const color = sym ? '§5' : '§e';
  // a real punch already dealt the fist damage; the extra lands once the hit cooldown is over
  const deal = (mult: number, delay = 10) => {
    const amount = bonus * mult * (o.strike ? 2 : 1) + (o.ability ? 1 : 0) + (o.strike ? 2 : 0);
    if (o.ability) hurt(p, target, amount, color);
    else hurtLater(p, target, amount, delay, color);
  };
  const sneak = o.launcher ?? p.isSneaking;

  // Takedown
  const need = hasSkill(d, 'takedown_plus') ? 75 : 100;
  if (sneak && s.focus >= need && hp && hp.cur <= hp.max * 0.5) {
    s.focus -= need;
    takedown(p, target, d, boss, dir);
    return;
  }
  // Web throw: grab a webbed-up enemy and hurl them
  if (sneak && webbedLevel(target) >= 3 && !boss) {
    act(p, 'throw');
    const f = yawDir(p.getRotation().y);
    knock(target, f, 2.4 * kbScale, 0.6);
    deal(1.6, 14);
    sound(p.dimension, 'spidey.whoosh', p.location, 1, 0.8);
    particle(p.dimension, 'spidey:wrap', hitAt);
    addFocus(p, 10);
    comboText(p, c.n, 'WEB THROW');
    return;
  }
  // Launcher
  if (sneak && p.isOnGround) {
    act(p, 'uppercut');
    const big = hasSkill(d, 'launcher_plus');
    knock(target, dir, 0.15, boss ? 0.45 : big ? 1.25 : 1.05);
    deal(0.8, 4);
    if (big) hurtLater(p, target, 4, 12, color);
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
    if (finisher || counter) {
      deal(1.5);
      heavyImpact(p, target, hitAt, sym, () => knock(target, dir, 1.4 * kbScale, -0.9));
    } else {
      knock(target, dir, 0.12, boss ? 0.1 : 0.32);
      deal(0.8);
      system.run(() => {
        if (valid(p)) setVelocity(p, { x: dir.x * 0.05, y: 0.3, z: dir.z * 0.05 });
      });
      sound(p.dimension, 'spidey.kick_hit', hitAt, 0.9, rand(1.0, 1.2));
    }
    particle(p.dimension, spark, hitAt);
    addFocus(p, 6);
    comboText(p, c.n, counter ? 'COUNTER' : finisher ? 'SPIKE' : 'AIR');
    return;
  }
  // Ground string
  const move = GROUND[(c.n - 1) % GROUND.length];
  act(p, move);
  if (move === 'uppercut' || counter) {
    deal(1.6);
    heavyImpact(p, target, hitAt, sym, () => knock(target, dir, 0.9 * kbScale, boss ? 0.35 : 0.75));
    addFocus(p, counter ? 15 : 8);
    addXp(p, counter ? 3 : 1);
  } else if (move === 'spin_kick') {
    knock(target, dir, 1.0 * kbScale, 0.3);
    deal(1.3);
    particle(p.dimension, 'spidey:fx_slash_white', hitAt);
    particle(p.dimension, 'spidey:impact_flash', hitAt);
    particle(p.dimension, spark, hitAt);
    sound(p.dimension, 'spidey.kick_hit', hitAt, 1, 0.85);
    sound(p.dimension, 'spidey.whoosh', p.location, 0.6, 1.3);
    addFocus(p, 6);
  } else {
    knock(target, dir, (move === 'kick' ? 0.75 : 0.4) * kbScale, 0.2);
    deal(move === 'kick' ? 1.2 : 1);
    particle(p.dimension, spark, hitAt);
    sound(p.dimension, move === 'kick' ? 'spidey.kick_hit' : 'spidey.punch', hitAt, 0.9, rand(0.95, 1.15));
    addFocus(p, 5);
  }
  comboText(p, c.n, counter ? 'COUNTER' : undefined);
}

// ------------------------------------------------------------------ Spider Strike ability
const strikeBusy = new Map<string, number>();

/**
 * Spider Strike: dash to the enemy nearest to where you look and hit (keep pressing for the whole
 * combo). Sneak: launcher. In the air with nobody close: dive slam.
 */
export function strikePress(p: Player) {
  const d = data(p);
  if (!d.powers) return;
  const now = system.currentTick;
  if ((strikeBusy.get(p.id) ?? 0) > now) return;
  strikeBusy.set(p.id, now + 6);
  const target = aimTarget(p, 11, 0.55) ?? hostilesNear(p, p.location, 4).sort((a, b) =>
    V.dist(a.location, p.location) - V.dist(b.location, p.location))[0];
  const sneak = p.isSneaking;
  if (!target) {
    if (!p.isOnGround && diveSlam(p)) return;
    // nobody around: a quick lunge so the button always does something
    const f = yawDir(p.getRotation().y);
    if (p.isOnGround) setVelocity(p, { x: f.x * 0.6, y: 0.12, z: f.z * 0.6 });
    act(p, sneak ? 'uppercut' : 'jab');
    actionbar(p, '§7No target in reach');
    return;
  }
  const dist = V.dist(target.location, p.location);
  const hitNow = () => {
    if (!valid(target) || !valid(p)) return;
    if (V.dist(target.location, p.location) > 4.2) return;
    onMeleeHit(p, target, { ability: true, launcher: sneak });
  };
  if (dist <= 3.2) {
    hitNow();
    return;
  }
  // dash in: a flying kick for a far target, a quick step for a near one
  const to = V.norm(V.sub(target.location, p.location));
  const speed = Math.min(1.6, 0.7 + dist * 0.09);
  setVelocity(p, { x: to.x * speed, y: Math.max(0.15, to.y * speed + 0.12), z: to.z * speed });
  act(p, dist > 6 ? 'web_strike' : 'kick');
  sound(p.dimension, 'spidey.whoosh', p.location, 0.9, 1.1);
  particle(p.dimension, 'spidey:trail', V.add(p.location, { x: 0, y: 1, z: 0 }));
  const ticks = Math.max(3, Math.min(10, Math.round((dist - 2.2) / speed)));
  strikeBusy.set(p.id, now + ticks + 2);
  system.runTimeout(hitNow, ticks);
}

function comboText(p: Player, n: number, move?: string) {
  if (n < 2 && !move) return;
  const s = state(p);
  const color = n >= 15 ? '§6' : n >= 8 ? '§e' : '§f';
  const focus = Math.floor(s.focus / 10);
  const bar = '\uE602'.repeat(focus) + '\uE606'.repeat(10 - focus);
  actionbar(p, `${color}§l${n}x COMBO${move ? ` §r§c${move}` : ''} §r§7FOCUS ${bar}`);
  s.lastAlert = system.currentTick;
  if (n > 0 && n % 10 === 0) {
    psound(p, 'spidey.combo', 0.8, 1 + Math.min(0.5, n / 60));
    addXp(p, 3);
  }
}

function takedown(p: Player, target: Entity, d: PData, boss: boolean, dir: Vector3) {
  const sym = symbiote(p, d);
  const bonus = meleeBonus(d, sym);
  act(p, 'takedown');
  sound(p.dimension, 'spidey.combo', p.location, 1, 0.8);
  safe(() => p.camera.fade({ fadeColor: { red: 1, green: 1, blue: 1 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.05, fadeOutTime: 0.3 } }));
  setVelocity(p, { x: 0, y: 0.55, z: 0 });
  knock(target, dir, 0.1, 0.8);
  system.runTimeout(() => {
    if (!valid(target) || !valid(p)) return;
    const at = target.location;
    const hp = hpOf(target);
    const dmg = boss ? 14 + bonus * 3 : (hp?.cur ?? 40) + 20;
    hurt(p, target, dmg, '§6');
    safe(() => target.applyKnockback({ x: dir.x * 1.2, z: dir.z * 1.2 }, -1.2));
    particle(p.dimension, sym ? 'spidey:shockwave_dark' : 'spidey:shockwave', at);
    particle(p.dimension, sym ? 'spidey:hit_spark_dark' : 'spidey:hit_spark', V.add(at, { x: 0, y: 1, z: 0 }));
    particle(p.dimension, 'spidey:web_burst', at);
    sound(p.dimension, 'spidey.heavy_impact', at, 1.3, 0.8);
    cmd(p, 'camerashake add @s 0.4 0.3 positional');
    actionbar(p, '§6§lTAKEDOWN!');
    state(p).lastAlert = system.currentTick;
    addXp(p, 10, 'Takedown');
    if (hasSkill(d, 'finisher_heal')) {
      const php = safe(() => p.getComponent('minecraft:health'));
      if (php) safe(() => php.setCurrentValue(Math.min(php.effectiveMax, php.currentValue + 6)));
      particle(p.dimension, 'spidey:focus', p.location);
    }
  }, 9);
}

export function dropCombat(id: string) {
  combos.delete(id);
  strikeBusy.delete(id);
}

/** Hero XP for defeating an enemy. */
export function killXp(p: Player, dead: Entity | undefined, maxHp: number, boss: boolean) {
  void dead;
  const xp = boss ? 150 : 5 + maxHp / 4;
  addXp(p, xp, boss ? 'Boss defeated' : undefined);
  addFocus(p, boss ? 30 : 6);
}

