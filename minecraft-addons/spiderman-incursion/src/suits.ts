import { EquipmentSlot, ItemStack, Player, system } from '@minecraft/server';
import { data, save } from './data';
import { countItem, safe, takeItem, valid } from './util';

export type SuitId = 'homemade' | 'classic' | 'bnd' | 'black' | 'multiverse' | 'amazing' | 'antivenom' | 'integrated'
  | 'doombreaker' | 'cosmic';

export interface SuitDef {
  id: SuitId;
  name: string;
  color: string;
  blurb: string;
  perks: string[];
  speed: number;     // speed effect amplifier (-1 none)
  jump: number;      // jump boost amplifier (-1 none)
  strength: number;  // strength amplifier (-1 none)
  resist: number;    // resistance amplifier (-1 none)
  swing: number;     // swing speed multiplier
  dodge: number;     // spider-sense dodge chance
}

export const SUITS: SuitDef[] = [
  {
    id: 'homemade', name: 'Homemade Suit', color: '§c',
    blurb: 'A red hoodie, swim goggles and a lot of heart. Where every hero starts.',
    perks: ['Speed I'], speed: 0, jump: -1, strength: -1, resist: -1, swing: 1.0, dodge: 0.35,
  },
  {
    id: 'classic', name: 'Classic Suit', color: '§c',
    blurb: 'Deep red, royal blue and raised silver webbing: the timeless look of the original wall-crawler.',
    perks: ['Speed I', 'Jump Boost II', '+10% swing speed'], speed: 0, jump: 1, strength: -1, resist: -1,
    swing: 1.1, dodge: 0.45,
  },
  {
    id: 'bnd', name: 'Brand New Day Suit', color: '§9',
    blurb: 'A hand-made street suit: bold black web lines, a huge chest spider and deeper blues.',
    perks: ['Speed II', 'Jump Boost II', 'Resistance I', '+15% swing speed', 'Better dodge'],
    speed: 1, jump: 1, strength: -1, resist: 0, swing: 1.15, dodge: 0.6,
  },
  {
    id: 'black', name: 'Symbiote Suit', color: '§7',
    blurb: 'A living alien. Far stronger than anything built on Earth: it heals you, hardens on impact and ' +
      'hits like a truck. It also wants to stay, forever.',
    perks: ['Strength IV', 'Resistance III', 'Regeneration', '+4 Strength/Durability/Health ranks', 'Speed II',
      'Jump Boost III', '+40% swing speed', 'Symbiote powers: Lash, Yank, Explosion, Venom Rage',
      'Bonds with you while worn (darkness until fully bonded)'],
    speed: 1, jump: 2, strength: 3, resist: 2, swing: 1.4, dodge: 0.75,
  },
  {
    id: 'multiverse', name: 'Multiverse Suit', color: '§6',
    blurb: 'Forged from incursion shards: the classic red of one universe, the gold trim of another.',
    perks: ['Speed II', 'Strength I', 'Resistance II', 'Jump Boost III', 'Regeneration on kills', '+25% swing speed'],
    speed: 1, jump: 2, strength: 0, resist: 1, swing: 1.25, dodge: 0.65,
  },
  {
    id: 'amazing', name: 'Amazing Suit', color: '§c',
    blurb: 'A sleek suit from another universe: textured red, bright blue and big amber lenses. Built for speed.',
    perks: ['Speed II', 'Jump Boost III', '+20% swing speed', 'Better dodge'],
    speed: 1, jump: 2, strength: -1, resist: -1, swing: 1.2, dodge: 0.6,
  },
  {
    id: 'antivenom', name: 'Anti-Venom Suit', color: '§f',
    blurb: 'A white living suit grown from the Echo Cure. It burns away poison and hurts symbiotes on touch.',
    perks: ['Strength II', 'Resistance II', 'Regeneration', 'Immune to poison and wither',
      'Double damage to Venom and symbiotes'],
    speed: 0, jump: 1, strength: 1, resist: 1, swing: 1.15, dodge: 0.55,
  },
  {
    id: 'integrated', name: 'Black & Gold Suit', color: '§6',
    blurb: 'Black with golden webbing, stitched together with tech from three universes. The best suit made on Earth.',
    perks: ['Speed II', 'Strength II', 'Resistance II', 'Jump Boost III', 'Fire resistance', '+30% swing speed'],
    speed: 1, jump: 2, strength: 1, resist: 1, swing: 1.3, dodge: 0.7,
  },
  {
    id: 'doombreaker', name: 'Doombreaker Suit', color: '§2',
    blurb: 'A spider wearing the tyrant\'s own armour: Latverian steel over green weave, bolted together out of ' +
      'broken Doombots. Blasts wash over it.',
    perks: ['Strength II', 'Resistance II', 'Speed II', 'Jump Boost II', 'Fire resistance', 'Half damage from explosions',
      '+20% swing speed'],
    speed: 1, jump: 1, strength: 1, resist: 1, swing: 1.2, dodge: 0.6,
  },
  {
    id: 'cosmic', name: 'Cosmic Suit', color: '§b',
    blurb: 'Woven by the Loom out of the light between universes. It remembers every world that was saved.',
    perks: ['Strength III', 'Resistance II', 'Speed II', 'Jump Boost III', 'Regeneration', 'Night vision', '+35% swing speed',
      'Best dodge'],
    speed: 1, jump: 2, strength: 2, resist: 1, swing: 1.35, dodge: 0.8,
  },
];

export const SUIT_BY_ID: Record<string, SuitDef> = Object.fromEntries(SUITS.map((s) => [s.id, s]));

export const PIECES = ['mask', 'chest', 'legs', 'boots'] as const;
export const SLOTS: EquipmentSlot[] = [EquipmentSlot.Head, EquipmentSlot.Chest, EquipmentSlot.Legs, EquipmentSlot.Feet];

export function suitPieceId(suit: SuitId, k: number): string {
  return `spidey:${suit}_${PIECES[k]}`;
}

/** Suit of a worn item, e.g. "spidey:bnd_chest" -> "bnd". */
export function suitOfItem(typeId: string | undefined): SuitId | undefined {
  if (!typeId?.startsWith('spidey:')) return undefined;
  const m = /^spidey:(homemade|classic|bnd|black|multiverse|amazing|antivenom|integrated|doombreaker|cosmic)_(mask|chest|legs|boots)$/.exec(typeId);
  return m ? (m[1] as SuitId) : undefined;
}

export interface Worn {
  full?: SuitId;      // a complete matching set
  pieces: number;     // number of suit pieces worn (any suit)
  mask?: SuitId;
  counts: Record<string, number>;
}

/**
 * The symbiote works only while you wear all four pieces of its suit (and have spider powers).
 * Take any piece off and its powers, boosts and dark webs are gone until you put it back on.
 */
export function symActive(p: Player, d: { powers: boolean }): boolean {
  return d.powers && worn(p).full === 'black';
}

export function worn(p: Player): Worn {
  const eq = safe(() => p.getComponent('minecraft:equippable'));
  const counts: Record<string, number> = {};
  let pieces = 0;
  let mask: SuitId | undefined;
  if (eq) {
    SLOTS.forEach((slot, k) => {
      const s = suitOfItem(safe(() => eq.getEquipment(slot))?.typeId);
      if (s) {
        counts[s] = (counts[s] ?? 0) + 1;
        pieces++;
        if (k === 0) mask = s;
      }
    });
  }
  const full = (Object.keys(counts) as SuitId[]).find((k) => counts[k] === 4);
  return { full, pieces, mask, counts };
}

// ------------------------------------------------------------------ the reward locker
// Rewards never land on the floor, where they could despawn or stay behind in another dimension:
// what doesn't fit in the inventory waits in the locker (Spider Wheel > Suits > Locker).
const lockerNote = new Set<string>();
let straightToLocker = false;

/** Runs `fn` with every suit it hands out going into the locker (Complete all: ten suits would fill the inventory). */
export function intoLocker(fn: () => void) {
  straightToLocker = true;
  try {
    fn();
  } finally {
    straightToLocker = false;
  }
}

export function lockerCount(p: Player): number {
  return Object.values(data(p).locker).reduce((a, b) => a + b, 0);
}

function store(p: Player, id: string, n: number) {
  const d = data(p);
  d.locker[id] = (d.locker[id] ?? 0) + n;
  save(p);
  if (straightToLocker || lockerNote.has(p.id)) return;
  lockerNote.add(p.id);
  system.runTimeout(() => {
    lockerNote.delete(p.id);
    if (valid(p)) safe(() => p.sendMessage('§6§lLOCKER§r §fYour inventory is full, so your reward is safe in §eSpider Wheel > Suits > Locker§f.'));
  }, 30);
}

/** Gives `n` of an item; whatever doesn't fit goes to the locker. */
export function giveReward(p: Player, id: string, n = 1) {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  const left = inv ? inv.addItem(new ItemStack(id, n)) : undefined;
  if (!inv) store(p, id, n);
  else if (left) store(p, id, left.amount);
}

/** How many of an item the player has, carried or in the locker. */
export function haveItem(p: Player, id: string): number {
  return countItem(p, id) + (data(p).locker[id] ?? 0);
}

/** Uses up `n` of an item, from the inventory first and then from the locker. */
export function spendItem(p: Player, id: string, n: number): number {
  const got = takeItem(p, id, n);
  const d = data(p);
  const more = Math.min(n - got, d.locker[id] ?? 0);
  if (more > 0) {
    d.locker[id] -= more;
    if (d.locker[id] <= 0) delete d.locker[id];
    save(p);
  }
  return got + more;
}

/** Puts something the player was wearing away. Suits go to the locker when there's no room; other armour
 *  can have enchantments the locker can't keep, so it lands at the player's feet as usual. */
function putAway(p: Player, it: ItemStack) {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  const left = inv ? inv.addItem(it) : it;
  if (!left) return;
  if (suitOfItem(left.typeId)) store(p, left.typeId, left.amount);
  else safe(() => p.dimension.spawnItem(left, p.location));
}

/** Takes everything that fits out of the locker; returns how many items came out. */
export function emptyLocker(p: Player): number {
  const d = data(p);
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  if (!inv) return 0;
  let out = 0;
  for (const [id, n] of Object.entries(d.locker)) {
    let left = n;
    while (left > 0) {
      const one = safe(() => new ItemStack(id, 1));
      if (!one) {
        left = 0; // an item that no longer exists
        break;
      }
      const k = Math.min(left, one.maxAmount);
      one.amount = k;
      const rest = inv.addItem(one)?.amount ?? 0;
      left -= k - rest;
      out += k - rest;
      if (rest) break;
    }
    if (left > 0) d.locker[id] = left;
    else delete d.locker[id];
  }
  save(p);
  return out;
}

/** Equip a whole suit from the player's inventory or locker, swapping out what they wear. */
export function equipFromInventory(p: Player, suit: SuitId): number {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  const eq = safe(() => p.getComponent('minecraft:equippable'));
  if (!inv || !eq) return 0;
  const d = data(p);
  let moved = 0;
  SLOTS.forEach((slot, k) => {
    const want = suitPieceId(suit, k);
    if (eq.getEquipment(slot)?.typeId === want) {
      moved++;
      return;
    }
    for (let i = 0; i < inv.size; i++) {
      const it = inv.getItem(i);
      if (it?.typeId !== want) continue;
      const old = eq.getEquipment(slot);
      eq.setEquipment(slot, it);
      inv.setItem(i, old);
      moved++;
      return;
    }
    if (!d.locker[want]) return;
    const old = eq.getEquipment(slot);
    if (old && inv.emptySlotsCount < 1) return; // no room for what you're wearing: it's never dropped
    eq.setEquipment(slot, new ItemStack(want, 1));
    if (old) inv.addItem(old);
    if (--d.locker[want] <= 0) delete d.locker[want];
    moved++;
  });
  save(p);
  return moved;
}

export function giveSuit(p: Player, suit: SuitId) {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  // a suit stays together: all four pieces in the inventory, or all four in the locker
  const room = !straightToLocker && inv && inv.emptySlotsCount >= 4;
  for (let k = 0; k < 4; k++) {
    if (room) giveReward(p, suitPieceId(suit, k));
    else store(p, suitPieceId(suit, k), 1);
  }
}

/** Put a suit on directly (used by the symbiote bond); returns replaced armour to the inventory. */
export function forceWear(p: Player, suit: SuitId) {
  const eq = safe(() => p.getComponent('minecraft:equippable'));
  if (!eq) return;
  SLOTS.forEach((slot, k) => {
    const old = eq.getEquipment(slot);
    if (old && suitOfItem(old.typeId) === suit) return;
    eq.setEquipment(slot, new ItemStack(suitPieceId(suit, k), 1));
    if (old) putAway(p, old);
  });
}

/** Strip every worn piece of `suit`; returns how many were removed. */
export function stripSuit(p: Player, suit: SuitId, keep: boolean): number {
  const eq = safe(() => p.getComponent('minecraft:equippable'));
  if (!eq) return 0;
  let n = 0;
  for (const slot of SLOTS) {
    const it = eq.getEquipment(slot);
    if (!it || suitOfItem(it.typeId) !== suit) continue;
    eq.setEquipment(slot, undefined);
    n++;
    if (keep) putAway(p, it);
  }
  return n;
}

/** Different pieces of each suit the player has, worn, carried or in the locker (0-4 each). */
export function suitPieces(p: Player): Record<string, number> {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  const eq = safe(() => p.getComponent('minecraft:equippable'));
  const ids = new Set<string>();
  if (eq) for (const slot of SLOTS) ids.add(safe(() => eq.getEquipment(slot))?.typeId ?? '');
  if (inv) for (let i = 0; i < inv.size; i++) ids.add(inv.getItem(i)?.typeId ?? '');
  for (const id of Object.keys(data(p).locker)) ids.add(id);
  const have: Record<string, number> = {};
  for (const id of ids) {
    const s = suitOfItem(id);
    if (s) have[s] = (have[s] ?? 0) + 1;
  }
  return have;
}

/** Suits the player has all four pieces of. */
export function ownedSuits(p: Player): SuitId[] {
  const have = suitPieces(p);
  return SUITS.map((s) => s.id).filter((id) => (have[id] ?? 0) === 4);
}
