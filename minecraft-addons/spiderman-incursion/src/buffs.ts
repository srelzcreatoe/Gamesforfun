import { Entity, Player, system } from '@minecraft/server';
import { worn } from './suits';
import { PData } from './data';
import { hasMod } from './perks';

/** Timed power-ups shared by the combat and kit modules. */
export const rageUntil = new Map<string, number>();
export const instinctUntil = new Map<string, number>();
/** Black & Gold suit power: harder hits for a few seconds. */
export const overdriveUntil = new Map<string, number>();

export function raging(p: Player): boolean {
  return (rageUntil.get(p.id) ?? 0) > system.currentTick;
}

export function instinct(p: Player): boolean {
  return (instinctUntil.get(p.id) ?? 0) > system.currentTick;
}

/** Damage multiplier from suit mods, Venom Rage, Golden Overdrive and the Anti-Venom suit against symbiotes. */
export function damageMult(p: Player, d: PData, target?: Entity): number {
  let m = 1;
  if (hasMod(d, 'heavy')) m *= 1.2;
  if (hasMod(d, 'air') && !p.isOnGround) m *= 1.3;
  if (raging(p)) m *= 1.5;
  if ((overdriveUntil.get(p.id) ?? 0) > system.currentTick) m *= 1.5;
  if (target && (target.typeId === 'spidey:venom' || target.typeId === 'spidey:symbiote') && antiVenomOn(p)) m *= 2;
  return m;
}

function antiVenomOn(p: Player): boolean {
  return worn(p).full === 'antivenom';
}

export function dropBuffs(id: string) {
  rageUntil.delete(id);
  instinctUntil.delete(id);
  overdriveUntil.delete(id);
}
