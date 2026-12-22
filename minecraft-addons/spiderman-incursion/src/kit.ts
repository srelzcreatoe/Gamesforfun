import { Dimension, Entity, ItemStack, Player, system, Vector3 } from '@minecraft/server';
import { instinctUntil, overdriveUntil, rageUntil, raging } from './buffs';
import { hurt } from './combat';
import { data, PData, save } from './data';
import {
  aimLine, attach, bodyPoint, flashLine, flashPlayerLine, FROM_BACK, FROM_CHEST, FROM_RHAND, isAttached, KEEP, killLine,
  LINE_DARK, LINE_TENDRIL, LINE_WEB, LINE_ZAP, playerLine,
} from './lines';
import { hasMod, hasSkill } from './perks';
import { act } from './pose';
import {
  addFocus, aimTarget, bodyCenter, dodgeDash, hostilesNear, setVelocity, shotPress, state, throwWebBomb, webBurst, webEntity,
} from './powers';
import { addXp, gadgetCooldown, meleeBonus, rank, webRange } from './stats';
import { SuitId, symActive, worn } from './suits';
import { clamp, actionbar, cmd, effect, isSolid, particle, psound, rand, safe, sound, V, valid, yawDir } from './util';

/**
 * The gear: web ammo, gadgets, the symbiote's powers, suit powers, Spider-Drones and the Web Shield.
 * Every cooldown lives here so the HUD can show it.
 */
interface Drone {
  e: Entity;
  phase: number;
  next: number;
}

interface Trap {
  dim: Dimension;
  pos: Vector3;
  until: number;
}

interface Kit {
  ammo: number;
  lastShot: number;
  regenAt: number;
  ready: Record<string, number>;
  cdLen: Record<string, number>;
  rageLines: Entity[];
  symFx?: Entity;
  shield?: { e?: Entity; hits: number; max: number; until: number };
  drones: Drone[];
  dronesUntil: number;
  traps: Trap[];
}

const kits = new Map<string, Kit>();

function kit(p: Player): Kit {
  let k = kits.get(p.id);
  if (!k) {
    k = { ammo: ammoMax(data(p)), lastShot: 0, regenAt: 0, ready: {}, cdLen: {}, rageLines: [], drones: [], dronesUntil: 0, traps: [] };
    kits.set(p.id, k);
  }
  return k;
}

function symbiote(p: Player, d: PData) {
  return symActive(p, d);
}

/** The symbiote's powers answer only while you wear the full Symbiote Suit. */
export function symbioteReady(p: Player, d: PData) {
  return symActive(p, d);
}

const now = () => system.currentTick;

function ready(k: Kit, key: string) {
  return now() >= (k.ready[key] ?? 0);
}

function startCd(k: Kit, key: string, ticks: number, p?: Player, category?: string) {
  k.ready[key] = now() + ticks;
  k.cdLen[key] = ticks;
  if (p && category) sweep(p, category, ticks);
}

/** Show a cooldown on the ability's hotbar icon (the white sweep), matching the real cooldown. */
function sweep(p: Player, category: string, ticks: number) {
  if (ticks > 2) safe(() => p.startItemCooldown(category, ticks));
}

/** Seconds left and the recharged fraction of a cooldown (for the HUD). */
export function cooldown(p: Player, key: string): { left: number; frac: number } {
  const k = kit(p);
  const end = k.ready[key] ?? 0;
  const len = k.cdLen[key] ?? 1;
  const left = Math.max(0, end - now());
  return { left: Math.ceil(left / 20), frac: left <= 0 ? 1 : 1 - left / len };
}

function chest(p: Player): Vector3 {
  const back = yawDir(p.getRotation().y);
  return V.add(p.location, { x: -back.x * 0.25, y: 1.3, z: -back.z * 0.25 });
}

const center = (e: Entity) => bodyCenter(e);

// ------------------------------------------------------------------ web ammo
export function ammoMax(d: PData): number {
  return 20 + Math.floor(rank(d, 'webs') / 2) * 2;
}

export function ammo(p: Player): { cur: number; max: number } {
  const k = kit(p);
  const max = ammoMax(data(p));
  if (k.ammo > max) k.ammo = max;
  return { cur: k.ammo, max };
}

/** Web Shot ability: costs ammo (1, or 2 for a web strike); the cartridge reloads by itself. */
export function webShotAbility(p: Player, item: ItemStack) {
  const k = kit(p);
  const need = p.isSneaking ? 2 : 1;
  if (k.ammo < need) {
    actionbar(p, '§cOut of webs! §7Reloading...');
    psound(p, 'random.click', 0.6, 1.6);
    return;
  }
  if (shotPress(p, item)) {
    k.ammo -= need;
    k.lastShot = now();
  }
}

function tickAmmo(p: Player, k: Kit, d: PData) {
  const max = ammoMax(d);
  if (k.ammo >= max || now() - k.lastShot < 16 || now() < k.regenAt) return;
  k.ammo++;
  const base = hasMod(d, 'websaver') ? 3 : 6;
  k.regenAt = now() + Math.max(2, Math.round(base - rank(d, 'webs') * 0.12));
}

// ------------------------------------------------------------------ gadgets
export interface Gadget {
  id: string;
  name: string;
  level: number;
  cd: number;
  desc: string;
}

export const GADGETS: Gadget[] = [
  { id: 'bomb', name: 'Web Bomb', level: 1, cd: 100, desc: 'A thrown web grenade that webs everyone it bursts on.' },
  { id: 'electric', name: 'Electric Web', level: 1, cd: 140, desc: 'A shocking web: stuns its target and jumps to enemies close by.' },
  { id: 'impact', name: 'Impact Web', level: 3, cd: 70, desc: 'A heavy web that knocks an enemy away and pins them to walls.' },
  { id: 'burst', name: 'Web Burst', level: 5, cd: 260, desc: 'Leap up and web every enemy around you.' },
  { id: 'trap', name: 'Web Trap', level: 7, cd: 160, desc: 'A web mine. When an enemy walks close, everyone near is webbed and pulled in.' },
  { id: 'drones', name: 'Spider-Drones', level: 9, cd: 600, desc: 'Robot spiders fly with you for 20 seconds and zap your enemies.' },
  { id: 'shield', name: 'Web Shield', level: 12, cd: 500, desc: 'A dome of webbing around you that soaks up 10 hits.' },
  { id: 'gravity', name: 'Gravity Web', level: 15, cd: 400, desc: 'Lifts every enemy around you helplessly into the air.' },
  { id: 'blast', name: 'Air Blast', level: 18, cd: 320, desc: 'Compressed air that throws back every enemy in front of you.' },
];

export function gadgetUnlocked(d: PData, g: Gadget) {
  return d.hero.level >= g.level || d.settings.unlockAll;
}

export function gadgetLevel(d: PData) {
  return Math.min(4, Math.floor(rank(d, 'webs') / 5));
}

export function selectedGadget(d: PData): Gadget {
  const g = GADGETS.find((x) => x.id === d.gadget);
  return g && gadgetUnlocked(d, g) ? g : GADGETS[0];
}

export function selectGadget(p: Player, id: string) {
  const d = data(p);
  d.gadget = id;
  save(p);
}

function cdFactor(d: PData) {
  let f = gadgetCooldown(d);
  if (hasMod(d, 'gadgeteer')) f *= 0.75;
  if (hasSkill(d, 'gadget_overclock')) f *= 0.85;
  return f;
}

export function useGadget(p: Player) {
  const d = data(p);
  if (!d.powers) {
    actionbar(p, '§7You need spider powers first.');
    return;
  }
  const k = kit(p);
  if (p.isSneaking) {
    const list = GADGETS.filter((g) => gadgetUnlocked(d, g));
    const i = list.findIndex((g) => g.id === selectedGadget(d).id);
    const next = list[(i + 1) % list.length];
    selectGadget(p, next.id);
    const left = (k.ready['g:' + next.id] ?? 0) - now();
    if (left > 2) sweep(p, 'spidey_ab_gadgets', left);
    psound(p, 'random.click', 0.7, 1.4);
    actionbar(p, `§eGadget: §f${next.name}  §7(${list.length} unlocked · sneak + use to switch)`);
    return;
  }
  const g = selectedGadget(d);
  const key = 'g:' + g.id;
  if (!ready(k, key)) {
    actionbar(p, `§7${g.name} recharging: §f${cooldown(p, key).left}s`);
    return;
  }
  if (fireGadget(p, d, k, g)) {
    startCd(k, key, Math.round(g.cd * cdFactor(d)), p, 'spidey_ab_gadgets');
    addXp(p, 2);
  }
}

function fireGadget(p: Player, d: PData, k: Kit, g: Gadget): boolean {
  switch (g.id) {
    case 'bomb': return throwWebBomb(p);
    case 'burst': return webBurst(p);
    case 'electric': return electricWeb(p, d);
    case 'impact': return impactWeb(p, d);
    case 'trap': return webTrap(p, k);
    case 'drones': return launchDrones(p, d, k);
    case 'shield': return raiseShield(p, d, k);
    case 'gravity': return gravityWeb(p, d);
    case 'blast': return airBlast(p, d);
  }
  return false;
}

function noTarget(p: Player, what: string) {
  actionbar(p, `§7No target in sight §8(${what})`);
  return false;
}

function electricWeb(p: Player, d: PData): boolean {
  const first = aimTarget(p, webRange(d));
  if (!first) return noTarget(p, 'Electric Web');
  const chain: Entity[] = [first];
  const extra = hasSkill(d, 'shock_web') ? 5 : 2;
  let last = first;
  for (let i = 0; i < extra; i++) {
    const next = hostilesNear(p, last.location, 6).filter((e) => !chain.includes(e))
      .sort((a, b) => V.dist(a.location, last.location) - V.dist(b.location, last.location))[0];
    if (!next) break;
    chain.push(next);
    last = next;
  }
  act(p, 'thwip_r');
  sound(p.dimension, 'spidey.zap', p.location, 1, rand(0.9, 1.1));
  const dmg = 4 + rank(d, 'webs') * 0.25;
  chain.forEach((e, i) => {
    system.runTimeout(() => {
      if (!valid(e) || !valid(p)) return;
      if (i === 0) flashPlayerLine(p, 6, LINE_ZAP, () => (valid(e) ? center(e) : undefined), 1, FROM_RHAND);
      else {
        const prev = chain[i - 1];
        flashLine(p.dimension, 6, LINE_ZAP, () => (valid(e) ? { at: valid(prev) ? center(prev) : center(e), to: center(e) } : undefined), 1);
      }
      hurt(p, e, i === 0 ? dmg : dmg * 0.7, '§b');
      webEntity(e, 1, p);
      effect(e, 'slowness', 70, 3, false);
      effect(e, 'weakness', 70, 0, false);
      particle(e.dimension, 'spidey:hit_spark', center(e));
      particle(e.dimension, 'spidey:rift_spark', center(e));
      sound(e.dimension, 'spidey.zap', e.location, 0.7, 1.3);
    }, i * 3);
  });
  addFocus(p, 6);
  return true;
}

function impactWeb(p: Player, d: PData): boolean {
  const t = aimTarget(p, webRange(d));
  if (!t) return noTarget(p, 'Impact Web');
  act(p, 'thwip_both');
  sound(p.dimension, 'spidey.thwip', p.location, 1, 0.8);
  flashPlayerLine(p, 4, LINE_WEB, () => (valid(t) ? center(t) : undefined), 1, FROM_RHAND);
  const dir = V.norm({ x: t.location.x - p.location.x, y: 0, z: t.location.z - p.location.z });
  hurt(p, t, 3 + rank(d, 'webs') * 0.2, '§f');
  safe(() => t.applyKnockback({ x: dir.x * 2.2, z: dir.z * 2.2 }, 0.3));
  system.runTimeout(() => {
    if (!valid(t)) return;
    const behind = V.add(t.location, { x: dir.x * 0.9, y: 1, z: dir.z * 0.9 });
    const pinned = isSolid(t.dimension, V.floor(behind));
    webEntity(t, pinned ? 3 : 2, p);
    particle(t.dimension, 'spidey:web_splat', center(t));
    if (pinned) {
      effect(t, 'slowness', 120, 9, false);
      particle(t.dimension, 'spidey:wrap', center(t));
      sound(t.dimension, 'spidey.wrap', t.location, 1, 0.9);
      actionbar(p, '§fPINNED TO THE WALL!');
    }
  }, 6);
  addFocus(p, 5);
  return true;
}

function webTrap(p: Player, k: Kit): boolean {
  const hit = safe(() => p.dimension.getBlockFromRay(p.getHeadLocation(), p.getViewDirection(), {
    maxDistance: 14, includePassableBlocks: false, includeLiquidBlocks: false,
  }));
  const pos = hit ? V.add(hit.block.location, { x: 0.5, y: 1.05, z: 0.5 }) : V.add(p.location, { x: 0, y: 0.05, z: 0 });
  k.traps.push({ dim: p.dimension, pos, until: now() + 1200 });
  if (k.traps.length > 3) k.traps.shift();
  act(p, 'throw');
  sound(p.dimension, 'spidey.thwip', p.location, 1, 0.6);
  particle(p.dimension, 'spidey:web_splat', pos);
  actionbar(p, `§fWeb Trap set §7(${k.traps.length}/3 active)`);
  return true;
}

function tickTraps(p: Player, k: Kit) {
  if (!k.traps.length) return;
  k.traps = k.traps.filter((t) => {
    if (now() > t.until) return false;
    if (now() % 20 === 0) particle(t.dim, 'spidey:web_dot', t.pos);
    if (t.dim.id !== p.dimension.id) return true;
    if (!hostilesNear(p, t.pos, 2.6).length) return true;
    particle(t.dim, 'spidey:web_burst', t.pos);
    sound(t.dim, 'spidey.web_bomb', t.pos, 1.2, 1.1);
    for (const e of hostilesNear(p, t.pos, 5.5)) {
      const to = V.norm(V.sub(t.pos, e.location));
      safe(() => e.applyKnockback({ x: to.x * 1.2, z: to.z * 1.2 }, 0.2));
      webEntity(e, 3, p);
      hurt(p, e, 3, '§f');
      flashLine(t.dim, 8, LINE_WEB, () => (valid(e) ? { at: t.pos, to: center(e) } : undefined));
    }
    addXp(p, 3);
    return false;
  });
}

function launchDrones(p: Player, d: PData, k: Kit): boolean {
  clearDrones(k);
  const n = 2 + (rank(d, 'webs') >= 10 ? 1 : 0) + (hasSkill(d, 'double_drones') ? 2 : 0);
  for (let i = 0; i < n; i++) {
    const e = safe(() => p.dimension.spawnEntity('spidey:spider_drone', V.add(p.location, { x: 0, y: 2.2, z: 0 })));
    if (!e) continue;
    KEEP.add(e.id);
    // a drone rides on the player and circles them in its model, so it never falls behind
    safe(() => e.setProperty('spidey:slot', Math.round(i * 5 / n) % 5));
    const mounted = attach(p, e);
    safe(() => e.setProperty('spidey:mounted', mounted));
    k.drones.push({ e, phase: (i / n) * Math.PI * 2, next: now() + 12 + i * 5 });
  }
  k.dronesUntil = now() + 400;
  sound(p.dimension, 'spidey.drone', p.location, 1, 1);
  act(p, 'throw');
  actionbar(p, `§b${k.drones.length} Spider-Drones deployed §7(20s)`);
  return k.drones.length > 0;
}

function clearDrones(k: Kit) {
  for (const dr of k.drones) {
    KEEP.delete(dr.e.id);
    if (valid(dr.e)) {
      particle(dr.e.dimension, 'spidey:smoke', dr.e.location);
      safe(() => dr.e.remove());
    }
  }
  k.drones = [];
}

function tickDrones(p: Player, k: Kit, d: PData) {
  if (!k.drones.length) return;
  if (now() > k.dronesUntil || !valid(p)) {
    clearDrones(k);
    return;
  }
  const foes = now() % 4 === 0 ? hostilesNear(p, p.location, 13) : undefined;
  const base = V.add(p.location, { x: 0, y: 2.3, z: 0 });
  k.drones = k.drones.filter((dr) => valid(dr.e));
  for (const dr of k.drones) {
    const a = now() * 0.07 + dr.phase;
    const mounted = isAttached(dr.e);
    const pos = V.add(base, { x: Math.cos(a) * 1.6, y: Math.sin(now() * 0.11 + dr.phase) * 0.3, z: Math.sin(a) * 1.6 });
    // (the model is drawn 1.42 below its entity, for the shoulder anchor; a free drone makes up for it)
    if (!mounted) safe(() => dr.e.teleport(V.add(pos, { x: 0, y: 1.42, z: 0 })));
    let face = { x: -Math.sin(a), y: 0, z: Math.cos(a) };
    if (foes && foes.length && now() >= dr.next) {
      const target = foes.sort((x, y) => V.dist(x.location, pos) - V.dist(y.location, pos))[0];
      face = V.norm(V.sub(target.location, pos));
      dr.next = now() + 16;
      // the zap leaves from above the shoulder on the target's side, where a circling drone is
      const zapFrom = () => {
        const to = V.norm({ x: target.location.x - p.location.x, y: 0, z: target.location.z - p.location.z });
        return V.add(p.location, { x: to.x * 1.3, y: 2.2, z: to.z * 1.3 });
      };
      flashLine(p.dimension, 4, LINE_ZAP, () => (valid(p) && valid(target) ? { at: zapFrom(), to: center(target) } : undefined), 1);
      hurt(p, target, 2 + rank(d, 'webs') * 0.12, '§b');
      particle(target.dimension, 'spidey:hit_spark', center(target));
      if (Math.random() < 0.3) webEntity(target, 1, p);
      sound(p.dimension, 'spidey.zap', pos, 0.5, 1.6);
    }
    safe(() => {
      dr.e.setProperty('spidey:fx', Math.round(face.x * 100) / 100);
      dr.e.setProperty('spidey:fz', Math.round(face.z * 100) / 100);
    });
  }
}

function raiseShield(p: Player, d: PData, k: Kit): boolean {
  dropShield(k, false);
  const max = 10 + (hasSkill(d, 'shield_plus') ? 6 : 0);
  const e = safe(() => p.dimension.spawnEntity('spidey:web_shield', p.location));
  if (e) {
    KEEP.add(e.id);
    attach(p, e);
  }
  k.shield = { e, hits: max, max, until: now() + 300 };
  effect(p, 'resistance', 300, 1, false);
  act(p, 'blossom');
  sound(p.dimension, 'spidey.wrap', p.location, 1.2, 0.8);
  particle(p.dimension, 'spidey:web_burst', V.add(p.location, { x: 0, y: 1, z: 0 }));
  return true;
}

function dropShield(k: Kit, burst: boolean) {
  const sh = k.shield;
  if (!sh) return;
  k.shield = undefined;
  if (sh.e) {
    KEEP.delete(sh.e.id);
    if (valid(sh.e)) {
      if (burst) {
        particle(sh.e.dimension, 'spidey:web_burst', V.add(sh.e.location, { x: 0, y: 1, z: 0 }));
        sound(sh.e.dimension, 'spidey.web_bomb', sh.e.location, 1, 1.4);
      }
      safe(() => sh.e!.remove());
    }
  }
}

export function shieldState(p: Player): { hits: number; max: number } | undefined {
  const sh = kits.get(p.id)?.shield;
  return sh ? { hits: sh.hits, max: sh.max } : undefined;
}

function tickShield(p: Player, k: Kit) {
  const sh = k.shield;
  if (!sh) return;
  if (now() > sh.until) {
    dropShield(k, true);
    return;
  }
  // attached shields ride on the player; only a shield that could not attach is moved by hand
  if (sh.e && valid(sh.e) && !isAttached(sh.e)) safe(() => sh.e!.teleport(V.add(p.location, { x: 0, y: 1.42, z: 0 })));
}

/**
 * Called first when a player is hurt. The Web Shield and Arachnid Instinct can cancel the hit
 * (the damage is healed straight back). Returns true when the hit was absorbed.
 */
export function absorbHit(p: Player, amount: number, cause: string): boolean {
  if (cause === 'fall' || cause === 'void' || cause === 'suicide' || amount <= 0) return false;
  const k = kit(p);
  if (k.shield) {
    k.shield.hits--;
    system.run(() => {
      if (!valid(p)) return;
      particle(p.dimension, 'spidey:web_dot', V.add(p.location, { x: rand(-1, 1), y: rand(0.5, 2), z: rand(-1, 1) }));
      sound(p.dimension, 'spidey.wrap', p.location, 0.6, 1.5);
      if (k.shield && k.shield.hits <= 0) {
        dropShield(k, true);
        actionbar(p, '§cWeb Shield broken!');
      }
    });
    return true;
  }
  if ((instinctUntil.get(p.id) ?? 0) > now()) {
    const side = V.rotY(yawDir(p.getRotation().y), Math.random() < 0.5 ? 90 : -90);
    system.run(() => {
      if (!valid(p)) return;
      dodgeDash(p, side, 0.9, 8);
      actionbar(p, '§b§lINSTINCT DODGE');
    });
    return true;
  }
  return false;
}

function gravityWeb(p: Player, d: PData): boolean {
  const foes = hostilesNear(p, p.location, 9 + rank(d, 'webs') * 0.15);
  if (!foes.length) {
    actionbar(p, '§7No enemies close enough for the Gravity Web.');
    return false;
  }
  act(p, 'blossom');
  sound(p.dimension, 'spidey.blossom', p.location, 1, 0.7);
  particle(p.dimension, 'spidey:vortex', V.add(p.location, { x: 0, y: 1, z: 0 }));
  for (const e of foes) {
    flashPlayerLine(p, 7, LINE_WEB, () => (valid(e) ? center(e) : undefined), 3, FROM_CHEST);
    effect(e, 'levitation', 55, 1, false);
    webEntity(e, 2, p);
    hurt(p, e, 2, '§f');
    system.runTimeout(() => {
      if (valid(e)) effect(e, 'slowness', 60, 2, false);
    }, 55);
  }
  addFocus(p, 8);
  return true;
}

function airBlast(p: Player, d: PData): boolean {
  const look = p.getViewDirection();
  const flat = V.norm({ x: look.x, y: 0, z: look.z });
  act(p, 'throw');
  sound(p.dimension, 'spidey.heavy_impact', p.location, 1.2, 1.5);
  sound(p.dimension, 'spidey.whoosh', p.location, 1, 0.6);
  for (let i = 1; i <= 6; i++) particle(p.dimension, 'spidey:smoke', V.add(p.location, { x: flat.x * i * 1.4, y: 1.1, z: flat.z * i * 1.4 }));
  particle(p.dimension, 'spidey:shockwave', V.add(p.location, { x: flat.x * 2, y: 0.2, z: flat.z * 2 }));
  cmd(p, 'camerashake add @s 0.3 0.25 positional');
  for (const e of hostilesNear(p, p.location, 10)) {
    const to = V.sub(e.location, p.location);
    const dir = V.norm({ x: to.x, y: 0, z: to.z });
    if (V.dot(dir, flat) < 0.45) continue;
    safe(() => e.applyKnockback({ x: dir.x * 3.0, z: dir.z * 3.0 }, 0.6));
    hurt(p, e, 5 + rank(d, 'webs') * 0.3, '§f');
    effect(e, 'weakness', 80, 0, false);
  }
  setVelocity(p, { x: -flat.x * 0.35, y: 0.15, z: -flat.z * 0.35 });
  return true;
}

// ------------------------------------------------------------------ symbiote powers
export interface SymPower {
  id: string;
  name: string;
  cd: number;
  desc: string;
}

export const SYM_POWERS: SymPower[] = [
  { id: 'lash', name: 'Tendril Lash', cd: 20, desc: 'Keep pressing for a chain: whip, cross-cut, then a skewer that hits twice as hard.' },
  { id: 'yank', name: 'Symbiote Yank', cd: 100, desc: 'A tendril grabs an enemy, drags them to you and slams them.' },
  { id: 'spikes', name: 'Abyss Spikes', cd: 170, desc: 'Black spikes tear up through the ground in a line ahead of you and throw enemies into the air.' },
  { id: 'explosion', name: 'Symbiote Explosion', cd: 500, desc: 'The symbiote bursts out in every direction and throws everything back.' },
  { id: 'rage', name: 'Venom Rage', cd: 2400, desc: '20 seconds of fury: +50% damage, faster, tougher, healing, and tendrils that strike everyone close by.' },
];

export function selectedSym(d: PData): SymPower {
  return SYM_POWERS.find((s) => s.id === d.symPower) ?? SYM_POWERS[0];
}

export function useSymbiote(p: Player) {
  const d = data(p);
  if (!d.powers || !symbioteReady(p, d)) {
    actionbar(p, '§8Nothing answers. §7(Symbiote powers work only while you wear the full Symbiote Suit.)');
    return;
  }
  const k = kit(p);
  if (p.isSneaking) {
    const i = SYM_POWERS.findIndex((s) => s.id === selectedSym(d).id);
    const next = SYM_POWERS[(i + 1) % SYM_POWERS.length];
    d.symPower = next.id;
    save(p);
    const left = (k.ready['s:' + next.id] ?? 0) - now();
    if (left > 2) sweep(p, 'spidey_ab_symbiote', left);
    psound(p, 'spidey.symbiote', 0.5, 1.4);
    actionbar(p, `§5Symbiote: §f${next.name}  §7(sneak + use to switch)`);
    return;
  }
  const pw = selectedSym(d);
  const key = 's:' + pw.id;
  if (!ready(k, key)) {
    if (pw.cd > 40) actionbar(p, `§8${pw.name} recharging: §f${cooldown(p, key).left}s`);
    return;
  }
  let ok = false;
  if (pw.id === 'lash') ok = tendrilLash(p, d);
  else if (pw.id === 'yank') ok = symbioteYank(p, d);
  else if (pw.id === 'spikes') ok = abyssSpikes(p, d);
  else if (pw.id === 'explosion') ok = symbioteExplosion(p, d);
  else if (pw.id === 'rage') ok = venomRage(p, k);
  if (ok) {
    startCd(k, key, pw.cd, p, 'spidey_ab_symbiote');
    d.corruption = Math.min(100, d.corruption + (pw.id === 'lash' ? 0.3 : 2));
    save(p);
  }
}

// Every tendril starts on the player's body (back, chest or hand) and rides on them, so it stays
// stuck to the suit while you move. The Rage tendrils and Explosion spikes are a model worn on
// the player (spidey:sym_aura), which moves and turns with you like part of the suit.

/** A tendril that whips from the player's body to `to` and pulls back in. */
function tendril(p: Player, ticks: number, to: () => Vector3 | undefined, from = FROM_BACK, retract = 3) {
  flashPlayerLine(p, ticks, LINE_TENDRIL, to, retract, from);
}

/** Wear the symbiote's tendrils (mode 0) or its burst of spikes (mode 1) for `ticks`. */
function symWear(p: Player, mode: number, ticks: number): Entity | undefined {
  const e = safe(() => p.dimension.spawnEntity('spidey:sym_aura', p.location));
  if (!e) return undefined;
  safe(() => e.setProperty('spidey:mode', mode));
  KEEP.add(e.id);
  // one that can't ride on the player would trail behind: better none at all
  if (!attach(p, e)) {
    KEEP.delete(e.id);
    safe(() => e.remove());
    return undefined;
  }
  system.runTimeout(() => {
    KEEP.delete(e.id);
    if (valid(e)) safe(() => e.remove());
  }, ticks);
  return e;
}

/** A tendril hit: damage, a dark spark, and a shove away from the player. */
function symHit(p: Player, e: Entity, dmg: number, push: number, lift: number) {
  if (!valid(e)) return;
  hurt(p, e, dmg, '§5');
  particle(e.dimension, 'spidey:hit_spark_dark', center(e));
  const out = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
  if (push || lift) safe(() => e.applyKnockback({ x: out.x * push, z: out.z * push }, lift));
}

/** Height of the ground at (x, z), looking a few blocks up and down from `y`. */
function groundAt(p: Player, x: number, y: number, z: number): number | undefined {
  const hit = safe(() => p.dimension.getBlockFromRay({ x, y: y + 2.5, z }, { x: 0, y: -1, z: 0 }, { maxDistance: 7, includePassableBlocks: false }));
  return hit ? hit.block.location.y + 1 : undefined;
}

/** Spikes erupting from the ground, one step after the other, each enemy hit once. */
function abyssSpikes(p: Player, d: PData): boolean {
  if (!p.isOnGround) {
    // from the air: dive first, the spikes start where you land
    setVelocity(p, { x: 0, y: -1.4, z: 0 });
  }
  act(p, 'slam');
  sound(p.dimension, 'spidey.surge', p.location, 1.1, 1.2);
  const look = p.getViewDirection();
  const flat = V.norm({ x: look.x, y: 0, z: look.z });
  const bonus = meleeBonus(d, true);
  const hit = new Set<string>();
  system.runTimeout(() => {
    if (!valid(p)) return;
    let y = p.location.y;
    const from = { ...p.location };
    particle(p.dimension, 'spidey:shockwave_dark', from);
    cmd(p, 'camerashake add @s 0.35 0.45 positional');
    for (let i = 1; i <= 10; i++) {
      system.runTimeout(() => {
        if (!valid(p)) return;
        const at = V.add(from, V.mul(flat, i * 1.35));
        const g = groundAt(p, at.x, y, at.z);
        if (g === undefined) return;
        y = g;
        at.y = g;
        particle(p.dimension, 'spidey:fx_spikes', at);
        particle(p.dimension, 'spidey:fx_goo_chunks', at);
        if (i % 2) sound(p.dimension, 'spidey.tendril', at, 1, 0.55 + i * 0.05);
        for (const e of hostilesNear(p, at, 2)) {
          if (hit.has(e.id)) continue;
          hit.add(e.id);
          symHit(p, e, 9 + bonus * 1.4, 0.35, 0.85);
          effect(e, 'slowness', 40, 2, false);
          sound(e.dimension, 'spidey.kick_hit', e.location, 0.9, 0.7);
        }
      }, i);
    }
    system.runTimeout(() => valid(p) && addFocus(p, 4 + hit.size * 3), 12);
  }, 6);
  return true;
}

// ------ the lash chain
const lashChain = new Map<string, { n: number; at: number }>();

function tendrilLash(p: Player, d: PData): boolean {
  const c = lashChain.get(p.id);
  const n = c && now() - c.at < 45 ? (c.n + 1) % 3 : 0;
  lashChain.set(p.id, { n, at: now() });
  if (n === 2) return skewer(p, d);
  act(p, n ? 'throw' : 'tendril_lash');
  sound(p.dimension, 'spidey.tendril', p.location, 1.2, rand(0.85, 1.0));
  sound(p.dimension, 'spidey.whoosh', p.location, 0.8, 0.7);
  const look = p.getViewDirection();
  const flat = V.norm({ x: look.x, y: 0, z: look.z });
  const targets = hostilesNear(p, p.location, 8).filter((e) => {
    const to = V.norm(V.sub(e.location, p.location));
    return V.dot({ x: to.x, y: 0, z: to.z }, flat) > -0.25;
  }).slice(0, 6);
  const bonus = meleeBonus(d, true);
  if (!targets.length) {
    // nothing in reach: four tendrils crack the air in a fan in front of you
    [-36, -12, 12, 36].forEach((off, i) => {
      const dir = V.rotY(flat, off);
      system.runTimeout(() => {
        if (valid(p)) tendril(p, 6, () => V.add(bodyPoint(p, FROM_CHEST), V.add(V.mul(dir, 5.5), { x: 0, y: 0.5 - i * 0.2, z: 0 })));
      }, i);
    });
    return true;
  }
  targets.forEach((e, i) => {
    system.runTimeout(() => {
      if (!valid(p) || !valid(e)) return;
      tendril(p, 7, () => (valid(e) ? center(e) : undefined));
      system.runTimeout(() => {
        if (!valid(p) || !valid(e)) return;
        // the first two whips keep them in reach (dragging the far ones closer): the skewer sends them flying
        const far = Math.hypot(e.location.x - p.location.x, e.location.z - p.location.z);
        symHit(p, e, 5 + bonus, clamp((3 - far) * 0.35, -1.3, 0.3), n ? 0.42 : 0.24);
        sound(e.dimension, 'spidey.kick_hit', e.location, 0.8, rand(0.7, 0.85));
      }, 2);
    }, i);
  });
  cmd(p, 'camerashake add @s 0.18 0.15 positional');
  addFocus(p, 4 + targets.length * 2);
  return true;
}

/** The end of the lash chain: every tendril at once into the enemy you look at, straight through to the ones behind. */
function skewer(p: Player, d: PData): boolean {
  act(p, 'yank');
  const t = aimTarget(p, 11, 0.5);
  const look = p.getViewDirection();
  const tip = () => (t && valid(t) ? center(t) : V.add(bodyPoint(p, FROM_CHEST), V.mul(look, 7)));
  sound(p.dimension, 'spidey.tendril', p.location, 1.4, 0.6);
  sound(p.dimension, 'spidey.symbiote', p.location, 0.8, 1.3);
  for (const from of [FROM_BACK, FROM_CHEST, FROM_RHAND]) tendril(p, 9, tip, from, 3);
  system.runTimeout(() => {
    if (!valid(p)) return;
    const at = tip();
    const dmg = 10 + meleeBonus(d, true) * 2;
    particle(p.dimension, 'spidey:hit_spark_dark', at);
    particle(p.dimension, 'spidey:fx_dark_flash', at);
    particle(p.dimension, 'spidey:fx_goo_chunks', at);
    sound(p.dimension, 'spidey.heavy_impact', at, 1.2, 0.85);
    cmd(p, 'camerashake add @s 0.28 0.2 positional');
    if (t && valid(t)) symHit(p, t, dmg, 2.2, 0.5);
    for (const e of hostilesNear(p, at, 3)) if (e.id !== t?.id) symHit(p, e, dmg * 0.6, 1.6, 0.4);
    addFocus(p, 10);
  }, 3);
  return true;
}

function symbioteYank(p: Player, d: PData): boolean {
  const t = aimTarget(p, 18, 0.7);
  if (!t) {
    actionbar(p, '§8No enemy to grab. §7Look at an enemy (up to 18 blocks).');
    return false;
  }
  act(p, 'yank');
  sound(p.dimension, 'spidey.tendril', p.location, 1.3, 0.75);
  tendril(p, 14, () => (valid(t) ? center(t) : undefined), FROM_RHAND, 3);
  const boss = safe(() => t.matches({ families: ['spidey_boss'] }), false) === true || t.typeId === 'spidey:venom';
  for (let i = 2; i <= 8; i += 2) {
    system.runTimeout(() => {
      if (!valid(t) || !valid(p)) return;
      const to = V.norm({ x: p.location.x - t.location.x, y: 0, z: p.location.z - t.location.z });
      if (V.dist(t.location, p.location) > 2.2) safe(() => t.applyKnockback({ x: to.x * (boss ? 0.5 : 1.6), z: to.z * (boss ? 0.5 : 1.6) }, 0.22));
    }, i);
  }
  // lift it overhead, then a second tendril from the back slams it into the ground
  system.runTimeout(() => {
    if (!valid(t) || !valid(p)) return;
    safe(() => t.applyKnockback({ x: 0, z: 0 }, boss ? 0.4 : 0.9));
    tendril(p, 8, () => (valid(t) ? V.add(t.location, { x: 0, y: 1.6, z: 0 }) : undefined));
    sound(p.dimension, 'spidey.whoosh', p.location, 1, 0.6);
  }, 10);
  system.runTimeout(() => {
    if (!valid(t) || !valid(p)) return;
    safe(() => t.applyKnockback({ x: 0, z: 0 }, -1.6));
  }, 15);
  system.runTimeout(() => {
    if (!valid(t) || !valid(p)) return;
    hurt(p, t, 8 + meleeBonus(d, true) * 1.2, '§5');
    particle(t.dimension, 'spidey:hit_spark_dark', center(t));
    particle(t.dimension, 'spidey:shockwave_dark', t.location);
    sound(t.dimension, 'spidey.heavy_impact', t.location, 1.2, 0.75);
    cmd(p, 'camerashake add @s 0.35 0.25 positional');
    for (const e of hostilesNear(p, t.location, 3.5)) if (e.id !== t.id) symHit(p, e, 3, 1.2, 0.4);
    addFocus(p, 8);
  }, 18);
  return true;
}

function symbioteExplosion(p: Player, d: PData): boolean {
  act(p, 'surge');
  sound(p.dimension, 'spidey.surge', p.location, 1.3, 0.9);
  setVelocity(p, { x: 0, y: 0.4, z: 0 });
  particle(p.dimension, 'spidey:goo_spiral', p.location);
  system.runTimeout(() => {
    if (!valid(p)) return;
    symWear(p, 1, 16);
    const bonus = meleeBonus(d, true);
    const reach = 8 + rank(d, 'strength', true) * 0.15;
    const foes = hostilesNear(p, p.location, reach);
    // the worn spikes burst out in every direction; real tendrils also spear the closest enemies
    foes.slice(0, 6).forEach((e) => tendril(p, 8, () => (valid(e) ? center(e) : undefined), FROM_CHEST, 4));
    particle(p.dimension, 'spidey:shockwave_dark', p.location);
    particle(p.dimension, 'spidey:shockwave_dark', chest(p));
    sound(p.dimension, 'spidey.heavy_impact', p.location, 1.6, 0.55);
    sound(p.dimension, 'spidey.roar', p.location, 0.7, 1.3);
    cmd(p, 'camerashake add @s 0.55 0.5 positional');
    safe(() => p.camera.fade({ fadeColor: { red: 0.05, green: 0, blue: 0.08 }, fadeTime: { fadeInTime: 0.05, holdTime: 0.05, fadeOutTime: 0.35 } }));
    for (const e of foes) {
      symHit(p, e, 12 + bonus * 2, 2.6, 0.9);
      effect(e, 'weakness', 100, 1, false);
    }
    // two rings of spikes roll outwards through the ground and catch whoever got away
    particle(p.dimension, 'spidey:fx_dark_flash', p.location);
    const mid = { ...p.location };
    const caught = new Set(foes.map((e) => e.id));
    [3.2, 6].forEach((r, ring) => {
      system.runTimeout(() => {
        if (!valid(p)) return;
        const many = ring ? 14 : 9;
        for (let i = 0; i < many; i++) {
          const a = (i / many) * Math.PI * 2;
          const x = mid.x + Math.cos(a) * r, z = mid.z + Math.sin(a) * r;
          const g = groundAt(p, x, mid.y, z);
          if (g !== undefined) particle(p.dimension, 'spidey:fx_spikes', { x, y: g, z });
        }
        sound(p.dimension, 'spidey.tendril', mid, 1.2, 0.6 + ring * 0.15);
        for (const e of hostilesNear(p, mid, r + 1.6)) {
          if (caught.has(e.id)) continue;
          caught.add(e.id);
          symHit(p, e, 8 + bonus, 1.2, 0.8);
        }
      }, 3 + ring * 4);
    });
    addXp(p, 4);
  }, 8);
  return true;
}

function venomRage(p: Player, k: Kit): boolean {
  rageUntil.set(p.id, now() + 400);
  effect(p, 'strength', 400, 2, false);
  effect(p, 'speed', 400, 1, false);
  effect(p, 'resistance', 400, 1, false);
  effect(p, 'regeneration', 400, 1, false);
  sound(p.dimension, 'spidey.roar', p.location, 1.5, 0.75);
  sound(p.dimension, 'spidey.surge', p.location, 1, 0.7);
  safe(() => p.camera.fade({ fadeColor: { red: 0.25, green: 0, blue: 0.05 }, fadeTime: { fadeInTime: 0.1, holdTime: 0.25, fadeOutTime: 0.6 } }));
  cmd(p, 'camerashake add @s 0.4 0.6 positional');
  act(p, 'roar');
  particle(p.dimension, 'spidey:goo_spiral', p.location);
  killRage(k);
  k.symFx = symWear(p, 0, 400);
  actionbar(p, '§4§lVENOM RAGE §r§7+50% damage for 20 seconds');
  return true;
}

function killRage(k: Kit) {
  for (const e of k.rageLines) killLine(e);
  k.rageLines = [];
  if (k.symFx) {
    KEEP.delete(k.symFx.id);
    if (valid(k.symFx)) safe(() => k.symFx!.remove());
    k.symFx = undefined;
  }
}

function tickRage(p: Player, k: Kit) {
  if (!k.symFx) return;
  if (!raging(p) || !valid(k.symFx) || !symActive(p, data(p))) {
    killRage(k);
    if (raging(p)) rageUntil.delete(p.id);
    return;
  }
  // every 3/4 second the tendrils on your back lash out at up to three enemies close by
  if (now() % 15 !== 0) return;
  const d = data(p);
  hostilesNear(p, p.location, 8).slice(0, 3).forEach((e, i) => {
    system.runTimeout(() => {
      if (!valid(p) || !valid(e)) return;
      tendril(p, 6, () => (valid(e) ? center(e) : undefined));
      system.runTimeout(() => {
        if (!valid(p) || !valid(e)) return;
        symHit(p, e, 4 + meleeBonus(d, true) * 0.5, 0.9, 0.25);
        sound(p.dimension, 'spidey.tendril', e.location, 0.6, rand(0.8, 1.1));
      }, 2);
    }, i * 2);
  });
}

// ------------------------------------------------------------------ suit powers
export const SUIT_POWERS: Record<SuitId, { name: string; cd: number; desc: string }> = {
  homemade: { name: 'Underdog', cd: 1200, desc: 'Heal, fill half your Focus and get a burst of speed and toughness.' },
  classic: { name: 'Web Blast', cd: 1200, desc: 'Webs fly from you in every direction and wrap up every enemy around.' },
  bnd: { name: 'Arachnid Instinct', cd: 1500, desc: '15 seconds where the hormone takes over: you dodge every hit and move faster.' },
  black: { name: 'Dark Surge', cd: 1200, desc: 'Tendrils grab every enemy around you, drag them in and slam them down.' },
  multiverse: { name: 'Echo Strike', cd: 1400, desc: 'Echoes from other universes strike every enemy around you three times.' },
  amazing: { name: 'Web Lattice', cd: 1100, desc: 'A huge web net fires ahead of you: every enemy in front is pulled together and stuck.' },
  antivenom: { name: 'Purge', cd: 1300, desc: 'A white shockwave: heals you, clears bad effects and burns enemies (triple damage to symbiotes).' },
  integrated: { name: 'Golden Overdrive', cd: 1500, desc: '12 seconds of golden tech: faster, harder hits, and a golden web shock around you.' },
  doombreaker: { name: 'Tyrant\'s Volley', cd: 1400, desc: 'A force field goes up and green beams lash out at every enemy around you, three times over.' },
  cosmic: { name: 'Supernova', cd: 1700, desc: 'Gravity lets go of every enemy around you, holds them in the air, then a star goes off.' },
};

export function suitPowerKey(p: Player): string | undefined {
  const full = worn(p).full;
  return full ? 'p:' + full : undefined;
}

export function useSuitPower(p: Player) {
  const d = data(p);
  if (!d.powers) {
    actionbar(p, '§7You need spider powers first.');
    return;
  }
  const full = worn(p).full;
  if (!full) {
    actionbar(p, '§7Suit Power needs a §fcomplete suit§7: mask, chest, legs and boots of the same suit.');
    return;
  }
  const k = kit(p);
  const key = 'p:' + full;
  const sp = SUIT_POWERS[full];
  if (!ready(k, key)) {
    actionbar(p, `§6${sp.name} §7recharging: §f${cooldown(p, key).left}s`);
    return;
  }
  startCd(k, key, sp.cd, p, 'spidey_ab_power');
  sound(p.dimension, 'spidey.levelup', p.location, 0.8, 1.3);
  safe(() => p.onScreenDisplay.setTitle('§6' + sp.name, { subtitle: '§7SUIT POWER', fadeInDuration: 2, stayDuration: 20, fadeOutDuration: 8 }));
  const foes = hostilesNear(p, p.location, 14);
  const bonus = meleeBonus(d, symbiote(p, d));
  const c = V.add(p.location, { x: 0, y: 1.2, z: 0 });
  switch (full) {
    case 'homemade': {
      const hp = safe(() => p.getComponent('minecraft:health'));
      if (hp) safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 10)));
      addFocus(p, 50);
      effect(p, 'speed', 200, 2, false);
      effect(p, 'resistance', 200, 1, false);
      particle(p.dimension, 'spidey:focus', p.location);
      break;
    }
    case 'classic':
      act(p, 'blossom');
      setVelocity(p, { x: 0, y: 0.6, z: 0 });
      sound(p.dimension, 'spidey.blossom', p.location, 1.2, 1);
      system.runTimeout(() => {
        if (!valid(p)) return;
        particle(p.dimension, 'spidey:web_burst', c);
        for (const e of foes) {
          if (!valid(e)) continue;
          flashPlayerLine(p, 9, LINE_WEB, () => (valid(e) ? center(e) : undefined), 3, FROM_CHEST);
          webEntity(e, 3, p);
          hurt(p, e, 4 + bonus * 0.5, '§f');
        }
      }, 6);
      break;
    case 'bnd':
      instinctUntil.set(p.id, now() + 300);
      effect(p, 'speed', 300, 2, false);
      effect(p, 'jump_boost', 300, 2, false);
      effect(p, 'night_vision', 320, 0, false);
      particle(p.dimension, 'spidey:sense', c);
      sound(p.dimension, 'spidey.hormone', p.location, 1, 1.2);
      break;
    case 'black':
      act(p, 'surge');
      sound(p.dimension, 'spidey.symbiote', p.location, 1.4, 0.7);
      for (const e of foes) {
        tendril(p, 10, () => (valid(e) ? center(e) : undefined));
        for (let i = 1; i <= 7; i += 2) {
          system.runTimeout(() => {
            if (!valid(e) || !valid(p)) return;
            const to = V.norm({ x: p.location.x - e.location.x, y: 0, z: p.location.z - e.location.z });
            if (V.dist(e.location, p.location) > 2) safe(() => e.applyKnockback({ x: to.x * 1.3, z: to.z * 1.3 }, 0.2));
          }, i);
        }
      }
      system.runTimeout(() => {
        if (!valid(p)) return;
        particle(p.dimension, 'spidey:shockwave_dark', p.location);
        sound(p.dimension, 'spidey.heavy_impact', p.location, 1.5, 0.5);
        cmd(p, 'camerashake add @s 0.6 0.5 positional');
        symWear(p, 1, 16);
        for (const e of hostilesNear(p, p.location, 6)) {
          hurt(p, e, 10 + bonus, '§5');
          safe(() => e.applyKnockback({ x: 0, z: 0 }, 0.9));
        }
      }, 11);
      break;
    case 'amazing': {
      act(p, 'thwip_both');
      sound(p.dimension, 'spidey.web_bomb', p.location, 1.2, 0.8);
      const look = p.getViewDirection();
      const flat = V.norm({ x: look.x, y: 0, z: look.z });
      const ahead = V.add(p.location, V.mul(flat, 6));
      const caught = hostilesNear(p, p.location, 16).filter((e) => {
        const to = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
        return V.dot(to, flat) > 0.45;
      });
      particle(p.dimension, 'spidey:web_burst', V.add(ahead, { x: 0, y: 1, z: 0 }));
      for (const e of caught) {
        flashPlayerLine(p, 10, LINE_WEB, () => (valid(e) ? center(e) : undefined), 3, FROM_CHEST);
        system.runTimeout(() => {
          if (!valid(e)) return;
          const to = V.sub(ahead, e.location);
          const dd = Math.max(1, V.len(to));
          safe(() => e.applyKnockback({ x: (to.x / dd) * Math.min(2.2, dd * 0.35), z: (to.z / dd) * Math.min(2.2, dd * 0.35) }, 0.25));
          webEntity(e, 3, p);
          hurt(p, e, 5 + bonus * 0.5, '§f');
          particle(e.dimension, 'spidey:web_burst', center(e));
        }, 4);
      }
      break;
    }
    case 'antivenom': {
      act(p, 'surge');
      sound(p.dimension, 'spidey.cure', p.location, 1.2, 1.1);
      sound(p.dimension, 'spidey.heavy_impact', p.location, 1, 1.2);
      particle(p.dimension, 'spidey:cure_swirl', p.location);
      particle(p.dimension, 'spidey:echo_burst', c);
      const hp = safe(() => p.getComponent('minecraft:health'));
      if (hp) safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 8)));
      for (const bad of ['poison', 'wither', 'weakness', 'slowness', 'blindness', 'darkness', 'nausea', 'mining_fatigue', 'hunger']) {
        safe(() => p.removeEffect(bad));
      }
      for (const e of hostilesNear(p, p.location, 9)) {
        const sym = e.typeId === 'spidey:venom' || e.typeId === 'spidey:symbiote' || e.typeId.includes('symbiote');
        hurt(p, e, (sym ? 3 : 1) * (8 + bonus * 0.6), '§f');
        particle(e.dimension, 'spidey:cure_swirl', e.location);
        const to = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
        safe(() => e.applyKnockback({ x: to.x * 1.6, z: to.z * 1.6 }, 0.45));
      }
      break;
    }
    case 'integrated': {
      overdriveUntil.set(p.id, now() + 240);
      effect(p, 'speed', 240, 2, false);
      effect(p, 'strength', 240, 2, false);
      effect(p, 'haste', 240, 1, false);
      sound(p.dimension, 'spidey.electric_hum', p.location, 1, 1.3);
      sound(p.dimension, 'spidey.levelup', p.location, 0.8, 0.8);
      particle(p.dimension, 'spidey:gold', c);
      for (let k = 0; k < 4; k++) {
        system.runTimeout(() => {
          if (!valid(p)) return;
          particle(p.dimension, 'spidey:electric_ring', p.location);
          sound(p.dimension, 'spidey.zap', p.location, 0.7, 1.4);
          for (const e of hostilesNear(p, p.location, 7)) {
            hurt(p, e, 4 + bonus * 0.4, '§6');
            particle(e.dimension, 'spidey:electric', center(e));
            effect(e, 'slowness', 40, 3, false);
          }
        }, k * 15);
      }
      break;
    }
    case 'doombreaker': {
      act(p, 'surge');
      effect(p, 'resistance', 160, 2, false);
      sound(p.dimension, 'spidey.electric_hum', p.location, 1.2, 0.7);
      for (let w = 0; w < 3; w++) {
        system.runTimeout(() => {
          if (!valid(p)) return;
          particle(p.dimension, 'spidey:force_ring', p.location);
          sound(p.dimension, 'spidey.zap', p.location, 1, 0.7 + w * 0.15);
          for (const e of hostilesNear(p, p.location, 14).slice(0, 8)) {
            flashPlayerLine(p, 6, LINE_ZAP, () => (valid(e) ? center(e) : undefined), 2, FROM_CHEST);
            particle(e.dimension, 'spidey:force_burst', center(e));
            hurt(p, e, 6 + bonus * 0.6, '§a');
            const to = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
            safe(() => e.applyKnockback({ x: to.x * 0.6, z: to.z * 0.6 }, 0.2));
          }
        }, 4 + w * 12);
      }
      break;
    }
    case 'cosmic': {
      act(p, 'blossom');
      sound(p.dimension, 'spidey.rift', p.location, 1, 0.6);
      sound(p.dimension, 'spidey.echo', p.location, 1, 0.6);
      particle(p.dimension, 'spidey:cosmic_gather', c);
      const held = hostilesNear(p, p.location, 13).slice(0, 14);
      for (const e of held) effect(e, 'levitation', 26, 2, false);
      system.runTimeout(() => {
        if (!valid(p)) return;
        particle(p.dimension, 'spidey:cosmic_nova', V.add(p.location, { x: 0, y: 1.4, z: 0 }));
        sound(p.dimension, 'spidey.nova', p.location, 1.6, 1);
        cmd(p, 'camerashake add @s 0.6 0.5 positional');
        const hp = safe(() => p.getComponent('minecraft:health'));
        if (hp) safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 6)));
        for (const e of held) {
          if (!valid(e) || V.dist(e.location, p.location) > 20) continue;
          safe(() => e.removeEffect('levitation'));
          particle(e.dimension, 'spidey:cosmic_spark', center(e));
          hurt(p, e, 14 + bonus, '§b');
          const to = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
          safe(() => e.applyKnockback({ x: to.x * 1.8, z: to.z * 1.8 }, 0.4));
        }
      }, 26);
      break;
    }
    case 'multiverse':
      for (let w = 0; w < 3; w++) {
        system.runTimeout(() => {
          if (!valid(p)) return;
          sound(p.dimension, 'spidey.rift', p.location, 0.7, 1.4 + w * 0.2);
          for (const e of hostilesNear(p, p.location, 14)) {
            particle(e.dimension, 'spidey:glitch', center(e));
            particle(e.dimension, 'spidey:gold', center(e));
            hurt(p, e, 6 + bonus * 0.6, '§6');
          }
        }, w * 10);
      }
      break;
  }
  addXp(p, 5);
}

// ------------------------------------------------------------------ tick & cleanup
export function tickKit(p: Player) {
  const k = kits.get(p.id);
  const d = data(p);
  if (!k) {
    if (d.powers) kit(p);
    return;
  }
  tickAmmo(p, k, d);
  if (system.currentTick % 5 === 0) tickTraps(p, k);
  tickDrones(p, k, d);
  tickShield(p, k);
  tickRage(p, k);
  if (hasMod(d, 'recovery') && system.currentTick % 60 === 0 && state(p).focus > 0) effect(p, 'regeneration', 50, 0, false);
}

/** Reset every cooldown (the debug command and "complete all" use this). */
export function resetCooldowns(p: Player) {
  const k = kit(p);
  k.ready = {};
  k.ammo = ammoMax(data(p));
}

/** Death ends Venom Rage and pulls back the drones, tendrils and shield. */
export function onKitDeath(id: string) {
  rageUntil.delete(id);
  const k = kits.get(id);
  if (!k) return;
  killRage(k);
  clearDrones(k);
  dropShield(k, false);
}

export function dropKit(id: string) {
  lashChain.delete(id);
  const k = kits.get(id);
  if (!k) return;
  clearDrones(k);
  dropShield(k, false);
  killRage(k);
  kits.delete(id);
}

void LINE_DARK;
void aimLine;
void playerLine;

/** Spider-Sense + sneak: spend half a Focus bar to heal. */
export function focusHeal(p: Player) {
  const s = state(p);
  if (!data(p).powers) return;
  if (s.focus < 50) {
    actionbar(p, '§7Focus Heal needs §6half a Focus bar§7. Land some hits first.');
    return;
  }
  const hp = safe(() => p.getComponent('minecraft:health'));
  if (!hp) return;
  s.focus -= 50;
  safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + 8)));
  act(p, 'breathe');
  particle(p.dimension, 'spidey:focus', p.location);
  sound(p.dimension, 'spidey.levelup', p.location, 0.6, 1.6);
  actionbar(p, '§a§lFOCUS HEAL §r§7+8 health');
}
