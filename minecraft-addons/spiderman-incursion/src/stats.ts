import { Player } from '@minecraft/server';
import { data, Hero, PData, save, StatKey } from './data';
import { particle, psound, safe, title, V } from './util';

/**
 * Hero levels and stat points. Everything heroic earns Hero XP; every level gives stat points
 * to spend in Spider-OS > Upgrades on six stats (0-10 ranks each).
 */
export const MAX_RANK = 10;
export const MAX_LEVEL = 60;

export interface StatInfo {
  key: StatKey;
  name: string;
  color: string;
  icon: string;
  desc: string;
  perRank: string;
}

export const STATS: StatInfo[] = [
  { key: 'strength', name: 'Strength', color: '§c', icon: 'powers', desc: 'Hit harder and send enemies flying.',
    perRank: 'Powers give Strength I; Strength II/III/IV at ranks 3/6/9; +12% knockback and heavier finishers per rank' },
  { key: 'durability', name: 'Durability', color: '§6', icon: 'check', desc: 'Shrug off hits.',
    perRank: 'Resistance at ranks 3/6/9, faster recovery' },
  { key: 'health', name: 'Health', color: '§a', icon: 'play', desc: 'More hearts, then a healing factor.',
    perRank: '+1 heart per rank, regeneration from rank 7' },
  { key: 'agility', name: 'Agility', color: '§b', icon: 'stats', desc: 'Faster running, swinging and climbing.',
    perRank: '+4% swing speed per rank, Speed at 4/8, Jump at 6' },
  { key: 'webs', name: 'Web Mastery', color: '§f', icon: 'sagas', desc: 'Longer webs and quicker gadgets.',
    perRank: '+2 blocks web range, -6% gadget cooldowns per rank' },
  { key: 'sense', name: 'Spider-Sense', color: '§e', icon: 'guide', desc: 'See danger coming.',
    perRank: '+1.5 blocks range, +4% dodge; enemy markers at 3, longer dodge window at 5' },
];

export function xpToNext(level: number): number {
  return 60 + level * 35;
}

/** Symbiote bonding pushes the body past its limits. */
export function symbioteActive(d: PData, fullBlack: boolean): boolean {
  return d.bonded || fullBlack;
}

/** Effective rank of a stat (bonuses from the symbiote can go past 10). */
export function rank(d: PData, key: StatKey, symbiote = false): number {
  const base = d.hero.ranks[key] ?? 0;
  if (!symbiote) return base;
  const bonus: Partial<Record<StatKey, number>> = { strength: 4, durability: 4, health: 4, agility: 2, sense: 1 };
  return base + (bonus[key] ?? 0);
}

export function addXp(p: Player, amount: number, why?: string) {
  if (amount <= 0) return;
  const d = data(p);
  if (!d.powers) return;
  const h = d.hero;
  if (h.level >= MAX_LEVEL) return;
  h.xp += Math.round(amount);
  let ups = 0;
  while (h.level < MAX_LEVEL && h.xp >= xpToNext(h.level)) {
    h.xp -= xpToNext(h.level);
    h.level++;
    h.points += h.level % 5 === 0 ? 3 : 2;
    ups++;
  }
  save(p);
  if (ups) levelUp(p, h);
  else if (why && amount >= 10) safe(() => p.onScreenDisplay.setActionBar(`§e+${Math.round(amount)} Hero XP §7(${why})`));
}

function levelUp(p: Player, h: Hero) {
  psound(p, 'spidey.levelup', 1, 1);
  title(p, `§6§lLEVEL ${h.level}`, `§fYou have §e${h.points}§f stat point${h.points === 1 ? '' : 's'} · Spider-OS > Upgrades`, 60);
  particle(p.dimension, 'spidey:gold', V.add(p.location, { x: 0, y: 0.2, z: 0 }));
}

export function spend(p: Player, key: StatKey): boolean {
  const d = data(p);
  const h = d.hero;
  if (h.points <= 0 || (h.ranks[key] ?? 0) >= MAX_RANK) return false;
  h.ranks[key] = (h.ranks[key] ?? 0) + 1;
  h.points--;
  save(p);
  psound(p, 'spidey.levelup', 0.6, 1.4);
  return true;
}

export function respec(p: Player) {
  const d = data(p);
  const h = d.hero;
  let refund = 0;
  for (const k of Object.keys(h.ranks) as StatKey[]) {
    refund += h.ranks[k];
    h.ranks[k] = 0;
  }
  h.points += refund;
  save(p);
}

export function totalSpent(h: Hero): number {
  return Object.values(h.ranks).reduce((a, b) => a + b, 0);
}

/** Strength effect amplifier from a strength rank (-1 = none). */
export function strengthAmp(r: number): number {
  if (r >= 12) return 4;
  if (r >= 9) return 3;
  if (r >= 6) return 2;
  if (r >= 3) return 1;
  return -1;
}

export function resistAmp(r: number): number {
  if (r >= 12) return 3;
  if (r >= 9) return 2;
  if (r >= 6) return 1;
  if (r >= 3) return 0;
  return -1;
}
