// Player inventory helpers for DB Mons items (the bag is the real Minecraft inventory).
import { Player, ItemStack, EntityInventoryComponent } from '@minecraft/server';

function container(p: Player) {
  return (p.getComponent('minecraft:inventory') as EntityInventoryComponent | undefined)?.container;
}

export function countItem(p: Player, key: string): number {
  const c = container(p);
  if (!c) return 0;
  const id = key.includes(':') ? key : `dbmon:${key}`;
  let n = 0;
  for (let i = 0; i < c.size; i++) { const it = c.getItem(i); if (it?.typeId === id) n += it.amount; }
  return n;
}

export function consumeItem(p: Player, key: string, amount = 1): boolean {
  const c = container(p);
  if (!c) return false;
  const id = key.includes(':') ? key : `dbmon:${key}`;
  if (countItem(p, id) < amount) return false;
  let left = amount;
  for (let i = 0; i < c.size && left > 0; i++) {
    const it = c.getItem(i);
    if (it?.typeId !== id) continue;
    const take = Math.min(left, it.amount);
    left -= take;
    if (it.amount - take <= 0) c.setItem(i, undefined);
    else { it.amount -= take; c.setItem(i, it); }
  }
  return true;
}

export function giveItem(p: Player, key: string, amount = 1) {
  const c = container(p);
  const id = key.includes(':') ? key : `dbmon:${key}`;
  let left = amount;
  while (left > 0) {
    const n = Math.min(64, left);
    left -= n;
    const st = new ItemStack(id, n);
    const rest = c?.addItem(st);
    if (rest) try { p.dimension.spawnItem(rest, p.location); } catch { /* ignore */ }
  }
}

/** All dbmon items the player carries: key -> count */
export function bag(p: Player): Record<string, number> {
  const c = container(p);
  const out: Record<string, number> = {};
  if (!c) return out;
  for (let i = 0; i < c.size; i++) {
    const it = c.getItem(i);
    if (it && it.typeId.startsWith('dbmon:')) { const k = it.typeId.slice(6); out[k] = (out[k] ?? 0) + it.amount; }
  }
  return out;
}

export function heldItemId(p: Player): string | undefined {
  try { return container(p)?.getItem(p.selectedSlotIndex)?.typeId; } catch { return undefined; }
}
