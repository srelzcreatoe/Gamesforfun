import { Player, system } from '@minecraft/server';
import { PData } from './data';
import { hasMod } from './perks';

/** Timed power-ups shared by the combat and kit modules. */
export const rageUntil = new Map<string, number>();
export const instinctUntil = new Map<string, number>();

export function raging(p: Player): boolean {
  return (rageUntil.get(p.id) ?? 0) > system.currentTick;
}

export function instinct(p: Player): boolean {
  return (instinctUntil.get(p.id) ?? 0) > system.currentTick;
}

/** Damage multiplier from suit mods and Venom Rage. */
export function damageMult(p: Player, d: PData): number {
  let m = 1;
  if (hasMod(d, 'heavy')) m *= 1.2;
  if (hasMod(d, 'air') && !p.isOnGround) m *= 1.3;
  if (raging(p)) m *= 1.5;
  return m;
}

export function dropBuffs(id: string) {
  rageUntil.delete(id);
  instinctUntil.delete(id);
}
