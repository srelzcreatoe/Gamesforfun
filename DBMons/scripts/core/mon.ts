// DBMon creation, stats and progression (XP, levels, EVs, moves, evolution). Pure logic, no
// @minecraft imports. All functions mutate the given MonData in place where noted.
import { ABILITIES, MOVE_BY_KEY, NATURES, SPECIES_BY_KEY, TYPES } from './data';
import type { MonData, Species, StatKey, TypeKey } from './types';
import { STAT_KEYS } from './types';
import type { Rng } from './rng';
import { randInt } from './rng';
import { getLearnset, movesAtLevel, newMovesAt } from './learnset';

export type Stats = Record<StatKey, number>;
export type Growth = Species['growth'];

export const MAX_LEVEL = 100;
export const MAX_MOVES = 4;
export const FRIENDSHIP_EVOLVE = 220;
export const START_FRIENDSHIP = 70;
export const EV_STAT_MAX = 252;
export const EV_TOTAL_MAX = 510;
/** Default shiny odds: 1 in N. */
export const DEFAULT_SHINY_ODDS = 1024;

// ------------------------------------------------------------------------------------------------
// Lookups
// ------------------------------------------------------------------------------------------------

/** Species of a mon; throws a descriptive error for unknown keys. */
/** Display name of the mon's current form (Mega name while Mega Evolved). */
export function formName(mon: MonData): string {
  const sp = SPECIES_BY_KEY[mon.sp];
  return sp ? (mon.fm && sp.mega ? sp.mega.name : sp.name) : mon.sp;
}

/** Can this mon Mega Evolve (has a Mega form and is not already in it)? */
export function hasMega(mon: MonData): boolean {
  return !!SPECIES_BY_KEY[mon.sp]?.mega && !mon.fm;
}

export function speciesOf(mon: MonData): Species {
  const sp = SPECIES_BY_KEY[mon.sp];
  if (!sp) throw new Error(`Unknown DBMon species "${mon.sp}"`);
  return sp;
}

/** Ability key of a mon (ability slot clamped to the species' ability list). */
export function abilityOf(mon: MonData): string {
  const ab = speciesOf(mon).abilities;
  if (!ab.length) return '';
  return ab[Math.max(0, Math.min(ab.length - 1, mon.ab | 0))];
}

/** Display name of an ability key. */
export function abilityName(key: string): string {
  return ABILITIES[key]?.name ?? key;
}

/** Nickname or species name. */
export function displayName(mon: MonData): string {
  return mon.nick || SPECIES_BY_KEY[mon.sp]?.name || mon.sp;
}

/** Max PP of a move key (0 for unknown moves). */
export function moveMaxPp(key: string): number {
  return MOVE_BY_KEY[key]?.pp ?? 0;
}

/**
 * Type effectiveness multiplier of an attacking type against a defender's types
 * (product over both types: 0, 0.25, 0.5, 1, 2 or 4).
 */
export function typeEffect(moveType: TypeKey | string, defTypes: readonly (TypeKey | string)[]): number {
  const info = TYPES[moveType as TypeKey];
  if (!info) return 1;
  let mult = 1;
  for (const d of defTypes) {
    if (info.immune.includes(d as TypeKey)) return 0;
    if (info.strong.includes(d as TypeKey)) mult *= 2;
    else if (info.weak.includes(d as TypeKey)) mult *= 0.5;
  }
  return mult;
}

// ------------------------------------------------------------------------------------------------
// Stats
// ------------------------------------------------------------------------------------------------

/** Nature multiplier (1.1 / 0.9 / 1) of nature index `nat` for a stat. */
export function natureMult(nat: number, stat: StatKey): number {
  const n = NATURES[nat];
  if (!n || n.up === n.down) return 1;
  if (n.up === stat) return 1.1;
  if (n.down === stat) return 0.9;
  return 1;
}

/**
 * Standard-style stat formula:
 *   HP    = floor((2B + IV + floor(EV/4)) * L / 100) + L + 10
 *   other = floor((floor((2B + IV + floor(EV/4)) * L / 100) + 5) * nature)
 */
export function calcStats(mon: MonData): Stats {
  const sp = speciesOf(mon);
  const base = mon.fm && sp.mega ? sp.mega.stats : sp.stats;
  const lv = Math.max(1, Math.min(MAX_LEVEL, mon.lv | 0));
  const out = { hp: 0, atk: 0, def: 0, sat: 0, sdf: 0, spd: 0 } as Stats;
  for (let i = 0; i < 6; i++) {
    const k = STAT_KEYS[i];
    const iv = mon.iv?.[i] ?? 0;
    const ev = mon.ev?.[i] ?? 0;
    const core = Math.floor(((2 * base[k] + iv + Math.floor(ev / 4)) * lv) / 100);
    out[k] = k === 'hp' ? core + lv + 10 : Math.floor((core + 5) * natureMult(mon.nat, k));
  }
  return out;
}

/** Max HP of a mon. */
export function maxHp(mon: MonData): number {
  return calcStats(mon).hp;
}

// ------------------------------------------------------------------------------------------------
// Creation
// ------------------------------------------------------------------------------------------------

let uidCounter = 0;
/** Unique base36 id: time + counter + random suffix. */
export function newUid(rng: Rng = Math.random): string {
  uidCounter = (uidCounter + 1) % 1296;
  return (
    Date.now().toString(36) +
    uidCounter.toString(36).padStart(2, '0') +
    Math.floor(rng() * 1679616).toString(36).padStart(4, '0')
  );
}

export interface MakeMonOpts {
  rng?: Rng;
  /** Force shiny on/off. */
  shiny?: boolean;
  /** Shiny odds as "1 in N" (values below 1 are treated as a probability). Default 1024. */
  shinyOdds?: number;
  /** Original trainer name. */
  ot?: string;
  /** Capsule key it is stored in. Default 'capsule'. */
  cap?: string;
  /** Force a nature index. */
  nat?: number;
}

/** Creates a new mon: random IVs/nature/ability/gender, learnset moves, full HP/PP, friendship 70. */
export function makeMon(speciesKey: string, level: number, opts: MakeMonOpts = {}): MonData {
  const rng = opts.rng ?? Math.random;
  const sp = SPECIES_BY_KEY[speciesKey];
  if (!sp) throw new Error(`Unknown DBMon species "${speciesKey}"`);
  const lv = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
  const iv = STAT_KEYS.map(() => randInt(rng, 0, 31));
  const nat = opts.nat !== undefined ? opts.nat : randInt(rng, 0, NATURES.length - 1);
  const ab = sp.abilities.length > 1 && rng() < 0.5 ? 1 : 0;
  const genderless = sp.rarity === 'legendary' || sp.rarity === 'mythic';
  const g: 0 | 1 | 2 = genderless ? 2 : rng() < 0.5 ? 0 : 1;
  let shiny: boolean;
  if (opts.shiny !== undefined) shiny = opts.shiny;
  else {
    const odds = opts.shinyOdds ?? DEFAULT_SHINY_ODDS;
    const p = odds > 0 && odds < 1 ? odds : odds >= 1 ? 1 / odds : 0;
    shiny = rng() < p;
  }
  const mon: MonData = {
    uid: newUid(rng),
    sp: speciesKey,
    lv,
    xp: xpForLevel(sp.growth, lv),
    nat,
    ab,
    shiny,
    iv,
    ev: [0, 0, 0, 0, 0, 0],
    hp: 1,
    st: '',
    mv: movesAtLevel(speciesKey, lv).map((k) => ({ k, pp: moveMaxPp(k) })),
    fr: START_FRIENDSHIP,
    cap: opts.cap ?? 'capsule',
    ot: opts.ot ?? '',
    g,
  };
  mon.hp = maxHp(mon);
  return mon;
}

/** Restores HP, status and all PP. */
export function healFull(mon: MonData): void {
  mon.hp = maxHp(mon);
  mon.st = '';
  mon.sc = 0;
  for (const m of mon.mv) m.pp = moveMaxPp(m.k);
}

// ------------------------------------------------------------------------------------------------
// Experience & levels
// ------------------------------------------------------------------------------------------------

/** Total XP needed to be at level `lv` (fast 0.8n^3, medium n^3, slow 1.25n^3; Lv 1 = 0). */
export function xpForLevel(growth: Growth, lv: number): number {
  const n = Math.max(1, Math.min(MAX_LEVEL, Math.floor(lv)));
  if (n <= 1) return 0;
  const c = n * n * n;
  return growth === 'fast' ? Math.floor(0.8 * c) : growth === 'slow' ? Math.floor(1.25 * c) : c;
}

/** Level reached with a total of `xp` experience. */
export function levelForXp(growth: Growth, xp: number): number {
  let lv = 1;
  while (lv < MAX_LEVEL && xp >= xpForLevel(growth, lv + 1)) lv++;
  return lv;
}

/** XP still needed for the next level (0 at max level). */
export function xpToNextLevel(mon: MonData): number {
  if (mon.lv >= MAX_LEVEL) return 0;
  return Math.max(0, xpForLevel(speciesOf(mon).growth, mon.lv + 1) - mon.xp);
}

/** Base XP for defeating `defeated`: floor(baseXp * level / 7), x1.5 against trainers. */
export function xpYield(defeated: MonData, wasTrainer: boolean): number {
  const sp = speciesOf(defeated);
  return Math.max(1, Math.floor(((sp.xp * defeated.lv) / 7) * (wasTrainer ? 1.5 : 1)));
}

/**
 * Effort values for defeating a species: 1 (stage 1) / 2 (stage 2) / 3 (stage 3, legendary, mythic)
 * points in the defeated species' highest base stat. Caps: 252 per stat, 510 total.
 */
export function addEvs(mon: MonData, defeatedSpecies: string): void {
  const sp = SPECIES_BY_KEY[defeatedSpecies];
  if (!sp) return;
  if (!Array.isArray(mon.ev) || mon.ev.length !== 6) mon.ev = [0, 0, 0, 0, 0, 0];
  let best = 0;
  for (let i = 1; i < 6; i++) if (sp.stats[STAT_KEYS[i]] > sp.stats[STAT_KEYS[best]]) best = i;
  const amount = sp.rarity === 'legendary' || sp.rarity === 'mythic' ? 3 : Math.max(1, Math.min(3, sp.stage | 0));
  const total = mon.ev.reduce((a, b) => a + b, 0);
  const add = Math.min(amount, EV_STAT_MAX - mon.ev[best], EV_TOTAL_MAX - total);
  if (add <= 0) return;
  const oldMax = maxHp(mon);
  mon.ev[best] += add;
  const newMax = maxHp(mon);
  if (mon.hp > 0) mon.hp = Math.max(1, Math.min(newMax, mon.hp + (newMax - oldMax)));
}

export interface XpResult {
  /** Each level reached, in order. */
  levelsGained: number[];
  /** Every move that became learnable at the gained levels (not already known), in order. */
  newMoves: string[];
  /** Subset of newMoves that was learned automatically into a free slot. The rest needs a
   *  "forget a move?" prompt: call learnMove(mon, key, slot). */
  learned: string[];
  /** Species it can now evolve into (level or friendship), if any. Call evolve() to do it. */
  evolveTo?: string;
}

/** Adds XP, levels up (HP grows with max HP, +2 friendship per level), collects new moves. */
export function gainXp(mon: MonData, amount: number): XpResult {
  const res: XpResult = { levelsGained: [], newMoves: [], learned: [] };
  const sp = speciesOf(mon);
  const cap = xpForLevel(sp.growth, MAX_LEVEL);
  mon.xp = Math.min(cap, Math.max(mon.xp | 0, xpForLevel(sp.growth, mon.lv)) + Math.max(0, Math.floor(amount)));
  while (mon.lv < MAX_LEVEL && mon.xp >= xpForLevel(sp.growth, mon.lv + 1)) {
    const oldMax = maxHp(mon);
    mon.lv++;
    const newMax = maxHp(mon);
    if (mon.hp > 0) mon.hp = Math.max(1, Math.min(newMax, mon.hp + (newMax - oldMax)));
    mon.fr = Math.min(255, (mon.fr | 0) + 2);
    res.levelsGained.push(mon.lv);
    for (const k of newMovesAt(mon.sp, mon.lv)) {
      if (mon.mv.some((m) => m.k === k) || res.newMoves.includes(k)) continue;
      res.newMoves.push(k);
      if (mon.mv.length < MAX_MOVES && learnMove(mon, k)) res.learned.push(k);
    }
  }
  if (res.levelsGained.length) {
    const to = canEvolve(mon, { kind: 'level' }) ?? canEvolve(mon, { kind: 'friendship' });
    if (to) res.evolveTo = to;
  }
  return res;
}

/**
 * Teaches a move. With a free slot it is appended; otherwise `replaceSlot` (0..3) is overwritten.
 * Returns false if the move is unknown, already known, or there is no free slot and no valid
 * replaceSlot. The new move starts with full PP.
 */
export function learnMove(mon: MonData, key: string, replaceSlot?: number): boolean {
  if (!MOVE_BY_KEY[key] || mon.mv.some((m) => m.k === key)) return false;
  const entry = { k: key, pp: moveMaxPp(key) };
  if (mon.mv.length < MAX_MOVES) {
    mon.mv.push(entry);
    return true;
  }
  if (replaceSlot === undefined || replaceSlot < 0 || replaceSlot >= mon.mv.length) return false;
  mon.mv[replaceSlot] = entry;
  return true;
}

// ------------------------------------------------------------------------------------------------
// Evolution
// ------------------------------------------------------------------------------------------------

export type EvoTrigger = { kind: 'level' } | { kind: 'item'; item: string } | { kind: 'friendship' };

/**
 * Target species if `trigger` evolves this mon, else null.
 *  - level: species evolution with `level` and mon.lv >= level
 *  - item: evolution whose `item` equals trigger.item (e.g. "flame_crystal")
 *  - friendship: evolution with `friendship` and mon.fr >= 220 (check this on level up)
 */
export function canEvolve(mon: MonData, trigger: EvoTrigger): string | null {
  const sp = SPECIES_BY_KEY[mon.sp];
  if (!sp) return null;
  for (const e of sp.evolves ?? []) {
    if (!SPECIES_BY_KEY[e.to]) continue;
    if (trigger.kind === 'level' && e.level !== undefined && mon.lv >= e.level) return e.to;
    if (trigger.kind === 'item' && e.item !== undefined && e.item === trigger.item) return e.to;
    if (trigger.kind === 'friendship' && e.friendship && (mon.fr | 0) >= FRIENDSHIP_EVOLVE) return e.to;
  }
  return null;
}

export interface EvolveResult {
  from: string;
  to: string;
  /** Moves the new form can learn right now that the old form could not (not already known). */
  newMoves: string[];
  /** Subset of newMoves learned automatically into free slots. */
  learned: string[];
}

/** Evolves in place: keeps the HP ratio, recalculates stats, offers moves of the new form. */
export function evolve(mon: MonData, toKey: string): EvolveResult {
  const to = SPECIES_BY_KEY[toKey];
  if (!to) throw new Error(`Unknown DBMon species "${toKey}"`);
  const from = mon.sp;
  const oldMax = maxHp(mon);
  const ratio = oldMax > 0 ? mon.hp / oldMax : 1;
  const before = new Set(getLearnset(from).filter((e) => e.lv <= mon.lv).map((e) => e.move));
  mon.sp = toKey;
  const newMax = maxHp(mon);
  mon.hp = mon.hp <= 0 ? 0 : Math.max(1, Math.min(newMax, Math.round(ratio * newMax)));
  const res: EvolveResult = { from, to: toKey, newMoves: [], learned: [] };
  const known = (k: string) => mon.mv.some((m) => m.k === k) || res.newMoves.includes(k);
  for (const k of newMovesAt(toKey, mon.lv)) if (!known(k)) res.newMoves.push(k);
  // Up to two of the most recent moves unlocked by a newly gained type.
  const fresh = getLearnset(toKey).filter((e) => e.lv <= mon.lv && !before.has(e.move)).reverse();
  for (const e of fresh.slice(0, 2)) if (!known(e.move)) res.newMoves.push(e.move);
  for (const k of res.newMoves) if (mon.mv.length < MAX_MOVES && learnMove(mon, k)) res.learned.push(k);
  return res;
}
