import { Dimension, Entity, ItemStack, MolangVariableMap, Player, system, Vector3, world } from '@minecraft/server';
import { GROUND_LAYERS, LAYERS } from './fx';

export const V = {
  add: (a: Vector3, b: Vector3): Vector3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
  sub: (a: Vector3, b: Vector3): Vector3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
  mul: (a: Vector3, s: number): Vector3 => ({ x: a.x * s, y: a.y * s, z: a.z * s }),
  dot: (a: Vector3, b: Vector3): number => a.x * b.x + a.y * b.y + a.z * b.z,
  len: (a: Vector3): number => Math.hypot(a.x, a.y, a.z),
  dist: (a: Vector3, b: Vector3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
  norm: (a: Vector3): Vector3 => {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return { x: a.x / l, y: a.y / l, z: a.z / l };
  },
  lerp: (a: Vector3, b: Vector3, t: number): Vector3 => ({
    x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
  }),
  cross: (a: Vector3, b: Vector3): Vector3 => ({
    x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x,
  }),
  clampLen: (a: Vector3, max: number): Vector3 => {
    const l = Math.hypot(a.x, a.y, a.z);
    return l > max ? { x: a.x / l * max, y: a.y / l * max, z: a.z / l * max } : a;
  },
  floor: (a: Vector3): Vector3 => ({ x: Math.floor(a.x), y: Math.floor(a.y), z: Math.floor(a.z) }),
  zero: (): Vector3 => ({ x: 0, y: 0, z: 0 }),
  rotY: (a: Vector3, deg: number): Vector3 => {
    const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    return { x: a.x * c - a.z * s, y: a.y, z: a.x * s + a.z * c };
  },
};

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
export const randInt = (lo: number, hi: number) => Math.floor(rand(lo, hi + 1));
export const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

/** Horizontal forward vector from a yaw angle in degrees (Minecraft yaw: 0 = +Z). */
export function yawDir(yaw: number): Vector3 {
  const r = yaw * Math.PI / 180;
  return { x: -Math.sin(r), y: 0, z: Math.cos(r) };
}

export function yawTo(from: Vector3, to: Vector3): number {
  return Math.atan2(-(to.x - from.x), to.z - from.z) * 180 / Math.PI;
}

export function safe<T>(fn: () => T, fallback?: T): T | undefined {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function valid(e: Entity | undefined): e is Entity {
  return !!e && safe(() => e.isValid, false) === true;
}

export function particle(dim: Dimension, id: string, loc: Vector3) {
  try {
    dim.spawnParticle(id, loc);
    const more = LAYERS[id];
    if (!more) return;
    // cracks, dust and chips need ground under the hit
    const ground = more.some((m) => GROUND_LAYERS.has(m)) && !!dim.getBlock({ x: loc.x, y: loc.y - 0.7, z: loc.z })?.isValid &&
      !dim.getBlock({ x: loc.x, y: loc.y - 0.7, z: loc.z })?.isAir;
    for (const extra of more) if (ground || !GROUND_LAYERS.has(extra)) dim.spawnParticle(extra, loc);
  } catch {
    /* chunk not loaded */
  }
}

/** A particle with numbers or directions handed to it (v.name in the effect). */
export function particleVars(dim: Dimension, id: string, loc: Vector3, vars: Record<string, number | Vector3>) {
  try {
    const m = new MolangVariableMap();
    for (const [k, v] of Object.entries(vars)) {
      if (typeof v === 'number') m.setFloat('variable.' + k, v);
      else m.setVector3('variable.' + k, v);
    }
    dim.spawnParticle(id, loc, m);
  } catch {
    /* chunk not loaded */
  }
}

export function sound(dim: Dimension, id: string, loc: Vector3, volume = 1, pitch = 1) {
  try {
    dim.playSound(id, loc, { volume, pitch });
  } catch {
    /* ignore */
  }
}

export function psound(p: Player, id: string, volume = 1, pitch = 1) {
  try {
    p.playSound(id, { volume, pitch });
  } catch {
    /* ignore */
  }
}

export function line(dim: Dimension, id: string, a: Vector3, b: Vector3, spacing = 0.45, max = 90) {
  const d = V.sub(b, a);
  const n = Math.min(max, Math.max(1, Math.floor(V.len(d) / spacing)));
  for (let i = 0; i <= n; i++) particle(dim, id, V.add(a, V.mul(d, i / n)));
}

export const PREFIX = '§c[§fSpider-OS§c]§r ';

export function tell(p: Player, msg: string) {
  safe(() => p.sendMessage(PREFIX + msg));
}

/** Invisible marker: while a title carries it, the resource pack draws cinematic letterbox bars. */
export const LETTERBOX = '\u00a70\u00a71\u00a72\u00a7r';
/** Players in a cutscene: every title they get carries the letterbox marker. */
export const boxed = new Set<string>();

export function title(p: Player, t: string, sub = '', stay = 60) {
  const text = boxed.has(p.id) ? LETTERBOX + (t || ' ') : t;
  safe(() => p.onScreenDisplay.setTitle(text, { subtitle: sub, fadeInDuration: 8, stayDuration: stay, fadeOutDuration: 16 }));
}

const notes = new Map<string, number>();

/** A message in the action bar. The HUD panel stays out of the way for two seconds after it. */
export function actionbar(p: Player, t: string) {
  notes.set(p.id, system.currentTick);
  safe(() => p.onScreenDisplay.setActionBar(t));
}

/** Ticks since the last action bar message (the HUD waits for messages to be read). */
export function noteAge(p: Player): number {
  return system.currentTick - (notes.get(p.id) ?? -9999);
}

/** The HUD panel itself (does not count as a message). */
export function hudBar(p: Player, t: string) {
  safe(() => p.onScreenDisplay.setActionBar(t));
}

export function cmd(target: Dimension | Entity, c: string): boolean {
  try {
    target.runCommand(c);
    return true;
  } catch {
    return false;
  }
}

/**
 * Give an effect. Without particles, anything a second or longer goes through /effect ... true
 * (hideParticles), which reliably hides the swirls; shorter bursts use the script API.
 */
export function effect(e: Entity, id: string, ticks: number, amp = 0, particles = false) {
  if (!particles && ticks >= 20) {
    if (cmd(e, `effect @s ${id} ${Math.ceil(ticks / 20)} ${Math.max(0, Math.floor(amp))} true`)) return;
  }
  safe(() => e.addEffect(id, ticks, { amplifier: amp, showParticles: particles }));
}

/** Run something a number of times every `interval` ticks. */
export function repeat(times: number, interval: number, fn: (i: number) => void) {
  let i = 0;
  const id = system.runInterval(() => {
    if (i >= times) {
      system.clearRun(id);
      return;
    }
    safe(() => fn(i));
    i++;
  }, interval);
}

export function later(ticks: number, fn: () => void) {
  system.runTimeout(() => safe(fn), ticks);
}

export function players(): Player[] {
  return world.getAllPlayers();
}

const PASSABLE = /grass|flower|torch|sapling|vine|carpet|button|rail|sign|banner|fern|bush|web|snow_layer|pressure_plate|lever|redstone_wire|tripwire|light_block|kelp|coral_fan|dandelion|poppy|tulip|orchid|allium|bluet|daisy|lily|rose|cornflower|mushroom|wheat|carrots|potatoes|beetroot|sugar_cane|fire|portal|structure_void|barrier|scaffolding|ladder|candle|leaves_litter|pink_petals|wildflowers|firefly_bush|chain/;

export function isSolid(dim: Dimension, loc: Vector3): boolean {
  const b = safe(() => dim.getBlock(loc));
  if (!b) return false;
  return safe(() => !b.isAir && !b.isLiquid && !PASSABLE.test(b.typeId), false) === true;
}

export function bar(frac: number, len = 10, on = '§a', off = '§8'): string {
  const n = Math.round(clamp(frac, 0, 1) * len);
  return on + '|'.repeat(n) + off + '|'.repeat(len - n) + '§r';
}

export function healthOf(e: Entity) {
  return safe(() => e.getComponent('minecraft:health'));
}

/** How many of an item the player carries. */
export function countItem(p: Player, id: string): number {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  if (!inv) return 0;
  let n = 0;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it?.typeId === id) n += it.amount;
  }
  return n;
}

/** Removes up to n of an item; returns how many were taken. */
export function takeItem(p: Player, id: string, n: number): number {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  if (!inv) return 0;
  let left = n;
  for (let i = 0; i < inv.size && left > 0; i++) {
    const it = inv.getItem(i);
    if (it?.typeId !== id) continue;
    const take = Math.min(left, it.amount);
    left -= take;
    if (take >= it.amount) inv.setItem(i, undefined);
    else {
      it.amount -= take;
      inv.setItem(i, it);
    }
  }
  return n - left;
}

/** Gives items, dropping what does not fit at the player's feet. */
export function giveItems(p: Player, id: string, n: number) {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  let left = n;
  while (left > 0) {
    const stack = new ItemStack(id, Math.min(left, 64));
    left -= stack.amount;
    const rest = inv ? safe(() => inv.addItem(stack)) : stack;
    if (rest) safe(() => p.dimension.spawnItem(rest, p.location));
  }
}
