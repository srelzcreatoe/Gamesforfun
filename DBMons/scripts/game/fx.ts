// Battle visual effects: cinematic move effects (charge, lunge, beams, streams, impacts, camera work),
// floating text and hit flashes. Signature moves have their own sequences in cine.ts.
import { Entity, Dimension, Vector3, Player, system, MolangVariableMap, EasingType } from '@minecraft/server';
import { TYPES } from '../core/data';
import type { TypeKey } from '../core/types';
import { add, sub, mul, lerp3, len, norm, particle, colorVars, sizeVars, sound, isValid, sleep, hexToRGB } from './util';
import { meta, setTint, TINT, play } from './mons';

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
/** Collision radius of a battle entity (blocks). */
export function radiusOf(e: Entity): number {
  const m = meta(e.typeId.slice(6));
  return Math.max(0.3, (m.w || 0.6) / 2);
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

export const typeColor = (t: string) => TYPES[t as TypeKey]?.color ?? '#ffffff';

// ------------------------------------------------------------------------------------------------
// building blocks (shared with cine.ts)
// ------------------------------------------------------------------------------------------------

/** Molang variables: floats plus an optional colour. */
export function vars(o: Record<string, number>, color?: string, alpha = 1): MolangVariableMap {
  const m = new MolangVariableMap();
  for (const [k, v] of Object.entries(o)) m.setFloat(`variable.${k}`, v);
  if (color) m.setColorRGBA('variable.color', { ...hexToRGB(color), alpha });
  return m;
}
/** Direction variables from a to b (unit vector + distance) for directional particles. */
export function dirVars(a: Vector3, b: Vector3, extra: Record<string, number> = {}, color?: string): MolangVariableMap {
  const d = sub(b, a);
  const l = Math.max(0.01, len(d));
  return vars({ dx: d.x / l, dy: d.y / l, dz: d.z / l, len: l, size: 1, ...extra }, color);
}

/** Camera work for one player (no-op when the camera option is off). */
export class Cam {
  constructor(readonly p: Player | undefined, readonly on: boolean) {}
  shot(eye: Vector3, look: Vector3, ease = 0.45, type: EasingType = EasingType.InOutSine) {
    if (!this.on || !this.p) return;
    try { this.p.camera.setCamera('minecraft:free', { location: eye, facingLocation: look, easeOptions: { easeTime: ease, easeType: type } }); } catch { /* */ }
  }
  cut(eye: Vector3, look: Vector3) {
    if (!this.on || !this.p) return;
    try { this.p.camera.setCamera('minecraft:free', { location: eye, facingLocation: look }); } catch { /* */ }
  }
  shake(intensity: number, seconds: number) {
    if (!this.p) return;
    try { this.p.runCommand(`camerashake add @s ${intensity.toFixed(2)} ${seconds.toFixed(2)} positional`); } catch { /* */ }
  }
  fade(hex: string, inT = 0.1, hold = 0.1, out = 0.4) {
    if (!this.p) return;
    const c = hexToRGB(hex);
    try { this.p.camera.fade({ fadeColor: { red: c.red, green: c.green, blue: c.blue }, fadeTime: { fadeInTime: inT, holdTime: hold, fadeOutTime: out } }); } catch { /* */ }
  }
}

/** Frame of reference between two fighters: forward (a->b), side and up. */
export function frame(a: Entity, b: Entity) {
  const A = centerOf(a), B = centerOf(b);
  const fwd = norm({ x: B.x - A.x, y: 0, z: B.z - A.z });
  const side = { x: -fwd.z, y: 0, z: fwd.x };
  return { A, B, fwd, side, up: { x: 0, y: 1, z: 0 }, span: Math.hypot(B.x - A.x, B.z - A.z) };
}
/** Point from a base + forward/side/up offsets. */
export const at = (base: Vector3, f: ReturnType<typeof frame>, fw: number, sd: number, up: number): Vector3 =>
  add(add(add(base, mul(f.fwd, fw)), mul(f.side, sd)), { x: 0, y: up, z: 0 });

/** Moves an entity in a straight line over n ticks (teleport), keeping it facing `face`. */
export async function glide(e: Entity, to: Vector3, n: number, face?: Vector3, arc = 0) {
  if (!isValid(e)) return;
  const from = e.location;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const p = add(lerp3(from, to, t), { x: 0, y: Math.sin(t * Math.PI) * arc, z: 0 });
    try { e.teleport(p, face ? { facingLocation: face } : undefined); } catch { return; }
    await sleep(1);
  }
}

/** Beam from a to b held for `ticks` (re-emitted every 2 ticks), glow + white core + sparks along it. */
export async function beam(dim: Dimension, a: Vector3, b: Vector3, type: string, ticks: number, size = 1) {
  const mid = lerp3(a, b, 0.5);
  for (let t = 0; t < ticks; t += 2) {
    const v = dirVars(a, b, { size: size * (0.9 + Math.sin(t * 1.3) * 0.15) });
    particle(dim, `dbmon:beam_${type}`, mid, v);
    particle(dim, `dbmon:beamcore_${type}`, mid, v);
    if (t % 4 === 0) particle(dim, `dbmon:trail_${type}`, lerp3(a, b, Math.random()));
    if (t % 6 === 0) particle(dim, `dbmon:burst_${type}`, b);
    await sleep(2);
  }
}

/** Heavy impact at a point: flash, flare, type pop, shockwave and camera shake. */
export function impact(dim: Dimension, cam: Cam, p: Vector3, type: string, power: number, size: number) {
  const col = typeColor(type);
  const k = Math.max(0.6, Math.min(2.2, size * (0.6 + power / 140)));
  particle(dim, 'dbmon:flash', p, vars({ size: k * 1.4 }, '#ffffff', 0.9));
  particle(dim, 'dbmon:flare', p, vars({ size: k * 0.9 }, col));
  particle(dim, `dbmon:impact_${type}`, p, vars({ size: Math.min(1.6, k) }));
  particle(dim, `dbmon:burst_${type}`, p, vars({ size: Math.min(1.4, k * 0.8) }));
  particle(dim, 'dbmon:hit_big', p);
  if (power >= 60) particle(dim, 'dbmon:shockwave', p, vars({ size: k * 0.8 }, col, 0.85));
  // strong hits: a type-coloured ring on the ground, sparks thrown out and a white flash on screen
  if (power >= 75) {
    particle(dim, 'dbmon:ring', { x: p.x, y: p.y - size * 0.5 + 0.08, z: p.z }, vars({ size: k + 0.6 }, col));
    particle(dim, 'dbmon:spark', p, vars({ size: k }, col));
  }
  if (power >= 95) { particle(dim, 'dbmon:shockwave', p, vars({ size: k * 1.4 }, '#ffffff', 0.6)); cam.fade('#ffffff', 0.03, 0.04, 0.22); }
  cam.shake(Math.min(0.5, 0.05 + power / 600), 0.25 + Math.min(0.4, power / 380));
}

// ------------------------------------------------------------------------------------------------
// move effects
// ------------------------------------------------------------------------------------------------

export interface FxOpts {
  player?: Player;
  cam?: boolean;
  power?: number;
  contact?: boolean;
}

const CONTACT = new Set(['tackle', 'bite', 'slash', 'punch', 'kick']);

/** Plays the visual for a move from attacker to target. Resolves when the impact happens. */
export async function moveFx(dim: Dimension, user: Entity, target: Entity, fx: string, type: string, cat: string, o: FxOpts = {}) {
  const from = centerOf(user), to = centerOf(target);
  const col = typeColor(type);
  const sz = sizeOf(target), usz = sizeOf(user);
  const power = o.power ?? (cat === 'status' ? 0 : 60);
  const cam = new Cam(o.player, !!o.cam && cat !== 'status' && power >= 75 && user !== target);
  const F = frame(user, target);
  const self = user === target;
  const burst = `dbmon:burst_${type}`;
  sound(dim, `dbmon.sfx.move_${fx}`, from, 1, 1);

  // big special moves: a short charge-up shot on the user
  if (!self && cat === 'special' && power >= 75) {
    cam.shot(at(F.A, F, 1.6 + usz, -1.4 - usz * 0.6, 0.5 + usz * 0.3), add(F.A, { x: 0, y: 0.2, z: 0 }), 0.35);
    particle(dim, `dbmon:charge_${type}`, from, vars({ size: usz }));
    particle(dim, 'dbmon:ring', add(user.location, { x: 0, y: 0.1, z: 0 }), colorVars(col, usz + 0.3));
    await sleep(10);
  }

  const line = async (steps: number, arc = 0, orb = 0.35) => {
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const p = add(lerp3(from, to, t), { x: 0, y: Math.sin(t * Math.PI) * arc, z: 0 });
      particle(dim, `dbmon:trail_${type}`, p);
      particle(dim, 'dbmon:orb', p, colorVars(col, orb));
      await sleep(1);
    }
  };
  const finish = () => { if (!self && cat !== 'status') impact(dim, cam, to, type, power, sz); };
  const targetShot = () => cam.shot(at(F.B, F, -1.8 - sz, 1.6 + sz * 0.8, 0.6 + sz * 0.3), F.B, 0.3);

  if (CONTACT.has(fx) && !self) {
    // a short lunge toward the target and spring back (battlers hold their ground)
    const home = user.location;
    const reach = Math.min(1.3, Math.max(0, F.span - radiusOf(user) - radiusOf(target) - 0.15));
    const hit = add(home, mul(F.fwd, reach));
    targetShot();
    particle(dim, 'dbmon:speedlines', from, dirVars(from, to, { size: usz }));
    if (power >= 70) { particle(dim, `dbmon:charge_${type}`, from, vars({ size: usz * 0.8 })); particle(dim, 'dbmon:dust_ring', add(user.location, { x: 0, y: 0.05, z: 0 }), vars({ size: usz })); }
    play(user, 'attack');
    await glide(user, hit, Math.max(2, Math.min(5, Math.round(reach * 1.2))), to, fx === 'kick' || fx === 'punch' ? 0.25 : 0.1);
    switch (fx) {
      case 'slash':
        particle(dim, 'dbmon:crescent', to, vars({ size: sz + 0.4 }, col));
        await sleep(2);
        particle(dim, 'dbmon:crescent', add(to, { x: 0, y: 0.15, z: 0 }), vars({ size: sz + 0.6 }, '#ffffff'));
        break;
      case 'bite': particle(dim, 'dbmon:fangs', to, vars({ size: sz + 0.3 }, '#ffffff')); break;
      case 'punch': particle(dim, 'dbmon:fist', to, vars({ size: sz + 0.4 }, col)); break;
      case 'kick': particle(dim, 'dbmon:crescent', to, vars({ size: sz + 0.5 }, col)); break;
      default: particle(dim, 'dbmon:dust_ring', target.location, vars({ size: sz }));
    }
    finish();
    await sleep(3);
    await glide(user, home, 4, to);
    return;
  }

  switch (fx) {
    case 'projectile': case 'orb': {
      play(user, 'special');
      particle(dim, 'dbmon:flare', add(from, mul(F.fwd, radiusOf(user) * 0.7)), vars({ size: usz * 0.7 }, col));
      await sleep(2);
      await line(Math.max(6, Math.round(F.span * 1.6)), fx === 'orb' ? 0.7 : 0.25, fx === 'orb' ? 0.5 : 0.32);
      targetShot();
      particle(dim, burst, to);
      finish();
      break;
    }
    case 'beam': {
      play(user, 'special');
      targetShot();
      await beam(dim, from, to, type, power >= 90 ? 16 : 10, Math.max(0.6, usz * 0.8));
      finish();
      break;
    }
    case 'breath': {
      play(user, 'special');
      for (let i = 0; i < 3; i++) { particle(dim, `dbmon:stream_${type}`, add(from, mul(F.fwd, radiusOf(user) * 0.8)), dirVars(from, to)); await sleep(4); }
      targetShot();
      await sleep(3);
      finish();
      break;
    }
    case 'burst': {
      play(user, 'roar');
      particle(dim, 'dbmon:shockwave', add(user.location, { x: 0, y: 0.3, z: 0 }), vars({ size: usz + 0.6 }, col));
      particle(dim, `dbmon:impact_${type}`, from, vars({ size: usz }));
      particle(dim, 'dbmon:flash', from, vars({ size: usz * 1.5 }, col, 0.7));
      await sleep(5);
      finish();
      break;
    }
    case 'wave': {
      play(user, 'special');
      for (let i = 1; i <= 7; i++) { particle(dim, 'dbmon:ring', lerp3(from, to, i / 7), colorVars(col, 0.6 + i * 0.14)); if (i % 2) particle(dim, `dbmon:trail_${type}`, lerp3(from, to, i / 7)); await sleep(1); }
      particle(dim, 'dbmon:shockwave', add(target.location, { x: 0, y: 0.2, z: 0 }), vars({ size: sz + 0.4 }, col));
      finish();
      break;
    }
    case 'rain': case 'storm': {
      play(user, 'roar');
      const top = add(target.location, { x: 0, y: 5, z: 0 });
      cam.shot(at(F.B, F, -3 - sz, 2.4 + sz, 0.2), add(F.B, { x: 0, y: 1.6, z: 0 }), 0.4);
      particle(dim, `dbmon:rain_${type}`, target.location, sizeVars(sz + 0.5));
      await sleep(6);
      particle(dim, `dbmon:rain_${type}`, target.location, sizeVars(sz + 0.9));
      if (fx === 'storm') { await beam(dim, top, to, type === 'volt' ? 'volt' : type, 6, 0.8); particle(dim, 'dbmon:burst_volt', to); }
      else await sleep(6);
      finish();
      break;
    }
    case 'spikes': {
      targetShot();
      for (let i = 0; i < 5; i++) {
        const off = { x: Math.cos(i * 1.3) * (0.4 + sz * 0.5), y: 0, z: Math.sin(i * 1.3) * (0.4 + sz * 0.5) };
        particle(dim, `dbmon:pillar_${type}`, add(target.location, off), vars({ size: 0.5 }));
        await sleep(2);
      }
      finish();
      break;
    }
    case 'quake': {
      play(user, 'attack');
      for (let i = 0; i < 3; i++) { particle(dim, 'dbmon:dust_ring', add(user.location, { x: 0, y: 0.1, z: 0 }), vars({ size: usz + i * 0.6 })); await sleep(2); }
      cam.shake(0.25, 0.8);
      particle(dim, `dbmon:pillar_${type}`, target.location, vars({ size: sz + 0.4 }));
      particle(dim, 'dbmon:scorch', add(target.location, { x: 0, y: 0.05, z: 0 }), vars({ size: sz + 1 }));
      finish();
      break;
    }
    case 'aura': case 'buff': {
      play(user, 'roar');
      particle(dim, `dbmon:vortex_${type}`, user.location, vars({ size: usz * 0.9 + 0.2 }));
      particle(dim, `dbmon:rise_${type}`, user.location, sizeVars(usz));
      particle(dim, 'dbmon:ring', add(user.location, { x: 0, y: 0.1, z: 0 }), colorVars(col, usz + 0.4));
      await sleep(6);
      particle(dim, 'dbmon:flare', centerOf(user), vars({ size: usz }, col));
      await sleep(4);
      break;
    }
    case 'debuff': {
      play(user, 'special');
      await line(6, 0.2, 0.25);
      particle(dim, 'dbmon:stat_down', target.location, colorVars(col, sz));
      particle(dim, 'dbmon:ring', add(target.location, { x: 0, y: 0.1, z: 0 }), colorVars('#5a4a7a', sz + 0.3));
      break;
    }
    case 'heal': {
      particle(dim, 'dbmon:heal', user.location, sizeVars(usz));
      particle(dim, `dbmon:vortex_${type}`, user.location, vars({ size: usz * 0.8 + 0.2 }));
      await sleep(8);
      break;
    }
    case 'shield': {
      particle(dim, 'dbmon:hexshield', centerOf(user), vars({ size: usz + 0.35 }, col));
      particle(dim, 'dbmon:shield', centerOf(user), colorVars(col, usz + 0.3));
      await sleep(8);
      break;
    }
    case 'song': {
      play(user, 'roar');
      for (let i = 0; i < 3; i++) { particle(dim, 'dbmon:note', from, colorVars(col, 1)); await sleep(3); }
      particle(dim, 'dbmon:note', to, colorVars(col, 1));
      break;
    }
    default: await line(6, 0.2); finish();
  }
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
