// Small helpers shared by the Minecraft-facing systems.
import { system, world, Player, Entity, Dimension, Vector3, MolangVariableMap } from '@minecraft/server';
import { TYPES } from '../core/data';
import type { TypeKey } from '../core/types';

export const NS = 'dbmon';
export const sleep = (ticks: number) => new Promise<void>((res) => system.runTimeout(() => res(), Math.max(0, Math.round(ticks))));
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const v3 = (x: number, y: number, z: number): Vector3 => ({ x, y, z });
export const add = (a: Vector3, b: Vector3): Vector3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a: Vector3, b: Vector3): Vector3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const mul = (a: Vector3, k: number): Vector3 => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const len = (a: Vector3) => Math.hypot(a.x, a.y, a.z);
export const dist = (a: Vector3, b: Vector3) => len(sub(a, b));
export const dist2 = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
export const norm = (a: Vector3): Vector3 => { const l = len(a) || 1; return mul(a, 1 / l); };
export const lerp3 = (a: Vector3, b: Vector3, t: number): Vector3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
export const floor3 = (a: Vector3): Vector3 => ({ x: Math.floor(a.x), y: Math.floor(a.y), z: Math.floor(a.z) });
export const yawVec = (yawDeg: number): Vector3 => { const r = (yawDeg * Math.PI) / 180; return { x: -Math.sin(r), y: 0, z: Math.cos(r) }; };

export function isValid(e: Entity | undefined): e is Entity {
  try { return !!e && e.isValid; } catch { return false; }
}

/** Play one of the NPC gesture animations (talk, wave, bow, think, shrug, victory, surprised, ...). */
export function npcAnim(e: Entity | undefined, name: string) {
  if (!isValid(e)) return;
  try { e.playAnimation(`animation.dbmon.npc.${name}`, { blendOutTime: 0.25 }); } catch { /* */ }
}

export function overworld(): Dimension { return world.getDimension('overworld'); }

/** Minecraft colour code for a type */
const TYPE_CODE: Record<string, string> = {
  beast: '§f', flame: '§6', aqua: '§9', leaf: '§a', volt: '§e', frost: '§b', terra: '§g', gale: '§3',
  brawl: '§c', toxic: '§5', metal: '§7', shade: '§8', lumen: '§e', spirit: '§d', swarm: '§2', wyrm: '§1',
};
export const typeCode = (t: string) => TYPE_CODE[t] ?? '§f';
export const typeName = (t: string) => TYPES[t as TypeKey]?.name ?? t;
export const typeLabel = (t: string) => `${typeCode(t)}${typeName(t)}§r`;

export function hexToRGB(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return { red: ((n >> 16) & 255) / 255, green: ((n >> 8) & 255) / 255, blue: (n & 255) / 255 };
}
export function colorVars(hex: string, size = 1, alpha = 1): MolangVariableMap {
  const m = new MolangVariableMap();
  const c = hexToRGB(hex);
  m.setColorRGBA('variable.color', { ...c, alpha });
  m.setFloat('variable.size', size);
  return m;
}
export function sizeVars(size: number): MolangVariableMap {
  const m = new MolangVariableMap();
  m.setFloat('variable.size', size);
  return m;
}

/** Default variables for DBMon particles spawned without any (their effects read variable.size / variable.color). */
let defaultVars: MolangVariableMap | undefined;
function baseVars(): MolangVariableMap {
  if (!defaultVars) {
    defaultVars = new MolangVariableMap();
    defaultVars.setFloat('variable.size', 1);
    defaultVars.setColorRGBA('variable.color', { red: 1, green: 1, blue: 1, alpha: 1 });
  }
  return defaultVars;
}
export function particle(dim: Dimension, id: string, loc: Vector3, vars?: MolangVariableMap) {
  try { dim.spawnParticle(id, loc, vars ?? (id.startsWith('dbmon:') ? baseVars() : undefined)); } catch { /* chunk unloaded */ }
}
export function sound(dim: Dimension, id: string, loc: Vector3, volume = 1, pitch = 1) {
  try { dim.playSound(id, loc, { volume, pitch }); } catch { /* ignore */ }
}
export function psound(p: Player, id: string, volume = 1, pitch = 1) {
  try { p.playSound(id, { volume, pitch }); } catch { /* ignore */ }
}

export function msg(p: Player, text: string) { try { p.sendMessage(text); } catch { /* left */ } }
export function actionbar(p: Player, text: string) { try { p.onScreenDisplay.setActionBar(text); } catch { /* left */ } }

export function uid(): string { return (Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36)).slice(-12); }

export function hpBarText(hp: number, max: number, cells = 10): string {
  const r = max > 0 ? hp / max : 0;
  const n = Math.round(r * cells);
  const col = r > 0.5 ? '§a' : r > 0.2 ? '§e' : '§c';
  return `${col}${'|'.repeat(n)}§8${'|'.repeat(cells - n)}§r`;
}

export function titleCase(s: string) { return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()); }

export function onlinePlayers(): Player[] { return world.getAllPlayers(); }

export function faceTowards(e: Entity, target: Vector3) {
  try { e.teleport(e.location, { facingLocation: target }); } catch { /* ignore */ }
}

const PASSABLE = new Set(['minecraft:short_grass', 'minecraft:tall_grass', 'minecraft:fern', 'minecraft:large_fern', 'minecraft:snow_layer', 'minecraft:dandelion', 'minecraft:poppy', 'minecraft:deadbush', 'minecraft:seagrass', 'minecraft:vine', 'minecraft:sweet_berry_bush', 'minecraft:red_flower', 'minecraft:yellow_flower', 'minecraft:brown_mushroom', 'minecraft:red_mushroom', 'minecraft:leaf_litter', 'minecraft:short_dry_grass', 'minecraft:tall_dry_grass', 'minecraft:bush', 'minecraft:firefly_bush', 'minecraft:pink_petals', 'minecraft:wildflowers']);
export const isFree = (b: { isAir: boolean; isLiquid: boolean; typeId: string } | undefined) => !!b && (b.isAir || PASSABLE.has(b.typeId));
export const isSolidish = (b: { isAir: boolean; isLiquid: boolean; typeId: string } | undefined) => !!b && !b.isAir && !b.isLiquid && !PASSABLE.has(b.typeId);

/** Find solid ground near a location (top-down scan around y). */
/**
 * The standing spot (feet position) nearest to the given height at x/z: a solid block with two free
 * blocks above it. `y` is a point just above where the ground is expected (feet + 1). The search goes
 * outward from there, trying lower spots first, so it picks the floor you are on instead of a roof,
 * tree top or ledge above it.
 */
export function groundAt(dim: Dimension, x: number, y: number, z: number, range = 6): Vector3 | undefined {
  const bx = Math.floor(x), bz = Math.floor(z), ref = Math.floor(y) - 1;
  const standable = (gy: number) => {
    const b = dim.getBlock({ x: bx, y: gy, z: bz });
    if (!isSolidish(b)) return false;
    return isFree(dim.getBlock({ x: bx, y: gy + 1, z: bz })) && isFree(dim.getBlock({ x: bx, y: gy + 2, z: bz }));
  };
  try {
    for (let k = 0; k <= range; k++) {
      if (standable(ref - k)) return { x: bx + 0.5, y: ref - k + 1, z: bz + 0.5 };
      if (k > 0 && standable(ref + k)) return { x: bx + 0.5, y: ref + k + 1, z: bz + 0.5 };
    }
  } catch { /* unloaded or out of the world */ }
  return undefined;
}

export function errorLog(where: string, e: unknown) {
  console.warn(`[DBMon] ${where}: ${e instanceof Error ? e.message + '\n' + e.stack : String(e)}`);
}
