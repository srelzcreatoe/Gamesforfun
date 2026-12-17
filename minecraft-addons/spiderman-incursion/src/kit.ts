import { Dimension, Entity, ItemStack, Player, system, Vector3 } from '@minecraft/server';
import { instinctUntil, rageUntil, raging } from './buffs';
import { hurt } from './combat';
import { data, PData, save } from './data';
import { flashLine, KEEP, killLine, LINE_DARK, LINE_TENDRIL, LINE_WEB, LINE_ZAP, spawnLine, aimLine } from './lines';
import { hasMod, hasSkill } from './perks';
import { act } from './pose';
import {
  addFocus, aimTarget, handPos, hostilesNear, setVelocity, shotPress, state, throwWebBomb, webBurst, webEntity,
} from './powers';
import { addXp, gadgetCooldown, meleeBonus, rank, webRange } from './stats';
import { SuitId, worn } from './suits';
import { actionbar, cmd, effect, isSolid, particle, psound, rand, safe, sound, V, valid, yawDir } from './util';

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
  return d.bonded || worn(p).full === 'black';
}

/** The symbiote's powers answer once you have bonded with it, beaten Saga 2 (you keep a piece of it) or wear its suit. */
export function symbioteReady(p: Player, d: PData) {
  return d.bonded || d.done.includes(2) || worn(p).full === 'black';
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

const center = (e: Entity) => V.add(e.location, { x: 0, y: 1, z: 0 });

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
  actionbar(p, `§7No enemy in sight for the ${what}. §fIt aims at the enemy closest to where you look.`);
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
      const from = i === 0 ? () => handPos(p, 'r') : () => (valid(chain[i - 1]) ? center(chain[i - 1]) : center(e));
      flashLine(p.dimension, 6, LINE_ZAP, () => (valid(e) ? { at: from(), to: center(e) } : undefined), 1);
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
  flashLine(p.dimension, 4, LINE_WEB, () => (valid(t) ? { at: handPos(p, 'r'), to: center(t) } : undefined), 1);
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
    const pos = V.add(base, { x: Math.cos(a) * 1.7, y: Math.sin(now() * 0.11 + dr.phase) * 0.35, z: Math.sin(a) * 1.7 });
    safe(() => dr.e.teleport(pos));
    let face = { x: -Math.sin(a), y: 0, z: Math.cos(a) };
    if (foes && foes.length && now() >= dr.next) {
      const target = foes.sort((x, y) => V.dist(x.location, pos) - V.dist(y.location, pos))[0];
      face = V.norm(V.sub(target.location, pos));
      dr.next = now() + 16;
      const e = dr.e;
      flashLine(p.dimension, 4, LINE_ZAP, () => (valid(e) && valid(target) ? { at: e.location, to: center(target) } : undefined), 1);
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
  if (e) KEEP.add(e.id);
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
  if (sh.e && valid(sh.e)) safe(() => sh.e!.teleport(p.location));
}

/**
 * Called first when a player is hurt. The Web Shield and Arachnid Instinct can cancel the hit
 * (the damage is healed straight back). Returns true when the hit was absorbed.
 */
export function absorbHit(p: Player, amount: number, cause: string): boolean {
  if (cause === 'fall' || cause === 'void' || cause === 'suicide' || amount <= 0) return false;
  const hp = safe(() => p.getComponent('minecraft:health'));
  if (!hp || hp.currentValue <= 0) return false;
  const heal = () => safe(() => hp.setCurrentValue(Math.min(hp.effectiveMax, hp.currentValue + amount)));
  const k = kit(p);
  if (k.shield) {
    heal();
    k.shield.hits--;
    particle(p.dimension, 'spidey:web_dot', V.add(p.location, { x: rand(-1, 1), y: rand(0.5, 2), z: rand(-1, 1) }));
    sound(p.dimension, 'spidey.wrap', p.location, 0.6, 1.5);
    if (k.shield.hits <= 0) {
      dropShield(k, true);
      actionbar(p, '§cWeb Shield broken!');
    }
    return true;
  }
  if ((instinctUntil.get(p.id) ?? 0) > now()) {
    heal();
    act(p, Math.random() < 0.5 ? 'dodge_l' : 'dodge_r');
    sound(p.dimension, 'spidey.dodge', p.location, 0.8, 1.2);
    actionbar(p, '§b§lINSTINCT DODGE');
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
  const c = V.add(p.location, { x: 0, y: 1, z: 0 });
  for (const e of foes) {
    flashLine(p.dimension, 7, LINE_WEB, () => (valid(e) ? { at: c, to: center(e) } : undefined));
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
  { id: 'lash', name: 'Tendril Lash', cd: 24, desc: 'Tendrils whip out of your back at every enemy in front of you.' },
  { id: 'yank', name: 'Symbiote Yank', cd: 100, desc: 'A tendril grabs an enemy, drags them to you and slams them.' },
  { id: 'explosion', name: 'Symbiote Explosion', cd: 500, desc: 'The symbiote bursts out in every direction and throws everything back.' },
  { id: 'rage', name: 'Venom Rage', cd: 2400, desc: '20 seconds of fury: +50% damage, faster, tougher, healing, and tendrils that strike everyone close by.' },
];

export function selectedSym(d: PData): SymPower {
  return SYM_POWERS.find((s) => s.id === d.symPower) ?? SYM_POWERS[0];
}

export function useSymbiote(p: Player) {
  const d = data(p);
  if (!d.powers || !symbioteReady(p, d)) {
    actionbar(p, '§8Nothing answers. §7(Bond with the symbiote in Saga 2, or wear the full Symbiote Suit.)');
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
  else if (pw.id === 'explosion') ok = symbioteExplosion(p, d);
  else if (pw.id === 'rage') ok = venomRage(p, k);
  if (ok) {
    startCd(k, key, pw.cd, p, 'spidey_ab_symbiote');
    d.corruption = Math.min(100, d.corruption + (pw.id === 'lash' ? 0.3 : 2));
    save(p);
  }
}

function tendrilLash(p: Player, d: PData): boolean {
  act(p, 'tendril_lash');
  sound(p.dimension, 'spidey.tendril', p.location, 1, rand(0.9, 1.1));
  const look = p.getViewDirection();
  const flat = V.norm({ x: look.x, y: 0, z: look.z });
  const targets = hostilesNear(p, p.location, 7).filter((e) => {
    const to = V.norm(V.sub(e.location, p.location));
    return V.dot({ x: to.x, y: 0, z: to.z }, flat) > -0.2;
  }).slice(0, 5);
  const bonus = meleeBonus(d, true);
  if (!targets.length) {
    for (const off of [-30, 0, 30]) {
      const dir = V.rotY(flat, off);
      flashLine(p.dimension, 6, LINE_TENDRIL, () => (valid(p) ? { at: chest(p), to: V.add(chest(p), V.add(V.mul(dir, 5), { x: 0, y: 0.4, z: 0 })) } : undefined));
    }
    return true;
  }
  for (const e of targets) {
    flashLine(p.dimension, 7, LINE_TENDRIL, () => (valid(p) && valid(e) ? { at: chest(p), to: center(e) } : undefined));
    hurt(p, e, 5 + bonus, '§5');
    particle(p.dimension, 'spidey:hit_spark_dark', center(e));
    const out = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
    safe(() => e.applyKnockback({ x: out.x * 1.3, z: out.z * 1.3 }, 0.4));
  }
  addFocus(p, 4 + targets.length * 2);
  return true;
}

function symbioteYank(p: Player, d: PData): boolean {
  const t = aimTarget(p, 18, 0.7);
  if (!t) {
    actionbar(p, '§8No enemy to grab. §7Look at an enemy (up to 18 blocks).');
    return false;
  }
  act(p, 'yank');
  sound(p.dimension, 'spidey.tendril', p.location, 1.2, 0.8);
  flashLine(p.dimension, 11, LINE_TENDRIL, () => (valid(p) && valid(t) ? { at: chest(p), to: center(t) } : undefined));
  const boss = safe(() => t.matches({ families: ['spidey_boss'] }), false) === true || t.typeId === 'spidey:venom';
  for (let i = 2; i <= 8; i += 2) {
    system.runTimeout(() => {
      if (!valid(t) || !valid(p)) return;
      const to = V.norm({ x: p.location.x - t.location.x, y: 0, z: p.location.z - t.location.z });
      const far = V.dist(t.location, p.location) > 2.2;
      if (far) safe(() => t.applyKnockback({ x: to.x * (boss ? 0.5 : 1.5), z: to.z * (boss ? 0.5 : 1.5) }, 0.22));
    }, i);
  }
  system.runTimeout(() => {
    if (!valid(t) || !valid(p)) return;
    hurt(p, t, 6 + meleeBonus(d, true), '§5');
    safe(() => t.applyKnockback({ x: 0, z: 0 }, 0.7));
    particle(t.dimension, 'spidey:hit_spark_dark', center(t));
    particle(t.dimension, 'spidey:shockwave_dark', t.location);
    sound(t.dimension, 'spidey.kick_hit', t.location, 1, 0.8);
    addFocus(p, 8);
  }, 10);
  return true;
}

function symbioteExplosion(p: Player, d: PData): boolean {
  act(p, 'surge');
  sound(p.dimension, 'spidey.surge', p.location, 1.3, 1);
  setVelocity(p, { x: 0, y: 0.45, z: 0 });
  particle(p.dimension, 'spidey:goo_spiral', p.location);
  safe(() => p.camera.fade({ fadeColor: { red: 0, green: 0, blue: 0 }, fadeTime: { fadeInTime: 0.1, holdTime: 0.1, fadeOutTime: 0.4 } }));
  system.runTimeout(() => {
    if (!valid(p)) return;
    const c = chest(p);
    for (let i = 0; i < 12; i++) {
      const dir = V.norm({ x: Math.cos(i * 0.5236), y: rand(-0.35, 0.6), z: Math.sin(i * 0.5236) });
      const len = rand(5, 8);
      flashLine(p.dimension, 9, LINE_TENDRIL, () => (valid(p) ? { at: chest(p), to: V.add(chest(p), V.mul(dir, len)) } : undefined), 4);
    }
    particle(p.dimension, 'spidey:shockwave_dark', p.location);
    particle(p.dimension, 'spidey:shockwave_dark', c);
    sound(p.dimension, 'spidey.heavy_impact', p.location, 1.5, 0.6);
    cmd(p, 'camerashake add @s 0.5 0.5 positional');
    const bonus = meleeBonus(d, true);
    const reach = 8 + rank(d, 'strength', true) * 0.15;
    for (const e of hostilesNear(p, p.location, reach)) {
      const out = V.norm({ x: e.location.x - p.location.x, y: 0, z: e.location.z - p.location.z });
      hurt(p, e, 12 + bonus * 2, '§5');
      safe(() => e.applyKnockback({ x: out.x * 2.4, z: out.z * 2.4 }, 0.85));
      effect(e, 'weakness', 100, 1, false);
    }
    addXp(p, 4);
  }, 10);
  return true;
}

function venomRage(p: Player, k: Kit): boolean {
  rageUntil.set(p.id, now() + 400);
  effect(p, 'strength', 400, 2, false);
  effect(p, 'speed', 400, 1, false);
  effect(p, 'resistance', 400, 1, false);
  effect(p, 'regeneration', 400, 1, false);
  sound(p.dimension, 'spidey.roar', p.location, 1.4, 0.8);
  safe(() => p.camera.fade({ fadeColor: { red: 0.25, green: 0, blue: 0.05 }, fadeTime: { fadeInTime: 0.1, holdTime: 0.25, fadeOutTime: 0.6 } }));
  cmd(p, 'camerashake add @s 0.4 0.6 positional');
  act(p, 'roar');
  particle(p.dimension, 'spidey:goo_spiral', p.location);
  killRage(k);
  for (let i = 0; i < 4; i++) {
    const e = spawnLine(p.dimension, chest(p), V.add(chest(p), { x: 0, y: 2, z: 0 }), LINE_TENDRIL);
    if (e) k.rageLines.push(e);
  }
  actionbar(p, '§4§lVENOM RAGE §r§7+50% damage for 20 seconds');
  return true;
}

function killRage(k: Kit) {
  for (const e of k.rageLines) killLine(e);
  k.rageLines = [];
}

function tickRage(p: Player, k: Kit) {
  if (!k.rageLines.length) return;
  if (!raging(p)) {
    killRage(k);
    return;
  }
  if (now() % 2) return;
  const c = chest(p);
  const yaw = p.getRotation().y;
  const t = now() * 0.18;
  // every second, each tendril whips out at an enemy close by
  if (now() % 20 === 0) {
    const d = data(p);
    const foes = hostilesNear(p, p.location, 7.5).slice(0, k.rageLines.length);
    foes.forEach((e, i) => {
      const line = k.rageLines[i];
      system.runTimeout(() => {
        if (!valid(p) || !valid(e)) return;
        if (valid(line)) aimLine(line, chest(p), center(e));
        hurt(p, e, 4 + meleeBonus(d, true) * 0.5, '§4');
        particle(p.dimension, 'spidey:hit_spark_dark', center(e));
        sound(p.dimension, 'spidey.tendril', e.location, 0.6, rand(0.8, 1.1));
      }, i * 2);
    });
    if (foes.length) return;
  }
  k.rageLines.forEach((e, i) => {
    const side = V.rotY(yawDir(yaw + 180), (i - 1.5) * 38);
    const tip = V.add(c, {
      x: side.x * (2.0 + Math.sin(t + i) * 0.4),
      y: 0.9 + Math.sin(t * 1.3 + i * 1.7) * 0.7,
      z: side.z * (2.0 + Math.sin(t + i) * 0.4),
    });
    aimLine(e, c, tip);
  });
  if (now() % 10 === 0) particle(p.dimension, 'spidey:goo', V.add(p.location, { x: rand(-0.5, 0.5), y: rand(0.4, 1.8), z: rand(-0.5, 0.5) }));
}

// ------------------------------------------------------------------ suit powers
export const SUIT_POWERS: Record<SuitId, { name: string; cd: number; desc: string }> = {
  homemade: { name: 'Underdog', cd: 1200, desc: 'Heal, fill half your Focus and get a burst of speed and toughness.' },
  classic: { name: 'Web Blast', cd: 1200, desc: 'Webs fly from you in every direction and wrap up every enemy around.' },
  bnd: { name: 'Arachnid Instinct', cd: 1500, desc: '15 seconds where the hormone takes over: you dodge every hit and move faster.' },
  black: { name: 'Dark Surge', cd: 1200, desc: 'Tendrils grab every enemy around you, drag them in and slam them down.' },
  multiverse: { name: 'Echo Strike', cd: 1400, desc: 'Echoes from other universes strike every enemy around you three times.' },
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
          flashLine(p.dimension, 9, LINE_WEB, () => (valid(e) ? { at: c, to: center(e) } : undefined));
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
        flashLine(p.dimension, 10, LINE_TENDRIL, () => (valid(p) && valid(e) ? { at: chest(p), to: center(e) } : undefined));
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
        for (const e of hostilesNear(p, p.location, 6)) {
          hurt(p, e, 10 + bonus, '§5');
          safe(() => e.applyKnockback({ x: 0, z: 0 }, 0.9));
        }
      }, 11);
      break;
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
  const k = kits.get(id);
  if (!k) return;
  clearDrones(k);
  dropShield(k, false);
  killRage(k);
  kits.delete(id);
}

void LINE_DARK;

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
