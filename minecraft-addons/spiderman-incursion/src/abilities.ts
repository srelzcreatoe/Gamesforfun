import { Container, ItemLockMode, ItemStack, Player } from '@minecraft/server';
import { data, PData, save } from './data';
import { symActive } from './suits';
import { psound, safe, tell, title } from './util';

/**
 * The ability hotbar.
 *
 * As soon as you have spider powers, every ability gets its own item in a fixed hotbar slot,
 * locked there (the red marker in the slot corner): it can't be moved, dropped or lost, and it
 * stays with you when you die. The Spider Wheel (your menu) is locked to your inventory (yellow
 * marker) from the moment you join. Missing ability items come back by themselves within two
 * seconds. Ability items are invisible in your hand; Web Shooters show as bands on both wrists.
 *
 *   slot 1  Web Swing      hold use: swing and chain · sneak + use: point launch
 *   slot 2  Web Shot       use: web shot / yank · sneak + use: web strike
 *   slot 3  Spider Strike  attack: Strike hit (double damage) · use: dash · sneak + attack: launcher
 *   slot 4  Web Gadgets    use: fire the selected gadget · sneak + use: next gadget
 *   slot 5  Spider-Sense   use: sense pulse (reveal + slow enemies)
 *   slot 6  Symbiote       use: selected symbiote power · sneak + use: next power   (full Symbiote Suit on)
 *   slot 7  Suit Power     use: the power of the full suit you wear
 *   slot 9  Spider Wheel   use: open the Spider Wheel menu
 */
export interface Ability {
  key: string;
  name: string;
  color: string;
  slot: number;
  lock: ItemLockMode;
  /** item ids that count as this ability (variants), the first one is the default */
  ids: string[];
  /** which variant the player should hold */
  variant: (d: PData) => string;
  owned: (d: PData, p: Player) => boolean;
  /** can be switched off in Spider Wheel > Abilities */
  optional: boolean;
  lore: string[];
  short: string;
}

const organic = (d: PData) => d.hormone >= 2;

export const ABILITIES: Ability[] = [
  {
    key: 'swing', name: 'Web Swing', color: '§b', slot: 0, lock: ItemLockMode.slot, optional: false,
    ids: ['spidey:ab_swing', 'spidey:ab_swing_organic'],
    variant: (d) => (organic(d) ? 'spidey:ab_swing_organic' : 'spidey:ab_swing'),
    owned: (d) => d.powers,
    short: 'Hold: swing · Sneak: launch',
    lore: ['§bAbility · web-swinging', '§7Hold use: swing (keep holding to chain)', '§7Let go: fling with a flip',
      '§7Sneak + use: point launch', '§7Jump in mid-air: web wings'],
  },
  {
    key: 'webs', name: 'Web Shot', color: '§f', slot: 1, lock: ItemLockMode.slot, optional: true,
    ids: ['spidey:ab_webs', 'spidey:ab_webs_organic'],
    variant: (d) => (organic(d) ? 'spidey:ab_webs_organic' : 'spidey:ab_webs'),
    owned: (d) => d.powers,
    short: 'Shoot · Sneak: web strike',
    lore: ['§fAbility · web combat', '§7Use: web shot (3 hits = webbed up)', '§7Use on a webbed enemy: yank',
      '§7Sneak + use: web strike (zip-kick)'],
  },
  {
    key: 'strike', name: 'Spider Strike', color: '§c', slot: 2, lock: ItemLockMode.slot, optional: true,
    ids: ['spidey:ab_strike'],
    variant: () => 'spidey:ab_strike',
    owned: (d) => d.powers,
    short: 'Combo · Sneak: launcher',
    lore: ['§cAbility · combat', '§7Attack a mob: Strike combo, double damage', '§7Use: dash to the nearest enemy',
      '§7Sneak + attack: launcher · in the air: air combo', '§7Full Focus: takedown'],
  },
  {
    key: 'gadgets', name: 'Web Gadgets', color: '§e', slot: 3, lock: ItemLockMode.slot, optional: true,
    ids: ['spidey:ab_gadgets'],
    variant: () => 'spidey:ab_gadgets',
    owned: (d) => d.powers,
    short: 'Fire · Sneak: next gadget',
    lore: ['§eAbility · gadgets', '§7Use: fire the selected gadget', '§7Sneak + use: switch gadget',
      '§7More gadgets unlock as you level up'],
  },
  {
    key: 'sense', name: 'Spider-Sense', color: '§6', slot: 4, lock: ItemLockMode.slot, optional: true,
    ids: ['spidey:ab_sense'],
    variant: () => 'spidey:ab_sense',
    owned: (d) => d.powers,
    short: 'Sense pulse',
    lore: ['§6Ability · spider-sense', '§7Use: sense pulse - reveals and slows', '§7every enemy around you',
      '§7Always on: warns you before hits land'],
  },
  {
    key: 'symbiote', name: 'Symbiote', color: '§7', slot: 5, lock: ItemLockMode.slot, optional: true,
    ids: ['spidey:ab_symbiote'],
    variant: () => 'spidey:ab_symbiote',
    // only while the full Symbiote Suit is on: take it off and the powers go with it
    owned: (d, p) => symActive(p, d),
    short: 'Power · Sneak: next power',
    lore: ['§8Ability · the symbiote', '§7Use: the selected power', '§7Sneak + use: switch power',
      '§7Tendril Lash · Symbiote Yank · Symbiote Explosion · Venom Rage',
      '§8Only while you wear the full Symbiote Suit.'],
  },
  {
    key: 'power', name: 'Suit Power', color: '§6', slot: 6, lock: ItemLockMode.slot, optional: true,
    ids: ['spidey:ab_power'],
    variant: () => 'spidey:ab_power',
    owned: (d) => d.powers,
    short: 'Power of your full suit',
    lore: ['§6Ability · suit power', '§7Use: unleash the power of the', '§7complete suit you are wearing',
      '§7Every suit has its own power'],
  },
  {
    key: 'wheel', name: 'Spider Wheel', color: '§c', slot: 8, lock: ItemLockMode.inventory, optional: false,
    ids: ['spidey:spider_wheel'],
    variant: () => 'spidey:spider_wheel',
    owned: () => true,
    short: 'Menu',
    lore: ['§cSpider Wheel', '§7Stats · Skills · Suits · Sagas', '§7Moves · Settings · Rift travel',
      '§8Sneak + use: list menu'],
  },
];

export const ABILITY_BY_KEY: Record<string, Ability> = Object.fromEntries(ABILITIES.map((a) => [a.key, a]));
const BY_ITEM = new Map<string, Ability>();
for (const a of ABILITIES) for (const id of a.ids) BY_ITEM.set(id, a);

/** The ability an item belongs to, if any. */
export function abilityOf(typeId: string | undefined): Ability | undefined {
  return typeId ? BY_ITEM.get(typeId) : undefined;
}

export const ABILITY_ITEMS = [...BY_ITEM.keys()];

function styled(a: Ability, id: string): ItemStack {
  const it = new ItemStack(id, 1);
  it.lockMode = a.lock;
  it.keepOnDeath = true;
  safe(() => it.setLore(a.lore));
  return it;
}

function active(p: Player, d: PData, a: Ability): boolean {
  return a.owned(d, p) && !(a.optional && d.hiddenAbilities.includes(a.key));
}

function firstEmpty(inv: Container, from: number, to: number): number {
  for (let i = from; i < to; i++) if (!inv.getItem(i)) return i;
  return -1;
}

/** Move whatever unlocked item sits in `slot` out of the way. */
function clearSlot(p: Player, inv: Container, slot: number): boolean {
  const cur = inv.getItem(slot);
  if (!cur) return true;
  if (cur.lockMode !== ItemLockMode.none || abilityOf(cur.typeId)) return false;
  const spare = firstEmpty(inv, 9, inv.size);
  if (spare >= 0) inv.setItem(spare, cur);
  else {
    safe(() => p.dimension.spawnItem(cur, p.location));
    tell(p, `§7Your inventory is full: §f${cur.typeId.replace(/^.*:/, '').replace(/_/g, ' ')}§7 was dropped at your feet ` +
      'to make room for an ability.');
  }
  inv.setItem(slot, undefined);
  return true;
}

function place(p: Player, inv: Container, a: Ability, id: string): boolean {
  if (clearSlot(p, inv, a.slot)) {
    inv.setItem(a.slot, styled(a, id));
    return true;
  }
  // the preferred slot holds another ability: take the nearest free hotbar slot
  for (let i = 0; i < 9; i++) {
    if (!inv.getItem(i)) {
      inv.setItem(i, styled(a, id));
      return true;
    }
  }
  if (a.lock === ItemLockMode.inventory) {
    const spare = firstEmpty(inv, 9, inv.size);
    if (spare >= 0) {
      inv.setItem(spare, styled(a, id));
      return true;
    }
  }
  return false;
}

/**
 * Make the inventory match the abilities the player has: add missing ones, swap variants (e.g.
 * mechanical -> organic webs), lock them, remove extra copies and abilities that were switched off.
 * Cheap: runs every two seconds and right after anything that grants an ability.
 */
export function ensureAbilities(p: Player, announceNew = true) {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  if (!inv) return;
  const d = data(p);
  const fresh: Ability[] = [];
  for (const a of ABILITIES) {
    const slots: number[] = [];
    for (let i = 0; i < inv.size; i++) {
      const t = inv.getItem(i)?.typeId;
      if (t && a.ids.includes(t)) slots.push(i);
    }
    if (!active(p, d, a)) {
      for (const s of slots) inv.setItem(s, undefined);
      continue;
    }
    const want = a.variant(d);
    if (!slots.length) {
      if (!place(p, inv, a, want)) continue;
      if (!d.abilities.includes(a.key)) {
        d.abilities.push(a.key);
        save(p);
        fresh.push(a);
      }
      continue;
    }
    if (!d.abilities.includes(a.key)) {
      d.abilities.push(a.key);
      save(p);
    }
    // keep one copy (in the hotbar if possible), remove the rest
    slots.sort((x, y) => (x < 9 ? 0 : 1) - (y < 9 ? 0 : 1) || Math.abs(x - a.slot) - Math.abs(y - a.slot));
    const [keep, ...extra] = slots;
    for (const s of extra) inv.setItem(s, undefined);
    const it = inv.getItem(keep);
    if (!it) continue;
    if (it.typeId !== want || it.lockMode !== a.lock || !it.keepOnDeath) inv.setItem(keep, styled(a, want));
  }
  if (fresh.length && announceNew) announce(p, fresh);
}

function announce(p: Player, list: Ability[]) {
  const shown = list.filter((a) => a.key !== 'wheel');
  if (!shown.length) return;
  psound(p, 'spidey.levelup', 0.8, 1.2);
  if (shown.length === 1) {
    const a = shown[0];
    title(p, `${a.color}§l${a.name.toUpperCase()}`, '§7New ability · locked in your hotbar', 60);
  } else {
    title(p, '§c§lUNLOCKED!', `§f${shown.length} abilities added to your hotbar`, 70);
  }
  const lines = shown.map((a) => `§8• ${a.color}${a.name}§7: ${a.short}`);
  tell(p, `§6New abilities in your hotbar§7 (locked there, kept when you die):\n${lines.join('\n')}`);
}

/** Show or hide an optional ability item (Spider Wheel > Abilities). */
export function setAbilityShown(p: Player, key: string, shown: boolean) {
  const d = data(p);
  const a = ABILITY_BY_KEY[key];
  if (!a?.optional) return;
  d.hiddenAbilities = d.hiddenAbilities.filter((k) => k !== key);
  if (!shown) d.hiddenAbilities.push(key);
  save(p);
  ensureAbilities(p, false);
}

export function abilityShown(d: PData, key: string): boolean {
  return !d.hiddenAbilities.includes(key);
}
