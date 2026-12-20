import { Container, ItemLockMode, ItemStack, Player } from '@minecraft/server';
import { data, PData, save } from './data';
import { symActive } from './suits';
import { psound, safe, tell, title } from './util';

/**
 * The ability hotbar.
 *
 * As soon as you have spider powers, every ability gets its own item in the hotbar, packed together
 * from slot 1 with no gaps, and locked there (the red marker in the slot corner): it can't be moved,
 * dropped or lost, and it stays with you when you die. Slot 9 holds the ability toggle, locked the same
 * way: tap the X to put the abilities away (your own items come back to the hotbar), tap it again to
 * bring them back. Sneak + tap opens the Spider Wheel either way. Missing ability items come back by
 * themselves within two seconds. Ability items are invisible in your hand.
 *
 *   Web Swing      hold use: swing and chain · sneak + use: point launch
 *   Web Shot       use: web shot / yank · sneak + use: web strike
 *   Spider Strike  attack: Strike hit (double damage) · use: dash · sneak + attack: launcher
 *   Web Gadgets    use: fire the selected gadget · sneak + use: next gadget
 *   Spider-Sense   use: sense pulse (reveal + slow enemies)
 *   Symbiote       use: selected symbiote power · sneak + use: next power   (full Symbiote Suit on)
 *   Suit Power     use: the power of the full suit you wear
 *   Spider Wheel   use: open the Spider Wheel menu
 *   slot 9         the toggle (X: put away · spider: bring back)
 *
 * Before you have powers there is no toggle: the Spider Wheel sits alone in slot 9.
 */
export interface Ability {
  key: string;
  name: string;
  color: string;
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
    key: 'swing', name: 'Web Swing', color: '§b', lock: ItemLockMode.slot, optional: false,
    ids: ['spidey:ab_swing', 'spidey:ab_swing_organic'],
    variant: (d) => (organic(d) ? 'spidey:ab_swing_organic' : 'spidey:ab_swing'),
    owned: (d) => d.powers,
    short: 'Hold: swing · Sneak: launch',
    lore: ['§bAbility · web-swinging', '§7Hold use: swing (keep holding to chain)', '§7Let go: fling with a flip',
      '§7Sneak + use: point launch', '§7Jump in mid-air: web wings'],
  },
  {
    key: 'webs', name: 'Web Shot', color: '§f', lock: ItemLockMode.slot, optional: true,
    ids: ['spidey:ab_webs', 'spidey:ab_webs_organic'],
    variant: (d) => (organic(d) ? 'spidey:ab_webs_organic' : 'spidey:ab_webs'),
    owned: (d) => d.powers,
    short: 'Shoot · Sneak: web strike',
    lore: ['§fAbility · web combat', '§7Use: web shot (3 hits = webbed up)', '§7Use on a webbed enemy: yank',
      '§7Sneak + use: web strike (zip-kick)'],
  },
  {
    key: 'strike', name: 'Spider Strike', color: '§c', lock: ItemLockMode.slot, optional: true,
    ids: ['spidey:ab_strike'],
    variant: () => 'spidey:ab_strike',
    owned: (d) => d.powers,
    short: 'Combo · Sneak: launcher',
    lore: ['§cAbility · combat', '§7Attack a mob: Strike combo, double damage', '§7Use: dash to the nearest enemy',
      '§7Sneak + attack: launcher · in the air: air combo', '§7Full Focus: takedown'],
  },
  {
    key: 'gadgets', name: 'Web Gadgets', color: '§e', lock: ItemLockMode.slot, optional: true,
    ids: ['spidey:ab_gadgets'],
    variant: () => 'spidey:ab_gadgets',
    owned: (d) => d.powers,
    short: 'Fire · Sneak: next gadget',
    lore: ['§eAbility · gadgets', '§7Use: fire the selected gadget', '§7Sneak + use: switch gadget',
      '§7More gadgets unlock as you level up'],
  },
  {
    key: 'sense', name: 'Spider-Sense', color: '§6', lock: ItemLockMode.slot, optional: true,
    ids: ['spidey:ab_sense'],
    variant: () => 'spidey:ab_sense',
    owned: (d) => d.powers,
    short: 'Sense pulse',
    lore: ['§6Ability · spider-sense', '§7Use: sense pulse - reveals and slows', '§7every enemy around you',
      '§7Always on: warns you before hits land'],
  },
  {
    key: 'symbiote', name: 'Symbiote', color: '§7', lock: ItemLockMode.slot, optional: true,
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
    key: 'power', name: 'Suit Power', color: '§6', lock: ItemLockMode.slot, optional: true,
    ids: ['spidey:ab_power'],
    variant: () => 'spidey:ab_power',
    owned: (d) => d.powers,
    short: 'Power of your full suit',
    lore: ['§6Ability · suit power', '§7Use: unleash the power of the', '§7complete suit you are wearing',
      '§7Every suit has its own power'],
  },
  {
    key: 'wheel', name: 'Spider Wheel', color: '§c', lock: ItemLockMode.slot, optional: false,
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

// ------------------------------------------------------------------ the toggle
export const TOGGLE_SLOT = 8;
export const TOGGLE_HIDE = 'spidey:abilities_hide';
export const TOGGLE_SHOW = 'spidey:abilities_show';
export const TOGGLES = [TOGGLE_HIDE, TOGGLE_SHOW];

function toggleItem(open: boolean): ItemStack {
  const it = new ItemStack(open ? TOGGLE_HIDE : TOGGLE_SHOW, 1);
  it.lockMode = ItemLockMode.slot;
  it.keepOnDeath = true;
  safe(() => it.setLore(open
    ? ['§cPut your abilities away', '§7Tap: your own items come back', '§7to the hotbar', '§8Sneak + tap: Spider Wheel']
    : ['§eBring your abilities back', '§7Tap: abilities return to the hotbar,', '§7your items go to your inventory',
      '§8Sneak + tap: Spider Wheel']));
  return it;
}

function isOurs(typeId: string): boolean {
  return !!abilityOf(typeId) || TOGGLES.includes(typeId);
}

/** The abilities in hotbar order, packed together from slot 1 (at most 8, slot 9 is the toggle). */
export function layout(p: Player, d: PData): Ability[] {
  if (!d.powers) return [];
  return ABILITIES.filter((a) => active(p, d, a)).slice(0, TOGGLE_SLOT);
}

/** The hotbar slot (0-8) an ability sits in right now, if it is out. */
export function slotOf(p: Player, d: PData, key: string): number | undefined {
  if (!d.powers) return key === 'wheel' ? TOGGLE_SLOT : undefined;
  if (!d.abilitiesOpen) return undefined;
  const i = layout(p, d).findIndex((a) => a.key === key);
  return i >= 0 ? i : undefined;
}

/**
 * Empty a hotbar slot for an ability: an item of ours is simply removed (it is re-created where it
 * belongs); a player's item moves into a free slot of the main inventory and is remembered, so it can
 * go back when the abilities are put away. Nothing is ever dropped: with no free slot, it stays put.
 */
function makeRoom(d: PData, inv: Container, slot: number): boolean {
  const cur = inv.getItem(slot);
  if (!cur) return true;
  if (isOurs(cur.typeId)) {
    inv.setItem(slot, undefined);
    return true;
  }
  // another add-on's item locked to this slot stays where it is
  if (cur.lockMode === ItemLockMode.slot) return false;
  const spare = firstEmpty(inv, 9, inv.size);
  if (spare < 0) return false;
  inv.setItem(spare, cur);
  inv.setItem(slot, undefined);
  d.stash = d.stash.filter((s) => s.to !== spare && s.from !== slot);
  d.stash.push({ from: slot, to: spare, id: cur.typeId });
  return true;
}

/** Put the items the abilities pushed out back into the hotbar slots they came from. */
function restoreStash(d: PData, inv: Container) {
  for (const s of d.stash) {
    if (s.from >= TOGGLE_SLOT || inv.getItem(s.from)) continue;
    const it = inv.getItem(s.to);
    if (!it || it.typeId !== s.id) continue;
    inv.setItem(s.from, it);
    inv.setItem(s.to, undefined);
  }
  d.stash = [];
}

/** Free main-inventory slots needed to bring the abilities out, and free slots available. */
function roomCheck(p: Player, d: PData, inv: Container): { need: number; free: number } {
  const want = layout(p, d);
  let need = 0;
  for (let i = 0; i < want.length; i++) {
    const it = inv.getItem(i);
    if (it && !isOurs(it.typeId)) need++;
  }
  let free = 0;
  for (let i = 9; i < inv.size; i++) if (!inv.getItem(i)) free++;
  return { need, free };
}

/**
 * The toggle: put the abilities away (your own items return to the hotbar) or bring them back (your
 * items move to the inventory). Returns false if there was no room to bring them back.
 */
export function setAbilitiesOpen(p: Player, open: boolean): boolean {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  const d = data(p);
  if (!inv || !d.powers) return false;
  if (open) {
    const r = roomCheck(p, d, inv);
    if (r.need > r.free) {
      title(p, '§c§lINVENTORY FULL', `§7Free §f${r.need - r.free}§7 more slot${r.need - r.free > 1 ? 's' : ''} to bring your abilities back`, 50);
      psound(p, 'note.bass', 0.8, 0.7);
      return false;
    }
    d.stash = [];
    d.abilitiesOpen = true;
    save(p);
    ensureAbilities(p, false);
    psound(p, 'spidey.thwip', 0.6, 1.4);
    return true;
  }
  d.abilitiesOpen = false;
  save(p);
  ensureAbilities(p, false);
  restoreStash(d, inv);
  save(p);
  psound(p, 'spidey.thwip', 0.5, 0.8);
  return true;
}

const roomWarned = new Map<string, number>();

/**
 * Make the inventory match the abilities the player has: packed together from slot 1, the toggle in
 * slot 9 (or, before powers, the Spider Wheel alone in slot 9). Adds missing ones, swaps variants (e.g.
 * mechanical -> organic webs), shifts them when the set changes (the symbiote's comes and goes with its
 * suit), locks them, and removes extra copies and abilities that were switched off or put away.
 * Cheap: runs every two seconds and right after anything that grants an ability.
 */
export function ensureAbilities(p: Player, announceNew = true) {
  const inv = safe(() => p.getComponent('minecraft:inventory'))?.container;
  if (!inv) return;
  const d = data(p);
  const open = d.abilitiesOpen;
  const target = new Map<number, { a: Ability; id: string }>();
  if (!d.powers) target.set(TOGGLE_SLOT, { a: ABILITY_BY_KEY.wheel, id: ABILITY_BY_KEY.wheel.variant(d) });
  else if (open) layout(p, d).forEach((a, i) => target.set(i, { a, id: a.variant(d) }));
  const toggle = d.powers ? (open ? TOGGLE_HIDE : TOGGLE_SHOW) : undefined;

  // 1. remove every ability item and toggle that isn't exactly where it belongs (and extra copies)
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (!it || !isOurs(it.typeId)) continue;
    if (TOGGLES.includes(it.typeId)) {
      if (i !== TOGGLE_SLOT || it.typeId !== toggle || it.lockMode !== ItemLockMode.slot || !it.keepOnDeath) inv.setItem(i, undefined);
      continue;
    }
    const a = abilityOf(it.typeId)!;
    const tg = target.get(i);
    if (!tg || tg.a !== a || tg.id !== it.typeId || it.lockMode !== a.lock || !it.keepOnDeath) inv.setItem(i, undefined);
  }

  // 2. the toggle
  if (toggle && inv.getItem(TOGGLE_SLOT)?.typeId !== toggle && makeRoom(d, inv, TOGGLE_SLOT)) {
    inv.setItem(TOGGLE_SLOT, toggleItem(open));
  }

  // 3. every ability in its slot
  const fresh: Ability[] = [];
  const blocked: Ability[] = [];
  for (const [slot, { a, id }] of target) {
    if (inv.getItem(slot)?.typeId === id) continue;
    if (!makeRoom(d, inv, slot)) {
      blocked.push(a);
      continue;
    }
    inv.setItem(slot, styled(a, id));
    if (!d.abilities.includes(a.key)) {
      d.abilities.push(a.key);
      fresh.push(a);
    }
  }
  save(p);
  if (blocked.length) {
    const now = Date.now();
    if (now - (roomWarned.get(p.id) ?? 0) > 30000) {
      roomWarned.set(p.id, now);
      tell(p, `§cYour inventory is full:§7 make room so ${blocked.map((a) => `${a.color}${a.name}§7`).join(', ')} can go ` +
        'in your hotbar. Your items are never dropped to make room.');
    }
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
