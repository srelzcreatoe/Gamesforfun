import { Player } from '@minecraft/server';
import { data, Hero, PData, save, StatKey } from './data';
import { particle, psound, safe, title, V } from './util';

/**
 * Hero levels and stats.
 *
 * You start with 5 stat points the moment you get your powers. Fights, swings, dodges and sagas
 * earn Hero XP; every level gives 2 more points (3 every 5th level). Spend them in
 * Spider Wheel > Upgrades on six stats, 0-20 points each. Every point does something you can feel:
 * Strength adds real damage to every hit (shown as damage numbers), Health adds hearts, Speed makes
 * you run and swing faster, and so on. The numbers below are exactly what the game uses.
 */
export const MAX_RANK = 20;
export const MAX_LEVEL = 60;
export const START_POINTS = 5;

export interface StatInfo {
  key: StatKey;
  name: string;
  color: string;
  icon: string;
  desc: string;
}

export const STATS: StatInfo[] = [
  { key: 'strength', name: 'Strength', color: '§c', icon: 'textures/spidey/ui/menu/st_strength', desc: 'Hit harder, send enemies flying' },
  { key: 'durability', name: 'Durability', color: '§6', icon: 'textures/spidey/ui/menu/st_durability', desc: 'Take less damage' },
  { key: 'health', name: 'Health', color: '§a', icon: 'textures/spidey/ui/menu/st_health', desc: 'More hearts, then regeneration' },
  { key: 'speed', name: 'Speed', color: '§b', icon: 'textures/spidey/ui/menu/st_speed', desc: 'Run, swing and climb faster' },
  { key: 'sense', name: 'Spider-Sense', color: '§e', icon: 'textures/spidey/ui/menu/st_sense', desc: 'Earlier warnings, auto-dodge' },
  { key: 'webs', name: 'Web Power', color: '§f', icon: 'textures/spidey/ui/menu/st_webs', desc: 'Longer, stronger webs, faster gadgets' },
];

/** The symbiote is an alien organism: bonding pushes every stat past human limits. */
const SYMBIOTE_BONUS: Record<StatKey, number> = { strength: 8, durability: 8, health: 6, speed: 4, sense: 3, webs: 2 };

export function xpToNext(level: number): number {
  return 40 + level * 25;
}

/** Effective rank of a stat, symbiote bonus included (can go past 20). */
export function rank(d: PData, key: StatKey, symbiote = false): number {
  const base = d.powers ? d.hero.ranks[key] ?? 0 : 0;
  return symbiote && d.powers ? base + SYMBIOTE_BONUS[key] : base;
}

// ------------------------------------------------------------------ what each point does
/** Extra damage the add-on deals on top of every punch or ability hit. */
export function meleeBonus(d: PData, sym: boolean): number {
  if (!d.powers) return 0;
  const base = 2 + rank(d, 'strength', sym) * 0.5;
  return Math.round((sym ? base * 1.5 + 2 : base) * 10) / 10;
}

export function knockScale(d: PData, sym: boolean): number {
  return 1 + rank(d, 'strength', sym) * 0.06;
}

/** Share of incoming damage that is undone right after the hit. */
export function damageReduction(d: PData, sym: boolean): number {
  if (!d.powers) return 0;
  return Math.min(0.7, rank(d, 'durability', sym) * 0.025 + (sym ? 0.15 : 0));
}

export function extraHearts(d: PData, sym: boolean): number {
  return Math.floor(rank(d, 'health', sym) / 2) * 2;
}

export function regenLevel(d: PData, sym: boolean): number {
  const h = rank(d, 'health', sym);
  return h >= 20 ? 1 : h >= 10 ? 0 : -1;
}

export function speedAmp(d: PData, sym: boolean): number {
  if (!d.powers) return -1;
  const s = rank(d, 'speed', sym);
  return s >= 20 ? 3 : s >= 13 ? 2 : s >= 6 ? 1 : 0;
}

export function swingBoost(d: PData, sym: boolean): number {
  return 1 + rank(d, 'speed', sym) * 0.025;
}

export function senseRange(d: PData, sym: boolean): number {
  return 10 + rank(d, 'sense', sym) * 0.75;
}

/** Chance that a melee hit is dodged automatically. */
export function autoDodge(d: PData, sym: boolean): number {
  return Math.min(0.45, rank(d, 'sense', sym) * 0.022);
}

export function webRange(d: PData, sym = false): number {
  return 28 + rank(d, 'webs', sym) * 1.2;
}

export function webDamage(d: PData, sym = false): number {
  return 1 + rank(d, 'webs', sym) * 0.25;
}

export function gadgetCooldown(d: PData): number {
  return 1 - Math.min(0.6, rank(d, 'webs') * 0.03);
}

/** One line per stat for the Upgrades screen: what it does now, and what the next point adds. */
export function statEffect(d: PData, key: StatKey, sym: boolean): string {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  switch (key) {
    case 'strength': return `+${meleeBonus(d, sym)} damage per hit · ${pct(knockScale(d, sym))} knockback`;
    case 'durability': return `-${pct(damageReduction(d, sym))} damage taken`;
    case 'health': {
      const r = regenLevel(d, sym);
      return `+${extraHearts(d, sym)} hearts${r >= 0 ? ` · Regeneration ${r + 1}` : ' · regen at 10'}`;
    }
    case 'speed': return `Speed ${speedAmp(d, sym) + 1} · ${pct(swingBoost(d, sym))} swing speed`;
    case 'sense': return `${senseRange(d, sym).toFixed(1)} block range · ${pct(autoDodge(d, sym))} auto-dodge`;
    case 'webs': return `${Math.round(webRange(d, sym))} block webs · ${webDamage(d, sym).toFixed(1)} dmg · ` +
      `-${pct(1 - gadgetCooldown(d))} gadget time`;
  }
  return '';
}

// ------------------------------------------------------------------ XP and points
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
  title(p, `§6§lLEVEL ${h.level}`, `§fYou have §e${h.points}§f stat point${h.points === 1 ? '' : 's'} · Spider Wheel > Upgrades`, 60);
  particle(p.dimension, 'spidey:gold', V.add(p.location, { x: 0, y: 0.2, z: 0 }));
}

export function spend(p: Player, key: StatKey, n = 1): number {
  const d = data(p);
  const h = d.hero;
  let done = 0;
  while (done < n && h.points > 0 && (h.ranks[key] ?? 0) < MAX_RANK) {
    h.ranks[key] = (h.ranks[key] ?? 0) + 1;
    h.points--;
    done++;
  }
  if (done) {
    save(p);
    psound(p, 'spidey.levelup', 0.6, 1.2 + Math.min(0.6, (h.ranks[key] ?? 0) * 0.03));
  }
  return done;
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

/** Strength effect amplifier: the add-on's own damage bonus does the heavy lifting. */
export function strengthAmp(d: PData, sym: boolean): number {
  if (!d.powers) return -1;
  const r = rank(d, 'strength', sym);
  return r >= 15 ? 2 : r >= 8 ? 1 : 0;
}

export function resistAmp(d: PData, sym: boolean): number {
  const r = rank(d, 'durability', sym);
  return r >= 20 ? 2 : r >= 14 ? 1 : r >= 8 ? 0 : -1;
}

/** Saga rewards and the like: free stat points. */
export function bonusPoints(p: Player, n: number) {
  const d = data(p);
  d.hero.points += n;
  save(p);
  safe(() => p.sendMessage(`§6+${n} stat points§7 · spend them in Spider Wheel > Upgrades`));
}
