// Battle visual effects: move particles by fx style + type, floating text, hit flashes.
import { Entity, Dimension, Vector3, system } from '@minecraft/server';
import { TYPES } from '../core/data';
import type { TypeKey } from '../core/types';
import { add, sub, mul, lerp3, len, norm, particle, colorVars, sizeVars, sound, isValid, sleep } from './util';
import { meta, setTint, TINT } from './mons';

export function centerOf(e: Entity): Vector3 {
  const m = meta(e.typeId.slice(6));
  return add(e.location, { x: 0, y: isNaN(m.cy) ? 0.5 : m.cy, z: 0 });
}
export function topOf(e: Entity): Vector3 {
  const m = meta(e.typeId.slice(6));
  return add(e.location, { x: 0, y: (m.top || 1) + 0.3, z: 0 });
}
export function sizeOf(e: Entity): number {
  const m = meta(e.typeId.slice(6));
  return Math.max(0.35, Math.min(2, Math.max(m.w, m.h) * 0.55));
}

/** Floating text above an entity (damage numbers etc.) */
export function floatText(dim: Dimension, at: Vector3, text: string, ticks = 26) {
  try {
    const p = add(at, { x: (Math.random() - 0.5) * 0.6, y: 0, z: (Math.random() - 0.5) * 0.6 });
    const e = dim.spawnEntity('dbmon:float_text', p);
    e.nameTag = text;
    let t = 0;
    const id = system.runInterval(() => {
      t++;
      if (!isValid(e) || t > ticks) { system.clearRun(id); try { if (isValid(e)) e.remove(); } catch { /* */ } return; }
      try { e.teleport(add(p, { x: 0, y: t * 0.03, z: 0 })); } catch { /* */ }
    }, 1);
  } catch { /* ignore */ }
}

const typeColor = (t: string) => TYPES[t as TypeKey]?.color ?? '#ffffff';

/** Plays the visual for a move from attacker to target. Resolves when the impact happens. */
export async function moveFx(dim: Dimension, user: Entity, target: Entity, fx: string, type: string, cat: string) {
  const from = centerOf(user), to = centerOf(target);
  const col = typeColor(type);
  const sz = sizeOf(target);
  sound(dim, `dbmon.sfx.move_${fx}`, from, 1, 1);
  const trail = `dbmon:trail_${type}`;
  const burst = `dbmon:burst_${type}`;
  const line = async (steps: number, ticksPer = 1, arc = 0) => {
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const p = add(lerp3(from, to, t), { x: 0, y: Math.sin(t * Math.PI) * arc, z: 0 });
      particle(dim, trail, p);
      if (i % 2 === 0) particle(dim, 'dbmon:orb', p, colorVars(col, 0.35));
      if (ticksPer) await sleep(ticksPer);
    }
  };
  switch (fx) {
    case 'tackle': case 'bite': case 'slash': case 'punch': case 'kick': {
      // contact: the user lunges (animation); impact on the target
      await sleep(7);
      if (fx === 'slash' || fx === 'bite') particle(dim, 'dbmon:slash', to, colorVars(fx === 'bite' ? '#ffffff' : col, 0.9 * sz + 0.3));
      particle(dim, 'dbmon:hit_big', to);
      particle(dim, burst, to);
      break;
    }
    case 'projectile': case 'orb': await line(8, 1, fx === 'orb' ? 0.6 : 0.3); particle(dim, burst, to); particle(dim, 'dbmon:ring', to, colorVars(col, sz)); break;
    case 'beam': case 'breath': {
      for (let k = 0; k < 3; k++) { for (let i = 1; i <= 12; i++) { const p = lerp3(from, to, i / 12); particle(dim, fx === 'breath' ? burst : trail, p); if (fx === 'beam') particle(dim, 'dbmon:orb', p, colorVars(col, 0.28)); } await sleep(2); }
      particle(dim, burst, to);
      break;
    }
    case 'burst': particle(dim, 'dbmon:ring', from, colorVars(col, 1.4)); particle(dim, burst, from); await sleep(5); particle(dim, burst, to); break;
    case 'wave': for (let i = 1; i <= 6; i++) { particle(dim, 'dbmon:ring', lerp3(from, to, i / 6), colorVars(col, 0.6 + i * 0.12)); await sleep(1); } particle(dim, burst, to); break;
    case 'rain': particle(dim, `dbmon:rain_${type}`, target.location, sizeVars(sz + 0.4)); await sleep(10); particle(dim, burst, to); break;
    case 'spikes': for (let i = 0; i < 5; i++) { particle(dim, `dbmon:rise_${type}`, add(target.location, { x: (Math.random() - 0.5), y: 0, z: (Math.random() - 0.5) }), sizeVars(0.3)); await sleep(1); } particle(dim, burst, to); break;
    case 'quake': for (let i = 0; i < 4; i++) { particle(dim, 'dbmon:ring', add(user.location, { x: 0, y: 0.1, z: 0 }), colorVars(col, 1 + i * 0.6)); await sleep(2); } particle(dim, burst, target.location); particle(dim, burst, to); break;
    case 'storm': particle(dim, `dbmon:rain_${type}`, target.location, sizeVars(sz + 0.8)); particle(dim, `dbmon:burst_volt`, add(to, { x: 0, y: 1.5, z: 0 })); await sleep(8); particle(dim, burst, to); break;
    case 'aura': case 'buff': particle(dim, `dbmon:rise_${type}`, user.location, sizeVars(sz)); particle(dim, 'dbmon:ring', add(user.location, { x: 0, y: 0.1, z: 0 }), colorVars(col, sz + 0.4)); await sleep(8); break;
    case 'debuff': await line(6, 1, 0.2); particle(dim, 'dbmon:stat_down', target.location, colorVars(col, sz)); break;
    case 'heal': particle(dim, 'dbmon:heal', user.location, sizeVars(sz)); await sleep(8); break;
    case 'shield': particle(dim, 'dbmon:shield', centerOf(user), colorVars(col, sz + 0.3)); await sleep(8); break;
    case 'song': for (let i = 0; i < 3; i++) { particle(dim, 'dbmon:note', from, colorVars(col, 1)); await sleep(3); } particle(dim, 'dbmon:note', to, colorVars(col, 1)); break;
    default: await line(6, 1, 0.2); particle(dim, burst, to);
  }
  if (cat === 'status' && fx !== 'debuff') return;
}

/** Brief white flash + hurt animation on an entity, then restore its status tint. */
export async function hurtFlash(e: Entity, restoreTint: number) {
  if (!isValid(e)) return;
  setTint(e, TINT.flash);
  await sleep(3);
  setTint(e, restoreTint);
  await sleep(2);
  setTint(e, TINT.flash);
  await sleep(2);
  setTint(e, restoreTint);
}

export function shakeVec(from: Vector3, to: Vector3) { return norm(sub(to, from)); }
export { len, mul };
