import { Container, ItemLockMode, ItemStack, Player } from '@minecraft/server';
import { data, PData, save } from './data';
import { psound, safe, tell, title } from './util';

/**
 * Ability items. When you earn an ability its item appears in your hotbar by itself, locked in its
 * slot (the red marker in the slot corner): it can't be moved, dropped or lost, and it stays with
 * you when you die. The Spider-Phone is locked to your inventory (yellow marker): you can still move
 * it around, but never lose it. Missing ability items come back automatically (e.g. after /clear).
 */
interface Ability {
  id: string;
  name: string;
  color: string;
  lock: ItemLockMode;
  lore: string[];
  owned: (d: PData) => boolean;
  /** take the item away again when the ability is lost (e.g. mutation reversed) */
  revocable?: boolean;
}

export const ABILITIES: Ability[] = [
  {
    id: 'spidey:spider_phone', name: 'Spider-Phone', color: '§c', lock: ItemLockMode.inventory,
    lore: ['§cSpider-OS', '§7Sagas · Upgrades · Moves · Wardrobe', '§7Rift travel · Settings'],
    owned: () => true,
  },
  {
    id: 'spidey:organic_webs', name: 'Organic Webs', color: '§d', lock: ItemLockMode.slot, revocable: true,
    lore: ['§dAbility · organic webbing', '§7Hold use: swing · let go: fling', '§7Sneak + use: web-zip / web strike',
      '§7Use on an enemy: web them up', '§8No fluid needed. Raises DNA instability.'],
    owned: (d) => d.powers && d.hormone >= 2,
  },
  {
    id: 'spidey:web_gadgets', name: 'Web Gadgets', color: '§f', lock: ItemLockMode.slot,
    lore: ['§fAbility · web gadgets', '§7Use: Web Bomb', '§7Sneak + use: Web Blossom', '§8Web Mastery shortens cooldowns.'],
    owned: (d) => d.powers && (d.abilities.includes('spidey:web_gadgets') || d.done.includes(1)),
  },
  {
    id: 'spidey:symbiote_powers', name: 'Symbiote Powers', color: '§8', lock: ItemLockMode.slot,
    lore: ['§8Ability · symbiote', '§7Use: Tendril Lash', '§7Sneak + use: Symbiote Surge', '§8Needs the symbiote bonded or the full suit.'],
    owned: (d) => d.powers && (d.abilities.includes('spidey:symbiote_powers') || d.done.includes(2) || d.bonded),
  },
];

const HOTBAR_ORDER = [8, 7, 6, 5, 4, 3, 2, 1, 0];

function styled(a: Ability): ItemStack {
  const it = new ItemStack(a.id, 1);
  it.lockMode = a.lock;
  it.keepOnDeath = true;
  safe(() => it.setLore(a.lore));
  return it;
}

function isLocked(it: ItemStack | undefined) {
  return !!it && it.lockMode !== ItemLockMode.none;
}

function firstEmpty(inv: Container, from: number, to: number): number {
  for (let i = from; i < to; i++) if (!inv.getItem(i)) return i;
  return -1;
}

/** Put an ability item into the hotbar (from the right), making room if needed. Returns false if no room. */
function place(p: Player, inv: Container, a: Ability): boolean {
  for (const i of HOTBAR_ORDER) {
    if (!inv.getItem(i)) {
      inv.setItem(i, styled(a));
      return true;
    }
  }
  const spare = firstEmpty(inv, 9, inv.size);
  if (a.lock === ItemLockMode.inventory && spare >= 0) {
    inv.setItem(spare, styled(a));
    return true;
  }
  // hotbar full: move an unlocked hotbar item into the backpack (or drop it at your feet)
  for (const i of HOTBAR_ORDER) {
    const cur = inv.getItem(i);
    if (isLocked(cur)) continue;
    if (spare >= 0) inv.setItem(spare, cur);
    else if (cur) safe(() => p.dimension.spawnItem(cur, p.location));
    inv.setItem(i, styled(a));
    return true;
  }
  return false;
}

/** Make the inventory match the abilities the player has. Cheap; runs every 2 seconds. */
export function ensureAbilities(p: Player) {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  if (!inv) return;
  const d = data(p);
  for (const a of ABILITIES) {
    const slots: number[] = [];
    for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === a.id) slots.push(i);
    if (!a.owned(d)) {
      if (a.revocable) for (const s of slots) inv.setItem(s, undefined);
      continue;
    }
    if (!slots.length) {
      if (!place(p, inv, a)) continue;
      if (!d.abilities.includes(a.id)) {
        d.abilities.push(a.id);
        save(p);
        if (a.id !== 'spidey:spider_phone') announce(p, a);
      }
      continue;
    }
    if (!d.abilities.includes(a.id)) {
      d.abilities.push(a.id);
      save(p);
    }
    // keep one (a hotbar one if possible), lock it, remove extra copies
    slots.sort((x, y) => (x < 9 ? 0 : 1) - (y < 9 ? 0 : 1) || y - x);
    const [keep, ...extra] = slots;
    for (const s of extra) inv.setItem(s, undefined);
    const it = inv.getItem(keep);
    if (it && (it.lockMode !== a.lock || !it.keepOnDeath)) inv.setItem(keep, styled(a));
  }
}

function announce(p: Player, a: Ability) {
  psound(p, 'spidey.levelup', 0.8, 1.2);
  title(p, `${a.color}§l${a.name.toUpperCase()}`, '§7New ability · added to your hotbar', 60);
  tell(p, `§6New ability: ${a.color}${a.name}§f. It's locked in your hotbar and stays with you, even when you die. ` +
    `§7${a.lore.slice(1).join(' · ')}`);
}

/** Grant an ability by item id: its item appears in the hotbar right away. */
export function grantAbility(p: Player, id: string) {
  const d = data(p);
  const a = ABILITIES.find((x) => x.id === id);
  if (!a) return;
  if (!d.abilities.includes(id)) {
    const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
    let has = false;
    for (let i = 0; inv && i < inv.size; i++) if (inv.getItem(i)?.typeId === id) has = true;
    if (inv && !has && a.owned({ ...d, abilities: [...d.abilities, id] }) && place(p, inv, a)) {
      d.abilities.push(id);
      save(p);
      if (id !== 'spidey:spider_phone') announce(p, a);
      return;
    }
    d.abilities.push(id);
    save(p);
  }
  ensureAbilities(p);
}
