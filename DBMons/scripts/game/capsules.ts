// Capsule throwing outside of battle: item use -> projectile -> hit a wild DBMon -> capture attempt.
import { Player, Entity, Vector3, world, system, EntityProjectileComponent, ItemStack } from '@minecraft/server';
import { ITEM_BY_KEY, SPECIES_BY_KEY } from '../core/data';
import { captureValue } from '../battle/engine';
import { getData } from './store';
import { monOf, isWild, setTint, setPose, play, cry, TINT, POSE, meta } from './mons';
import { add, sleep, isValid, particle, sound, sizeVars, colorVars, actionbar, groundAt, lerp3, errorLog } from './util';
import { consumeItem } from './inventory';
import { centerOf, sizeOf } from './fx';

export const CAPSULE_ORDER_KEYS = ['capsule', 'prime_capsule', 'apex_capsule', 'swift_capsule', 'dusk_capsule', 'tide_capsule', 'heal_capsule', 'lux_capsule', 'omni_capsule'];

const flying = new Map<string, { cap: string; owner: string }>(); // projectile id -> info

export function throwCapsule(p: Player, capKey: string) {
  if (!consumeItem(p, capKey)) return;
  try {
    const head = p.getHeadLocation();
    const dir = p.getViewDirection();
    const proj = p.dimension.spawnEntity('dbmon:capsule_thrown', add(head, { x: dir.x * 0.6, y: dir.y * 0.6 - 0.1, z: dir.z * 0.6 }));
    proj.setProperty('dbmon:cap', Math.max(0, CAPSULE_ORDER_KEYS.indexOf(capKey)));
    const pc = proj.getComponent('minecraft:projectile') as EntityProjectileComponent | undefined;
    if (pc) { pc.owner = p; pc.shoot({ x: dir.x * 1.6, y: dir.y * 1.6 + 0.15, z: dir.z * 1.6 }); }
    flying.set(proj.id, { cap: capKey, owner: p.id });
    sound(p.dimension, 'dbmon.sfx.capsule_throw', p.location);
    system.runTimeout(() => { flying.delete(proj.id); try { if (isValid(proj)) proj.remove(); } catch { /* */ } }, 200);
  } catch (e) { errorLog('throwCapsule', e); }
}

export function isCapsuleProjectile(e: Entity) { return e.typeId === 'dbmon:capsule_thrown'; }

export function onCapsuleHitBlock(projId: string, at: Vector3, dim: import('@minecraft/server').Dimension) {
  const info = flying.get(projId);
  if (!info) return;
  flying.delete(projId);
  // missed: drop the capsule so it is not lost
  try { dim.spawnItem(new ItemStack(`dbmon:${info.cap}`, 1), at); } catch { /* */ }
}

type StartBattle = (p: Player, target: Entity) => Promise<void>;
type AddCaught = (p: Player, m: import('../core/types').MonData, cap: string) => Promise<void>;

export async function onCapsuleHitEntity(projId: string, target: Entity, startBattle: StartBattle, addCaught: AddCaught) {
  const info = flying.get(projId);
  if (!info) return;
  flying.delete(projId);
  const p = world.getAllPlayers().find((x) => x.id === info.owner);
  if (!p || !isValid(target)) return;
  // story legends can only be met in their scene; nobody catches anything while their own scene plays
  if (!isWild(target) || target.hasTag('dbmon_inbattle') || target.hasTag('dbm_story_temp') || p.hasTag('dbm_scene')) {
    try { target.dimension.spawnItem(new ItemStack(`dbmon:${info.cap}`, 1), target.location); } catch { /* */ }
    if (target.hasTag('dbmon_owned')) actionbar(p, '§cYou can\'t capture someone else\'s DBMon!');
    return;
  }
  const m = monOf(target);
  if (!m) return;
  const sp = SPECIES_BY_KEY[m.sp];
  if ((sp.rarity === 'legendary' || sp.rarity === 'mythic') && info.cap !== 'omni_capsule') {
    // legends must be weakened in battle first
    actionbar(p, `§d${sp.name} deflected the capsule! Battle it first!`);
    try { target.dimension.spawnItem(new ItemStack(`dbmon:${info.cap}`, 1), target.location); } catch { /* */ }
    if (getData(p).party.some((x) => x.hp > 0)) void startBattle(p, target);
    return;
  }
  target.addTag('dbmon_inbattle');
  try { target.triggerEvent('dbmon:to_frozen'); } catch { /* */ }
  const dim = target.dimension;
  const t = world.getTimeOfDay();
  const a = captureValue(m, info.cap, { turnNo: 1, night: t >= 13000 && t < 23000 });
  const q = a >= 255 ? 1 : Math.pow(a / 255, 0.1875);
  let shakes = 0;
  while (shakes < 3 && Math.random() < q) shakes++;
  const success = shakes === 3;
  // visuals: the DBMon turns toward the trainer before the capsule swallows it
  try { target.teleport(target.location, { facingLocation: p.location }); } catch { /* */ }
  const hit = add(centerOf(target), { x: 0, y: 0.2, z: 0 });
  let capE: Entity | undefined;
  try { capE = dim.spawnEntity('dbmon:capsule_display', hit); capE.setProperty('dbmon:cap', Math.max(0, CAPSULE_ORDER_KEYS.indexOf(info.cap))); } catch { /* */ }
  const pop = await absorbIntoCapsule(target, capE, hit);
  const ground = await dropCapsule(target, capE, pop, p.location);
  await sleep(8);
  for (let i = 0; i < shakes; i++) {
    if (isValid(capE)) try { capE.playAnimation('animation.dbmon.capsule.shake'); } catch { /* */ }
    sound(dim, 'dbmon.sfx.capsule_shake', ground);
    await sleep(22);
  }
  if (success) {
    if (isValid(capE)) try { capE.playAnimation('animation.dbmon.capsule.success'); } catch { /* */ }
    particle(dim, 'dbmon:capture_success', add(ground, { x: 0, y: 0.4, z: 0 }));
    sound(dim, 'dbmon.sfx.capture_success', ground);
    await sleep(24);
    try { if (isValid(capE)) capE.remove(); } catch { /* */ }
    try { if (isValid(target)) target.remove(); } catch { /* */ }
    await addCaught(p, m, info.cap);
  } else {
    if (isValid(capE)) try { capE.playAnimation('animation.dbmon.capsule.burst'); } catch { /* */ }
    sound(dim, 'dbmon.sfx.capture_fail', ground);
    await sleep(4);
    try { if (isValid(capE)) capE.remove(); } catch { /* */ }
    if (!isValid(target)) return;
    breakOut(target, ground, TINT.none);
    target.removeTag('dbmon_inbattle');
    actionbar(p, `§c${sp.name} broke free and wants to fight!`);
    if (getData(p).party.some((x) => x.hp > 0)) { await sleep(10); void startBattle(p, target); }
    else { setPose(target, POSE.normal); try { target.triggerEvent('dbmon:to_wild'); } catch { /* */ } }
  }
}

// ------------------------------------------------------------------------------------- capture visuals
/**
 * The capsule pops open in the air and the DBMon turns to red light and is pulled inside: it shrinks
 * into a point (client animation on the capture tint) along a stream of light, then vanishes entirely.
 */
export async function absorbIntoCapsule(target: Entity, capE: Entity | undefined, hit: Vector3) {
  const dim = target.dimension;
  const pop = add(hit, { x: 0, y: 0.55, z: 0 });
  for (let i = 1; i <= 3; i++) { try { if (isValid(capE)) capE.teleport(lerp3(hit, pop, i / 3)); } catch { /* */ } await sleep(1); }
  if (isValid(capE)) try { capE.playAnimation('animation.dbmon.capsule.open'); } catch { /* */ }
  sound(dim, 'dbmon.sfx.capsule_hit', pop);
  setTint(target, TINT.capture);                      // red energy + the shrink animation
  particle(dim, 'dbmon:capture_flash', centerOf(target), sizeVars(sizeOf(target)));
  const from = centerOf(target);
  for (let t = 0; t < 12; t++) {
    // a ribbon of red and white light flowing into the capsule
    for (let k = 0; k < 5; k++) {
      const u = ((t * 5 + k) % 12) / 12;
      particle(dim, 'dbmon:orb', add(lerp3(from, pop, u), { x: 0, y: Math.sin(u * Math.PI) * 0.35, z: 0 }), colorVars(k % 2 ? '#ffffff' : '#ff3a3a', 0.22 * (1 - u * 0.5)));
    }
    await sleep(1);
  }
  try { if (isValid(target)) target.addEffect('invisibility', 20 * 30, { showParticles: false }); } catch { /* */ }
  particle(dim, 'dbmon:capture_flash', pop, sizeVars(0.5));
  await sleep(2);
  if (isValid(capE)) try { capE.playAnimation('animation.dbmon.capsule.close'); } catch { /* */ }
  return pop;
}

/** The closed capsule drops to the ground with a little bounce. Returns the resting spot. */
export async function dropCapsule(target: Entity, capE: Entity | undefined, from: Vector3, face?: Vector3): Promise<Vector3> {
  const dim = target.dimension;
  const l = target.location;
  const ground = groundAt(dim, l.x, l.y + 1, l.z, 4) ?? l;
  const rest = add(ground, { x: 0, y: 0.02, z: 0 });
  // the capsule turns its front (the button) toward the thrower as it falls, and keeps it there
  const tp = (pt: Vector3) => { try { if (isValid(capE)) capE.teleport(pt, face ? { facingLocation: { x: face.x, y: pt.y, z: face.z } } : undefined); } catch { /* */ } };
  for (let i = 1; i <= 6; i++) { tp(lerp3(from, rest, (i / 6) ** 2)); await sleep(1); }
  sound(dim, 'dbmon.sfx.capsule_shake', rest, 0.6, 1.4);
  particle(dim, 'dbmon:dust_ring', add(rest, { x: 0, y: 0.05, z: 0 }), sizeVars(0.5));
  const bounce = [0.32, 0.18, 0.06, 0];
  for (const h of bounce) { tp(add(rest, { x: 0, y: h, z: 0 })); await sleep(2); }
  return ground;
}

/** The DBMon bursts back out of the capsule at full size. */
export function breakOut(target: Entity, ground: Vector3, tint: number) {
  const dim = target.dimension;
  try { target.removeEffect('invisibility'); } catch { /* */ }
  setTint(target, tint);
  particle(dim, 'dbmon:capture_break', add(ground, { x: 0, y: 0.3, z: 0 }));
  particle(dim, 'dbmon:capture_flash', centerOf(target), sizeVars(sizeOf(target)));
  play(target, 'sendout');
  cry(target);
}
export { meta };
