/**
 * DBMon turn-based singles battle engine. Pure logic: NO @minecraft imports, runs in plain node.
 *
 * ── Usage ──────────────────────────────────────────────────────────────────────────────────────
 *   const b = new Battle({ name: 'Alex', party }, { name: 'Wild', party: [wildMon], isWild: true },
 *                        { rng: makeRng(seed), night: true });
 *   play(b.start());                                  // send-outs + on-entry abilities
 *   while (!b.over) {
 *     play(b.turn(playerAction, b.chooseAI(1)));      // resolves a full turn
 *     // after faints: XP via b.xpAwards(foeIdx) / gainXp(), then replacements:
 *     if (b.needsSwitch(1)) play(b.forceSwitch(1, b.chooseReplacement(1)));
 *     if (b.needsSwitch(0)) play(b.forceSwitch(0, pickedByPlayer));
 *   }
 *
 * ── Public API ─────────────────────────────────────────────────────────────────────────────────
 *   new Battle(a: SideInit, b: SideInit, opts?: BattleOpts)
 *   active: [number, number]            party index of each side's active mon
 *   turnNo, over, winner (0 | 1 | -1 = none/draw), endReason ('faint'|'run'|'capture'|'forfeit')
 *   participants: Set<number>[]          per FOE party index: player party indexes that faced it
 *   captured?: MonData                   the caught mon after a successful capture
 *   start(), turn(a0, a1), forceSwitch(side, to), forfeit(side)        -> BattleEvent[]
 *   legalActions(side), chooseAI(side), chooseReplacement(side), needsSwitch(side)
 *   canUseItem(side, item, target), canRun(side), canCapture(side)
 *   xpAwards(foeIdx), damageRange(side, moveKey), effectiveSpeed(side), stages(side),
 *   isConfused(side), isSeeded(side), activeMon(side)
 *   exports: xpForDefeat(), captureValue(), captureProbability(), BASH_SLOT, BASH_MOVE
 *
 * Side 0 is the player side. MonData objects are mutated in place (hp, st, sc, pp, cap, fr) so the
 * caller can persist them; temporary state (stat stages, confusion, protect chain, seeds, toxic
 * counter, kindle boost, flinch) lives in the Battle and is reset when a mon switches out.
 *
 * Actions: {kind:'move', slot} (slot = BASH_SLOT (-1) for "Desperate Bash" when no PP is left),
 * {kind:'switch', to}, {kind:'item', item, target} (target = party index), {kind:'capture', capsule},
 * {kind:'run'}. Illegal actions are replaced by the side's greedy best move.
 * Bags: if SideInit.items is given the engine checks and decrements counts (AI trainers); if it is
 * omitted any medicine/capsule is allowed and the caller manages the bag (player).
 *
 * ── Events ─────────────────────────────────────────────────────────────────────────────────────
 * Every event that has `side` uses 0 = player side. Every notable thing also gets a {t:'msg'} line.
 *   send {side, idx}                     mon sent out (battle start / after a faint)
 *   switch {side, from, to}              voluntary switch (recall `from`, send `to`)
 *   move {side, move, name, type, fx, cat}   side = user
 *   damage {side, amount, hp, max, eff, crit, src}  side = the side that TOOK damage
 *   miss {side} / immune {side}          side = the TARGETED side
 *   heal {side, amount, hp, max}  status {side, st}  cure {side}  stat {side, stat, delta}
 *   confused {side}  protect {side, blocked}  flinch {side}  faint {side, idx}
 *   item {side, item, target}  capture {side, shakes 0..3, success}  run {side, success}
 *   ability {side, ability, name}        ability popup of `side`'s active mon
 *   msg {text}  end {winner, reason}
 */
import { ITEM_BY_KEY, MOVE_BY_KEY, SPECIES_BY_KEY } from '../core/data';
import type { ItemDef } from '../core/data';
import type { MonData, Move, MoveEffect, Status, TypeKey } from '../core/types';
import type { Rng } from '../core/rng';
import { makeRng, pick, randInt } from '../core/rng';
import {
  abilityName, abilityOf, calcStats, displayName, hasMega, healFull, maxHp, moveMaxPp, speciesOf, typeEffect, xpYield,
} from '../core/mon';

// ================================================================================================
// Types
// ================================================================================================

export type Side = 0 | 1;
export type BStat = 'atk' | 'def' | 'sat' | 'sdf' | 'spd' | 'acc' | 'eva';
export type Stages = Record<BStat, number>;
export type AiLevel = 0 | 1 | 2 | 3;
export type EndReason = 'faint' | 'run' | 'capture' | 'forfeit';
export type DamageSource = 'move' | 'confusion' | 'recoil' | 'brn' | 'psn' | 'tox' | 'leech';

export interface SideInit {
  name: string;
  party: MonData[];
  isWild?: boolean;
  /** AI difficulty: 0 random, 1 greedy, 2 smart, 3 champion. Default: wild 0, trainer 1. */
  ai?: AiLevel;
  /** Bag (item key -> count). Given: the engine checks and decrements it. Omitted: unchecked. */
  items?: Record<string, number>;
  /** Holds a Mega Ring: may Mega Evolve one mon once per battle. */
  megaRing?: boolean;
}

export interface BattleOpts {
  rng?: Rng;
  /** Default: true when the other side is wild. */
  canRun?: boolean;
  /** Default: true (only possible against a wild side anyway). */
  canCapture?: boolean;
  night?: boolean;
  underground?: boolean;
  /** Bond perks for side 0: a partner with friendship >= BOND_FR may endure, shake off status and crit more. */
  bond?: boolean;
}

/** Friendship needed for bond perks. */
export const BOND_FR = 220;

export type Action =
  | { kind: 'move'; slot: number; mega?: boolean }
  | { kind: 'switch'; to: number }
  | { kind: 'item'; item: string; target: number }
  | { kind: 'capture'; capsule: string }
  | { kind: 'run' };

export type BattleEvent =
  | { t: 'send'; side: Side; idx: number }
  | { t: 'switch'; side: Side; from: number; to: number }
  | { t: 'move'; side: Side; move: string; name: string; type: TypeKey; fx: string; cat: Move['cat'] }
  | { t: 'damage'; side: Side; amount: number; hp: number; max: number; eff: number; crit: boolean; src: DamageSource }
  | { t: 'miss'; side: Side }
  | { t: 'immune'; side: Side }
  | { t: 'heal'; side: Side; amount: number; hp: number; max: number }
  | { t: 'status'; side: Side; st: Status }
  | { t: 'cure'; side: Side }
  | { t: 'stat'; side: Side; stat: BStat; delta: number }
  | { t: 'confused'; side: Side }
  | { t: 'protect'; side: Side; blocked: boolean }
  | { t: 'flinch'; side: Side }
  | { t: 'faint'; side: Side; idx: number }
  | { t: 'item'; side: Side; item: string; target: number }
  | { t: 'capture'; side: Side; shakes: number; success: boolean }
  | { t: 'run'; side: Side; success: boolean }
  | { t: 'ability'; side: Side; ability: string; name: string }
  | { t: 'mega'; side: Side; idx: number; species: string; name: string; form: string }
  | { t: 'msg'; text: string }
  | { t: 'end'; winner: Side | -1; reason: EndReason };

/** Per-side state (party & bag are the caller's objects). */
export interface BattleSide {
  name: string;
  party: MonData[];
  isWild: boolean;
  ai: AiLevel;
  items?: Record<string, number>;
  /** Party index of the AI's ace (strongest mon), kept for last by AI level 3. */
  ace: number;
  switches: number;
  runTries: number;
  megaRing: boolean;
  megaUsed: boolean;
}

/** Volatile per-active-mon battle state. */
interface Vol {
  stages: Stages;
  conf: number; // confusion counter: >0 = confused; on reaching 0 it snaps out
  protChain: number; // consecutive successful protects
  protecting: boolean;
  protTried: boolean;
  seeded: boolean;
  flinch: boolean;
  tox: number; // toxic counter n (damage n/16)
  kindled: boolean;
  moved: boolean; // acted this turn
  inTurn: number; // turn it was sent in
  down: boolean; // faint announced
}

interface Fighter { mon: MonData; stages: Stages; kindled: boolean }

// ================================================================================================
// Constants
// ================================================================================================

export const BASH_SLOT = -1;
/** Typeless fallback used when no move has PP left (1/4 max-HP recoil, never misses). */
export const BASH_MOVE: Move = {
  key: 'desperate_bash', name: 'Desperate Bash', type: 'beast', cat: 'physical', power: 50, acc: 0, pp: 1,
  prio: 0, tier: 1, contact: true, effects: [], fx: 'tackle', desc: 'A wild, desperate lunge used when out of PP.',
};
const CONFUSION_HIT: Move = {
  key: 'confusion_hit', name: 'Confusion', type: 'beast', cat: 'physical', power: 40, acc: 0, pp: 1,
  prio: 0, tier: 1, contact: false, effects: [], fx: 'tackle', desc: 'Self-inflicted hit.',
};

const SIDES: Side[] = [0, 1];
const other = (s: Side): Side => (s === 0 ? 1 : 0);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const zeroStages = (): Stages => ({ atk: 0, def: 0, sat: 0, sdf: 0, spd: 0, acc: 0, eva: 0 });
const ZERO: Stages = zeroStages();

/** atk/def/sat/sdf/spd stage multiplier. */
export function stageMult(s: number): number {
  return s >= 0 ? (2 + s) / 2 : 2 / (2 - s);
}
/** accuracy/evasion stage multiplier (3/3 scale). */
export function accMult(s: number): number {
  return s >= 0 ? (3 + s) / 3 : 3 / (3 - s);
}

const HEART: Record<string, TypeKey> = {
  blaze_heart: 'flame', tide_heart: 'aqua', verdant_heart: 'leaf', storm_heart: 'volt', hive_heart: 'swarm', frost_heart: 'frost',
};
/** Abilities that make the holder immune to (and sometimes feed on) one type. */
const ABSORB: Record<string, TypeKey> = {
  hover: 'terra', sponge: 'aqua', kindle: 'flame', conductor: 'volt', sap_eater: 'leaf', wind_rider: 'gale',
};
const COAT: Record<string, Status | 'spd'> = {
  static_coat: 'par', ember_coat: 'brn', venom_coat: 'psn', chill_coat: 'spd',
};
const EFFECT_STATUS: Partial<Record<MoveEffect['e'], Exclude<Status, ''>>> = {
  burn: 'brn', poison: 'psn', toxic: 'tox', paralyze: 'par', sleep: 'slp', freeze: 'frz',
};
const FOE_EFFECTS = new Set<MoveEffect['e']>(['burn', 'poison', 'toxic', 'paralyze', 'sleep', 'freeze', 'confuse', 'flinch', 'leech']);
const STATUS_GAIN: Record<Exclude<Status, ''>, string> = {
  brn: 'was burned!', psn: 'was poisoned!', tox: 'was badly poisoned!', par: 'is paralyzed! It may be unable to move!',
  slp: 'fell asleep!', frz: 'was frozen solid!',
};
const STATUS_ADJ: Record<Exclude<Status, ''>, string> = {
  brn: 'burned', psn: 'poisoned', tox: 'poisoned', par: 'paralyzed', slp: 'asleep', frz: 'frozen',
};
const STAT_NAME: Record<BStat, string> = {
  atk: 'Attack', def: 'Defense', sat: 'Arcana', sdf: 'Ward', spd: 'Speed', acc: 'accuracy', eva: 'evasiveness',
};

function fx(move: Move, kind: MoveEffect['e']): MoveEffect | undefined {
  for (const e of move.effects) if (e.e === kind) return e;
  return undefined;
}
/** Does this move affect the foe (and therefore need a target, accuracy, protect checks...)? */
function targetsFoe(move: Move): boolean {
  if (move.cat !== 'status') return true;
  return move.effects.some((e) => FOE_EFFECTS.has(e.e) || (e.e === 'stat' && e.target === 'foe'));
}
function avgHits(move: Move): number {
  const m = fx(move, 'multi');
  if (!m) return 1;
  const lo = m.min ?? 2, hi = m.max ?? 5;
  return lo === 2 && hi === 5 ? 3.1 : (lo + hi) / 2;
}

/** In-battle value of atk/def/sat/sdf/spd, including Regal Aura and Grit. */
function battleStat(mon: MonData, key: 'atk' | 'def' | 'sat' | 'sdf' | 'spd', ab: string): number {
  let v = calcStats(mon)[key];
  if (ab === 'regal') v *= 1.1;
  if (key === 'atk' && ab === 'grit' && mon.st !== '') v *= 1.5;
  return v;
}

/** Effective speed of a mon with the given stages (paralysis, Swift, Regal Aura). */
function monSpeed(mon: MonData, stages: Stages): number {
  const ab = abilityOf(mon);
  let v = battleStat(mon, 'spd', ab) * stageMult(stages.spd);
  if (mon.st === 'par') v *= 0.5;
  if (ab === 'swift') v *= 1.2;
  return v;
}

/**
 * Core damage formula (one hit). `roll` = random factor in [0.85, 1]. Crits are 1.5x and ignore the
 * attacker's negative / defender's positive stages. Absorbing abilities are NOT handled here.
 */
function computeDamage(att: Fighter, def: Fighter, move: Move, roll: number, crit: boolean, typeless: boolean): { dmg: number; eff: number } {
  const am = att.mon, dm = def.mon;
  const aAb = abilityOf(am), dAb = abilityOf(dm);
  const eff = typeless ? 1 : typeEffect(move.type, speciesOf(dm).types);
  if (eff === 0) return { dmg: 0, eff: 0 };
  if (fx(move, 'fixed')) return { dmg: Math.max(1, am.lv), eff: 1 };
  const phys = move.cat === 'physical';
  const aKey = phys ? 'atk' : 'sat';
  const dKey = phys ? 'def' : 'sdf';
  let aStage = att.stages[aKey];
  let dStage = def.stages[dKey];
  if (crit) {
    aStage = Math.max(0, aStage);
    dStage = Math.min(0, dStage);
  }
  const A = battleStat(am, aKey, aAb) * stageMult(aStage);
  const D = Math.max(1, battleStat(dm, dKey, dAb) * stageMult(dStage));
  let power = move.power;
  if (!typeless) {
    if (aAb === 'technique' && power <= 60) power *= 1.5;
    if (att.kindled && move.type === 'flame') power *= 1.25;
    if (HEART[aAb] === move.type && am.hp * 3 <= maxHp(am)) power *= 1.5;
    if (aAb === 'radiant' && move.type === 'lumen') power *= 1.2;
  }
  const base = Math.floor(Math.floor((Math.floor((2 * am.lv) / 5 + 2) * power * A) / D) / 50) + 2;
  let mod = roll * eff;
  if (crit) mod *= 1.5;
  if (!typeless && speciesOf(am).types.includes(move.type)) mod *= aAb === 'adaptable' ? 2 : 1.5;
  if (phys && am.st === 'brn' && aAb !== 'grit') mod *= 0.5;
  if (phys && dAb === 'thick_hide') mod *= 0.8;
  if (!typeless && dAb === 'magma_core' && move.type === 'frost') mod *= 0.5;
  if (!typeless && dAb === 'radiant' && move.type === 'shade') mod *= 0.5;
  return { dmg: Math.max(1, Math.floor(base * mod)), eff };
}

// ================================================================================================
// Capture & XP helpers (pure)
// ================================================================================================

export interface CaptureCtx { turnNo: number; night?: boolean; underground?: boolean }

/**
 * Catch value `a` (1..255) of throwing `capsule` at `target`:
 *   a = (3*max - 2*hp) * catchRate * capsuleMult * statusBonus / (3*max)
 * capsuleMult = rate x bonus when its condition holds (first_turn, dark, aqua_swarm). Omni = 255.
 * Returns 0 for a non-capsule item.
 */
export function captureValue(target: MonData, capsule: string, ctx: CaptureCtx): number {
  const def = ITEM_BY_KEY[capsule];
  if (!def || def.cat !== 'capsule') return 0;
  if (capsule === 'omni_capsule' || (def.rate ?? 1) >= 255) return 255;
  const sp = speciesOf(target);
  const max = maxHp(target);
  const hp = clamp(target.hp, 1, max);
  let mult = def.rate ?? 1;
  const bonus = def.bonus ?? 1;
  if (def.cond === 'first_turn' && ctx.turnNo <= 1) mult *= bonus;
  else if (def.cond === 'dark' && (ctx.night || ctx.underground)) mult *= bonus;
  else if (def.cond === 'aqua_swarm' && (sp.types.includes('aqua') || sp.types.includes('swarm'))) mult *= bonus;
  const st = target.st === 'slp' || target.st === 'frz' ? 2 : target.st ? 1.5 : 1;
  const a = ((3 * max - 2 * hp) * sp.catchRate * mult * st) / (3 * max);
  return clamp(a, 1, 255);
}

/** Probability that a catch value `a` succeeds (3 shake checks, b = 65536 / (255/a)^0.1875). */
export function captureProbability(a: number): number {
  if (a >= 255) return 1;
  if (a <= 0) return 0;
  const p = Math.pow(a / 255, 0.1875);
  return p * p * p;
}

/** XP each participant gets for defeating `foe` (split evenly between participants). */
export function xpForDefeat(foe: MonData, wasTrainer: boolean, participantCount: number): number {
  return Math.max(1, Math.floor(xpYield(foe, wasTrainer) / Math.max(1, participantCount)));
}

// ================================================================================================
// Battle
// ================================================================================================

export class Battle {
  readonly sides: [BattleSide, BattleSide];
  active: [number, number];
  turnNo = 0;
  over = false;
  winner: Side | -1 = -1;
  endReason?: EndReason;
  /** participants[foeIdx] = player party indexes that were active while that foe was active. */
  participants: Set<number>[];
  /** Set after a successful capture. */
  captured?: MonData;

  private readonly rng: Rng;
  private readonly opts: BattleOpts;
  private vols: [Vol, Vol];
  private ev: BattleEvent[] = [];
  private started = false;
  private said = false; // a failure reason was printed during the current status move

  constructor(a: SideInit, b: SideInit, opts: BattleOpts = {}) {
    this.opts = opts;
    this.rng = opts.rng ?? makeRng();
    const mk = (s: SideInit): BattleSide => ({
      name: s.name,
      party: s.party,
      isWild: !!s.isWild,
      ai: s.ai ?? (s.isWild ? 0 : 1),
      items: s.items,
      ace: aceOf(s.party),
      switches: 0,
      runTries: 0,
      megaRing: !!s.megaRing,
      megaUsed: false,
    });
    this.sides = [mk(a), mk(b)];
    const first = (p: MonData[]) => Math.max(0, p.findIndex((m) => m.hp > 0));
    this.active = [first(a.party), first(b.party)];
    this.vols = [freshVol(0), freshVol(0)];
    this.participants = b.party.map(() => new Set<number>());
  }

  // ---------------------------------------------------------------------------------------------
  // Queries
  // ---------------------------------------------------------------------------------------------

  /** The active mon of a side. */
  activeMon(s: Side): MonData {
    return this.sides[s].party[this.active[s]];
  }
  /** Copy of the active mon's stat stages. */
  stages(s: Side): Stages {
    return { ...this.vols[s].stages };
  }
  isConfused(s: Side): boolean {
    return this.vols[s].conf > 0;
  }
  isSeeded(s: Side): boolean {
    return this.vols[s].seeded;
  }
  /** Speed used for turn order (stages, paralysis, Swift, Regal Aura). */
  effectiveSpeed(s: Side): number {
    return monSpeed(this.activeMon(s), this.vols[s].stages);
  }

  /** True when the side's active mon fainted and it has a conscious replacement. */
  needsSwitch(s: Side): boolean {
    return !this.over && this.activeMon(s).hp <= 0 && this.bench(s).length > 0;
  }

  /** Can side `s` Mega Evolve its active mon this turn? */
  canMega(s: Side): boolean {
    const side = this.sides[s];
    const m = this.activeMon(s);
    return !this.over && side.megaRing && !side.megaUsed && !!m && m.hp > 0 && hasMega(m);
  }

  canRun(s: Side): boolean {
    const allowed = this.opts.canRun ?? this.sides[other(s)].isWild;
    return !this.over && allowed && !this.sides[s].isWild;
  }

  canCapture(s: Side): boolean {
    return (
      !this.over && this.opts.canCapture !== false && this.sides[other(s)].isWild && !this.sides[s].isWild &&
      this.activeMon(other(s)).hp > 0
    );
  }

  /** Can `item` (medicine/berry) be used on party member `target` of side `s` right now? */
  canUseItem(s: Side, item: string, target: number): boolean {
    const def = ITEM_BY_KEY[item];
    const side = this.sides[s];
    if (this.over || !def || (def.cat !== 'medicine' && def.cat !== 'berry')) return false;
    if (side.items && !((side.items[item] ?? 0) > 0)) return false;
    const m = side.party[target];
    if (!m) return false;
    if (def.revive) return m.hp <= 0;
    if (m.hp <= 0) return false;
    if (def.heal && m.hp < maxHp(m)) return true;
    if (def.cure && (m.st !== '' || (target === this.active[s] && this.vols[s].conf > 0))) return true;
    if (def.pp && m.mv.some((x) => x.pp < moveMaxPp(x.k))) return true;
    return false;
  }

  /** All legal actions for a side (item/capture actions only for items in its bag, if it has one). */
  legalActions(s: Side): Action[] {
    const out: Action[] = [];
    if (this.over) return out;
    if (this.needsSwitch(s)) {
      for (const to of this.bench(s)) out.push({ kind: 'switch', to });
      return out;
    }
    if (this.activeMon(s).hp <= 0) return out;
    const slots = this.usableSlots(s);
    if (slots.length) for (const slot of slots) out.push({ kind: 'move', slot });
    else out.push({ kind: 'move', slot: BASH_SLOT });
    for (const to of this.bench(s)) out.push({ kind: 'switch', to });
    const bag = this.sides[s].items;
    if (bag) {
      for (const item of Object.keys(bag)) {
        if (!(bag[item] > 0)) continue;
        const def = ITEM_BY_KEY[item];
        if (!def) continue;
        if (def.cat === 'capsule') {
          if (this.canCapture(s)) out.push({ kind: 'capture', capsule: item });
        } else {
          this.sides[s].party.forEach((_, i) => {
            if (this.canUseItem(s, item, i)) out.push({ kind: 'item', item, target: i });
          });
        }
      }
    }
    if (this.canRun(s)) out.push({ kind: 'run' });
    return out;
  }

  /** Min/max damage of one hit of `moveKey` from side `s` against the foe right now (no crit). */
  damageRange(s: Side, moveKey: string): { min: number; max: number; eff: number } {
    const bash = moveKey === BASH_MOVE.key;
    const move = bash ? BASH_MOVE : MOVE_BY_KEY[moveKey];
    if (!move || move.cat === 'status') return { min: 0, max: 0, eff: 1 };
    const t = other(s);
    if (!bash && ABSORB[abilityOf(this.activeMon(t))] === move.type) return { min: 0, max: 0, eff: 0 };
    const lo = computeDamage(this.fighter(s), this.fighter(t), move, 0.85, false, bash);
    const hi = computeDamage(this.fighter(s), this.fighter(t), move, 1, false, bash);
    return { min: lo.dmg, max: hi.dmg, eff: lo.eff };
  }

  /** XP awards for a fainted foe: each conscious participant gets an equal share. */
  xpAwards(foeIdx: number): { idx: number; xp: number }[] {
    const foe = this.sides[1].party[foeIdx];
    const set = this.participants[foeIdx];
    if (!foe || !set) return [];
    const idxs = [...set].filter((i) => (this.sides[0].party[i]?.hp ?? 0) > 0);
    if (!idxs.length) return [];
    const xp = xpForDefeat(foe, !this.sides[1].isWild, idxs.length);
    return idxs.map((idx) => ({ idx, xp }));
  }

  // ---------------------------------------------------------------------------------------------
  // Flow
  // ---------------------------------------------------------------------------------------------

  /** Opening events: appearance / send-outs and on-entry abilities. Idempotent. */
  start(): BattleEvent[] {
    this.ev = [];
    this.startInto();
    return this.ev;
  }

  /** Resolves one full turn. a0 = side 0's action, a1 = side 1's action. */
  turn(a0: Action, a1: Action): BattleEvent[] {
    this.ev = [];
    if (!this.started) this.startInto();
    if (this.over) return this.ev;
    // Defensive: replace fainted actives the caller forgot about.
    for (const s of SIDES) if (this.needsSwitch(s)) this.sendOut(s, this.chooseReplacement(s));
    if (this.checkEnd()) return this.ev;

    this.turnNo++;
    const acts: [Action, Action] = [this.sanitize(0, a0), this.sanitize(1, a1)];
    // Mega Evolution happens before anything else, faster mon first; the new Speed counts this turn.
    for (const s of this.speedOrder()) {
      const a = acts[s];
      if (a.kind === 'move' && a.mega && this.canMega(s)) this.doMega(s);
    }
    for (const s of SIDES) {
      const v = this.vols[s];
      v.moved = false;
      v.flinch = false;
      v.protecting = false;
      v.protTried = false;
    }
    for (const s of this.actionOrder(acts)) {
      if (this.over) break;
      if (this.activeMon(s).hp <= 0) continue;
      const a = acts[s];
      switch (a.kind) {
        case 'move': this.doMove(s, a.slot); break;
        case 'switch': this.doSwitch(s, a.to); break;
        case 'item': this.doItem(s, a.item, a.target); break;
        case 'capture': this.doCapture(s, a.capsule); break;
        case 'run': this.doRun(s); break;
      }
      this.vols[s].moved = true;
      this.checkFaints();
      this.checkEnd();
    }
    if (!this.over) this.endOfTurn();
    for (const s of SIDES) {
      const v = this.vols[s];
      if (!v.protTried) v.protChain = 0;
      v.protecting = false;
      v.flinch = false;
    }
    return this.ev;
  }

  /** Sends in a replacement after a faint (use chooseReplacement() for AI sides). */
  forceSwitch(s: Side, to: number): BattleEvent[] {
    this.ev = [];
    if (!this.needsSwitch(s)) return this.ev;
    if (!this.bench(s).includes(to)) to = this.chooseReplacement(s);
    if (to >= 0) this.sendOut(s, to);
    return this.ev;
  }

  /** Ends the battle: side `s` gives up (e.g. the player walked away or logged out). */
  forfeit(s: Side): BattleEvent[] {
    this.ev = [];
    if (this.over) return this.ev;
    this.msg(`${this.sides[s].name} forfeited the battle!`);
    this.finish(other(s), 'forfeit');
    return this.ev;
  }

  // ---------------------------------------------------------------------------------------------
  // AI
  // ---------------------------------------------------------------------------------------------

  /**
   * Picks an action for side `s` using its AI level:
   *  0 random move.
   *  1 greedy: highest expected damage x accuracy.
   *  2 smart: KO / accuracy / recoil aware move scores, type matchups, status & boost moves when
   *    useful, healing moves, healing/cure items at low HP, switches out of hopeless matchups
   *    (1v1 "KO race" estimate, including the free hit taken when switching in).
   *  3 champion: 2 + speed/KO-race prediction (priority moves when outsped and threatened, no
   *    set-up when about to faint, heals only when it buys a hit and cannot just finish the foe),
   *    less randomness, and keeps its ace (strongest mon) for last.
   * Wild sides never use items or switch.
   */
  chooseAI(s: Side): Action {
    const a = this.chooseAIBase(s);
    if (a.kind === 'move' && this.canMega(s)) return { ...a, mega: true };
    return a;
  }

  private chooseAIBase(s: Side): Action {
    if (this.over) return { kind: 'move', slot: BASH_SLOT };
    if (this.needsSwitch(s)) return { kind: 'switch', to: this.chooseReplacement(s) };
    const lvl = this.sides[s].ai;
    const slots = this.usableSlots(s);
    if (!slots.length) return { kind: 'move', slot: BASH_SLOT };
    if (lvl <= 0) return { kind: 'move', slot: pick(this.rng, slots) };
    if (lvl === 1) return { kind: 'move', slot: this.greedySlot(s, slots) };
    return this.aiItem(s, lvl) ?? this.aiSwitch(s, lvl) ?? { kind: 'move', slot: this.smartSlot(s, slots, lvl) };
  }

  /** Party index an AI would send in next (-1 if none). Level 3 keeps its ace for last. */
  chooseReplacement(s: Side): number {
    const bench = this.bench(s);
    if (!bench.length) return -1;
    const side = this.sides[s];
    let cands = bench;
    if (side.ai >= 3 && bench.length > 1) {
      const noAce = bench.filter((i) => i !== side.ace);
      if (noAce.length) cands = noAce;
    }
    if (side.ai < 2 || side.isWild || this.activeMon(other(s)).hp <= 0) return cands[0];
    let best = cands[0], bestScore = -Infinity;
    for (const i of cands) {
      const sc = this.raceFor(s, i, false) + this.matchup(s, i);
      if (sc > bestScore) {
        bestScore = sc;
        best = i;
      }
    }
    return best;
  }

  // ================================================================================================
  // Internals
  // ================================================================================================

  private emit(e: BattleEvent): void {
    this.ev.push(e);
  }
  private msg(text: string): void {
    this.ev.push({ t: 'msg', text });
  }
  private ab(s: Side): string {
    return abilityOf(this.activeMon(s));
  }
  private abilityPop(s: Side): void {
    const key = this.ab(s);
    this.emit({ t: 'ability', side: s, ability: key, name: abilityName(key) });
  }
  private label(s: Side): string {
    const n = displayName(this.activeMon(s));
    if (s === 0) return n;
    return (this.sides[1].isWild ? 'Wild ' : 'Foe ') + n;
  }
  private fighter(s: Side): Fighter {
    return { mon: this.activeMon(s), stages: this.vols[s].stages, kindled: this.vols[s].kindled };
  }
  /** Conscious, non-active party indexes. */
  private bench(s: Side): number[] {
    const out: number[] = [];
    this.sides[s].party.forEach((m, i) => {
      if (i !== this.active[s] && m.hp > 0) out.push(i);
    });
    return out;
  }
  private hasConscious(s: Side): boolean {
    return this.sides[s].party.some((m) => m.hp > 0);
  }
  private usableSlots(s: Side): number[] {
    const out: number[] = [];
    this.activeMon(s).mv.forEach((m, i) => {
      if (m.pp > 0 && MOVE_BY_KEY[m.k]) out.push(i);
    });
    return out;
  }
  private moveFor(s: Side, slot: number): Move {
    const mv = this.activeMon(s).mv[slot];
    return (mv && MOVE_BY_KEY[mv.k]) || BASH_MOVE;
  }

  private startInto(): void {
    if (this.started) return;
    this.started = true;
    if (this.checkEnd()) return;
    const foe = this.sides[1];
    if (foe.isWild) this.msg(`A wild ${displayName(this.activeMon(1))} appeared!`);
    else this.msg(`${foe.name} wants to battle!`);
    this.emit({ t: 'send', side: 1, idx: this.active[1] });
    if (!foe.isWild) this.msg(`${foe.name} sent out ${displayName(this.activeMon(1))}!`);
    this.emit({ t: 'send', side: 0, idx: this.active[0] });
    this.msg(`Go! ${displayName(this.activeMon(0))}!`);
    this.noteParticipants();
    for (const s of this.speedOrder()) this.onEntry(s);
  }

  private sanitize(s: Side, a: Action | undefined): Action {
    const slots = this.usableSlots(s);
    const fallback = (): Action => ({ kind: 'move', slot: slots.length ? this.greedySlot(s, slots) : BASH_SLOT });
    if (!a || typeof a !== 'object') return fallback();
    switch (a.kind) {
      case 'move':
        if (!slots.length) return { kind: 'move', slot: BASH_SLOT };
        return slots.includes(a.slot) ? a : fallback();
      case 'switch':
        return this.bench(s).includes(a.to) ? a : fallback();
      case 'item':
        return this.canUseItem(s, a.item, a.target) ? a : fallback();
      case 'capture': {
        const bag = this.sides[s].items;
        const ok = this.canCapture(s) && ITEM_BY_KEY[a.capsule]?.cat === 'capsule' && (!bag || (bag[a.capsule] ?? 0) > 0);
        return ok ? a : fallback();
      }
      case 'run':
        return this.canRun(s) ? a : fallback();
    }
    return fallback();
  }

  private doMega(s: Side): void {
    const side = this.sides[s];
    const m = this.activeMon(s);
    const sp = SPECIES_BY_KEY[m.sp];
    if (!sp?.mega) return;
    const oldMax = maxHp(m);
    m.fm = 1;
    side.megaUsed = true;
    const newMax = maxHp(m);
    if (m.hp > 0) m.hp = Math.max(1, Math.min(newMax, m.hp + (newMax - oldMax)));
    this.emit({ t: 'mega', side: s, idx: this.active[s], species: m.sp, name: sp.mega.name, form: sp.mega.form });
    const what = sp.mega.form === 'shadow' ? 'was swallowed by darkness and became' : 'Mega Evolved into';
    this.msg(`${displayName(m)} ${what} ${sp.mega.name}!`);
  }

  private speedOrder(): Side[] {
    const s0 = this.effectiveSpeed(0), s1 = this.effectiveSpeed(1);
    if (s0 !== s1) return s0 > s1 ? [0, 1] : [1, 0];
    return this.rng() < 0.5 ? [0, 1] : [1, 0];
  }

  private actionOrder(acts: [Action, Action]): Side[] {
    const prio = (s: Side): number => {
      const a = acts[s];
      if (a.kind === 'run') return 12;
      if (a.kind === 'move') return a.slot < 0 ? 0 : this.moveFor(s, a.slot).prio;
      return 10; // switch / item / capture
    };
    const p0 = prio(0), p1 = prio(1);
    if (p0 !== p1) return p0 > p1 ? [0, 1] : [1, 0];
    return this.speedOrder();
  }

  private finish(w: Side | -1, reason: EndReason): void {
    this.over = true;
    this.winner = w;
    this.endReason = reason;
    this.emit({ t: 'end', winner: w, reason });
  }

  private checkEnd(): boolean {
    if (this.over) return true;
    const a0 = this.hasConscious(0), a1 = this.hasConscious(1);
    if (a0 && a1) return false;
    const w: Side | -1 = a0 ? 0 : a1 ? 1 : -1;
    if (w === -1) this.msg('Both sides are out of DBMon!');
    else if (w === 1) this.msg(`${this.sides[0].name} has no DBMon left to battle!`);
    else if (!this.sides[1].isWild) this.msg(`${this.sides[1].name} was defeated!`);
    this.finish(w, 'faint');
    return true;
  }

  private checkFaints(): void {
    for (const s of SIDES) {
      const m = this.activeMon(s), v = this.vols[s];
      if (m.hp <= 0 && !v.down) {
        v.down = true;
        m.hp = 0;
        m.st = '';
        m.sc = 0;
        this.emit({ t: 'faint', side: s, idx: this.active[s] });
        this.msg(`${this.label(s)} fainted!`);
      }
    }
  }

  private noteParticipants(): void {
    if (this.activeMon(0).hp > 0 && this.activeMon(1).hp > 0) this.participants[this.active[1]]?.add(this.active[0]);
  }

  private sendOut(s: Side, idx: number): void {
    if (idx < 0) return;
    this.active[s] = idx;
    this.vols[s] = freshVol(this.turnNo);
    this.emit({ t: 'send', side: s, idx });
    const name = displayName(this.activeMon(s));
    this.msg(s === 0 ? `Go! ${name}!` : this.sides[1].isWild ? `A wild ${name} appeared!` : `${this.sides[1].name} sent out ${name}!`);
    this.noteParticipants();
    this.onEntry(s);
  }

  private doSwitch(s: Side, to: number): void {
    const from = this.active[s];
    const oldName = displayName(this.activeMon(s));
    this.msg(s === 0 ? `Come back, ${oldName}!` : `${this.sides[s].name} withdrew ${oldName}!`);
    this.active[s] = to;
    this.vols[s] = freshVol(this.turnNo);
    this.sides[s].switches++;
    this.emit({ t: 'switch', side: s, from, to });
    const name = displayName(this.activeMon(s));
    this.msg(s === 0 ? `Go! ${name}!` : `${this.sides[s].name} sent out ${name}!`);
    this.noteParticipants();
    this.onEntry(s);
  }

  /** On-entry abilities (Menace / Dread). */
  private onEntry(s: Side): void {
    const ab = this.ab(s);
    if (ab !== 'menace' && ab !== 'dread') return;
    const t = other(s);
    if (this.activeMon(s).hp <= 0 || this.activeMon(t).hp <= 0) return;
    this.abilityPop(s);
    this.changeStat(t, ab === 'menace' ? 'atk' : 'sat', -1, true);
  }

  // ---------------------------------------------------------------------------------------------
  // Moves
  // ---------------------------------------------------------------------------------------------

  /** Sleep / freeze / flinch / confusion / paralysis checks before moving. */
  private canAct(s: Side, move: Move): boolean {
    const m = this.activeMon(s), v = this.vols[s], L = this.label(s);
    if (m.st === 'slp') {
      if ((m.sc ?? 0) > 0) {
        m.sc = (m.sc ?? 1) - 1;
        this.msg(`${L} is fast asleep.`);
        return false;
      }
      m.st = '';
      m.sc = 0;
      this.emit({ t: 'cure', side: s });
      this.msg(`${L} woke up!`);
    }
    if (m.st === 'frz') {
      if ((move.type === 'flame' && move.cat !== 'status') || this.rng() < 0.2) {
        m.st = '';
        this.emit({ t: 'cure', side: s });
        this.msg(`${L} thawed out!`);
      } else {
        this.msg(`${L} is frozen solid!`);
        return false;
      }
    }
    if (v.flinch) {
      this.emit({ t: 'flinch', side: s });
      this.msg(`${L} flinched and couldn't move!`);
      return false;
    }
    if (v.conf > 0) {
      v.conf--;
      if (v.conf === 0) this.msg(`${L} snapped out of its confusion!`);
      else {
        this.msg(`${L} is confused!`);
        if (this.rng() < 1 / 3) {
          const roll = (85 + Math.floor(this.rng() * 16)) / 100;
          const { dmg } = computeDamage(this.fighter(s), this.fighter(s), CONFUSION_HIT, roll, false, true);
          this.msg('It hurt itself in its confusion!');
          this.hurt(s, dmg, 'confusion');
          return false;
        }
      }
    }
    if (m.st === 'par' && this.rng() < 0.25) {
      this.msg(`${L} is paralyzed! It can't move!`);
      return false;
    }
    return true;
  }

  private doMove(s: Side, slot: number): void {
    const user = this.activeMon(s);
    const t = other(s);
    const bash = slot < 0 || !user.mv[slot] || !MOVE_BY_KEY[user.mv[slot].k] || user.mv[slot].pp <= 0;
    const move = bash ? BASH_MOVE : MOVE_BY_KEY[user.mv[slot].k];
    if (!this.canAct(s, move)) return;
    const foeTargeted = targetsFoe(move);
    const target = this.activeMon(t);
    if (foeTargeted && target.hp <= 0) {
      this.msg(`${this.label(s)} has no target!`);
      return;
    }
    if (bash) this.msg(`${this.label(s)} has no PP left!`);
    else user.mv[slot].pp = Math.max(0, user.mv[slot].pp - 1);
    this.emit({ t: 'move', side: s, move: move.key, name: move.name, type: move.type, fx: move.fx, cat: move.cat });
    this.msg(`${this.label(s)} used ${move.name}!`);

    if (fx(move, 'protect')) {
      this.doProtect(s);
      return;
    }
    if (foeTargeted) {
      if (this.vols[t].protecting) {
        this.emit({ t: 'protect', side: t, blocked: true });
        this.msg(`${this.label(t)} protected itself!`);
        return;
      }
      if (!bash) {
        const types = speciesOf(target).types;
        if (typeEffect(move.type, types) === 0 || (fx(move, 'leech') && types.includes('leaf'))) {
          this.emit({ t: 'immune', side: t });
          this.msg(`It doesn't affect ${this.label(t)}...`);
          return;
        }
        if (this.tryAbsorb(t, move)) return;
      }
      if (!this.accuracyRoll(s, t, move)) {
        this.emit({ t: 'miss', side: t });
        this.msg(`${this.label(s)}'s attack missed!`);
        return;
      }
    }
    if (move.cat === 'status') this.statusMove(s, t, move);
    else this.damagingMove(s, t, move, bash);
  }

  private accuracyRoll(s: Side, t: Side, move: Move): boolean {
    return this.rng() < this.hitChance(s, t, move);
  }

  /** Probability (0..1) that `move` from s hits t. */
  private hitChance(s: Side, t: Side, move: Move): number {
    if (move.acc <= 0 || fx(move, 'never_miss')) return 1;
    const stage = clamp(this.vols[s].stages.acc - this.vols[t].stages.eva, -6, 6);
    let acc = move.acc * accMult(stage);
    if (this.ab(s) === 'keen_eye') acc *= 1.1;
    return Math.min(1, acc / 100);
  }

  private rollCrit(s: Side, t: Side, move: Move): boolean {
    if (this.ab(t) === 'shell_guard') return false;
    let p = fx(move, 'crit') ? 1 / 8 : 1 / 24;
    if (this.ab(s) === 'lucky_star') p *= 2;
    if (this.bonded(s)) p *= 1.5;
    return this.rng() < p;
  }

  /** True when side `s` is the player's side, bond perks are on and its active mon is close to its trainer. */
  private bonded(s: Side): boolean {
    return s === 0 && !!this.opts.bond && (this.activeMon(0).fr | 0) >= BOND_FR;
  }

  private rollHits(move: Move): number {
    const m = fx(move, 'multi');
    if (!m) return 1;
    const lo = m.min ?? 2, hi = m.max ?? 5;
    if (lo === 2 && hi === 5) {
      const r = this.rng();
      return r < 0.35 ? 2 : r < 0.7 ? 3 : r < 0.85 ? 4 : 5;
    }
    return randInt(this.rng, lo, hi);
  }

  /** Secondary-effect roll; Serene doubles chances below 100%. */
  private rollChance(s: Side, chance: number | undefined): boolean {
    let c = chance ?? 100;
    if (c >= 100) return true;
    if (this.ab(s) === 'serene') c = Math.min(100, c * 2);
    return this.rng() * 100 < c;
  }

  private damagingMove(s: Side, t: Side, move: Move, bash: boolean): void {
    const user = this.activeMon(s), target = this.activeMon(t);
    const fixed = !!fx(move, 'fixed');
    const tAb = this.ab(t);
    const hits = bash ? 1 : this.rollHits(move);
    let total = 0, landed = 0, eff = 1;
    for (let i = 0; i < hits && target.hp > 0 && user.hp > 0; i++) {
      const crit = !fixed && !bash && this.rollCrit(s, t, move);
      const roll = (85 + Math.floor(this.rng() * 16)) / 100;
      const r = computeDamage(this.fighter(s), this.fighter(t), move, roll, crit, bash);
      eff = r.eff;
      const tMax = maxHp(target);
      let d = Math.min(r.dmg, target.hp);
      let endured = false;
      if (tAb === 'steadfast' && target.hp === tMax && tMax > 1 && d >= target.hp) {
        d = target.hp - 1;
        endured = true;
      }
      let bondHold = false;
      if (!endured && d >= target.hp && target.hp > 1 && this.bonded(t) && this.rng() < 0.18) {
        d = target.hp - 1;
        bondHold = true;
      }
      total += this.hurt(t, d, 'move', eff, crit);
      landed++;
      if (crit) this.msg('A critical hit!');
      if (endured) {
        this.abilityPop(t);
        this.msg(`${this.label(t)} endured the hit!`);
      }
      if (bondHold) this.msg(`${this.label(t)} toughed it out so you wouldn't be sad!`);
      if (move.contact && user.hp > 0) this.contactAbility(s, t);
    }
    if (hits > 1) this.msg(`Hit ${landed} time${landed === 1 ? '' : 's'}!`);
    if (!fixed && !bash) {
      if (eff > 1) this.msg("It's super effective!");
      else if (eff < 1) this.msg("It's not very effective...");
    }
    if (user.hp > 0 && total > 0) {
      const dr = fx(move, 'drain');
      if (dr && this.healSide(s, Math.max(1, Math.floor(total * (dr.ratio ?? 0.5)))) > 0) {
        this.msg(`${this.label(t)} had its energy drained!`);
      }
      const rc = fx(move, 'recoil');
      if (rc && this.ab(s) !== 'rock_head') {
        this.hurt(s, Math.max(1, Math.floor(total * (rc.ratio ?? 0.25))), 'recoil');
        this.msg(`${this.label(s)} is damaged by recoil!`);
      }
    }
    if (bash && user.hp > 0) {
      this.hurt(s, Math.max(1, Math.floor(maxHp(user) / 4)), 'recoil');
      this.msg(`${this.label(s)} is damaged by recoil!`);
    }
    if (!bash && total > 0 && target.hp > 0 && target.st === 'frz' && move.type === 'flame') {
      target.st = '';
      this.emit({ t: 'cure', side: t });
      this.msg(`${this.label(t)} thawed out!`);
    }
    if (landed > 0 && !bash) this.secondaryEffects(s, t, move);
    if (target.hp <= 0 && user.hp > 0 && this.ab(s) === 'bloodlust') {
      this.abilityPop(s);
      this.changeStat(s, 'atk', 1, false);
    }
  }

  private secondaryEffects(s: Side, t: Side, move: Move): void {
    const user = this.activeMon(s), target = this.activeMon(t);
    for (const e of move.effects) {
      const st = EFFECT_STATUS[e.e];
      if (st) {
        if (target.hp > 0 && this.rollChance(s, e.chance)) this.inflict(t, st, false);
      } else if (e.e === 'confuse') {
        if (target.hp > 0 && this.rollChance(s, e.chance)) this.confuse(t, false);
      } else if (e.e === 'flinch') {
        if (target.hp > 0 && !this.vols[t].moved && this.rollChance(s, e.chance)) this.vols[t].flinch = true;
      } else if (e.e === 'stat' && e.stats) {
        if (!this.rollChance(s, e.chance)) continue;
        if (e.target === 'foe') {
          if (target.hp > 0) this.changeStats(t, e.stats, true);
        } else if (user.hp > 0) this.changeStats(s, e.stats, false);
      } else if (e.e === 'leech') {
        if (target.hp > 0) this.seed(t, false);
      }
    }
  }

  private statusMove(s: Side, t: Side, move: Move): void {
    const user = this.activeMon(s);
    let did = false;
    this.said = false;
    for (const e of move.effects) {
      const st = EFFECT_STATUS[e.e];
      if (st) {
        if (this.rollChance(s, e.chance)) did = this.inflict(t, st, true) || did;
        continue;
      }
      switch (e.e) {
        case 'heal': {
          const a = this.healSide(s, Math.max(1, Math.floor(maxHp(user) * (e.ratio ?? 0.5))));
          if (a > 0) {
            this.msg(`${this.label(s)} regained health!`);
            did = true;
          }
          break;
        }
        case 'rest':
          did = this.doRest(s) || did;
          break;
        case 'cure':
          if (user.st !== '') {
            this.cureSide(s);
            did = true;
          }
          break;
        case 'stat':
          if (!e.stats || !this.rollChance(s, e.chance)) break;
          did = true;
          if (e.target === 'foe') this.changeStats(t, e.stats, true);
          else this.changeStats(s, e.stats, false);
          break;
        case 'confuse':
          if (this.rollChance(s, e.chance)) did = this.confuse(t, true) || did;
          break;
        case 'leech':
          did = this.seed(t, true) || did;
          break;
        default:
          break;
      }
    }
    if (!did && !this.said) this.msg('But it failed!');
  }

  private doProtect(s: Side): void {
    const v = this.vols[s];
    v.protTried = true;
    // Fails when moving last, and with 1/3^n odds when chained.
    if (!this.vols[other(s)].moved && this.rng() < 1 / Math.pow(3, v.protChain)) {
      v.protecting = true;
      v.protChain++;
      this.emit({ t: 'protect', side: s, blocked: false });
      this.msg(`${this.label(s)} braced itself!`);
    } else {
      v.protChain = 0;
      this.msg('But it failed!');
    }
  }

  private doRest(s: Side): boolean {
    const m = this.activeMon(s);
    const max = maxHp(m);
    if (m.hp >= max) return false;
    if (this.ab(s) === 'insomniac') {
      this.abilityPop(s);
      this.msg(`${this.label(s)} can't fall asleep!`);
      this.said = true;
      return false;
    }
    m.st = 'slp';
    m.sc = this.sleepTurns(s, 2);
    this.emit({ t: 'status', side: s, st: 'slp' });
    this.msg(`${this.label(s)} slept and became healthy!`);
    this.healSide(s, max);
    return true;
  }

  // ---------------------------------------------------------------------------------------------
  // Effects
  // ---------------------------------------------------------------------------------------------

  private hurt(s: Side, amount: number, src: DamageSource, eff = 1, crit = false): number {
    const m = this.activeMon(s);
    const d = Math.max(0, Math.min(m.hp, Math.floor(amount)));
    m.hp -= d;
    this.emit({ t: 'damage', side: s, amount: d, hp: m.hp, max: maxHp(m), eff, crit, src });
    return d;
  }

  private healSide(s: Side, amount: number): number {
    const m = this.activeMon(s);
    if (m.hp <= 0) return 0;
    const max = maxHp(m);
    const a = Math.max(0, Math.min(max - m.hp, Math.floor(amount)));
    if (a <= 0) return 0;
    m.hp += a;
    this.emit({ t: 'heal', side: s, amount: a, hp: m.hp, max });
    return a;
  }

  private cureSide(s: Side): void {
    const m = this.activeMon(s);
    const was = m.st;
    m.st = '';
    m.sc = 0;
    this.emit({ t: 'cure', side: s });
    this.msg(`${this.label(s)} is no longer ${was ? STATUS_ADJ[was] : 'afflicted'}!`);
  }

  private sleepTurns(s: Side, n: number): number {
    return this.ab(s) === 'early_riser' ? Math.ceil(n / 2) : n;
  }

  /** Why `st` can't be applied to side t's active mon: '' (it can), 'has', 'type' or an ability key. */
  private statusBlock(t: Side, st: Exclude<Status, ''>): string {
    const m = this.activeMon(t);
    if (m.st !== '') return 'has';
    const types = speciesOf(m).types;
    const ab = this.ab(t);
    if (st === 'brn' && types.includes('flame')) return 'type';
    if (st === 'frz' && types.includes('frost')) return 'type';
    if ((st === 'psn' || st === 'tox') && (types.includes('toxic') || types.includes('metal'))) return 'type';
    if (st === 'par' && types.includes('volt')) return 'type';
    if (st === 'par' && ab === 'limber') return ab;
    if (st === 'slp' && ab === 'insomniac') return ab;
    if ((st === 'psn' || st === 'tox') && ab === 'pure_body') return ab;
    if (st === 'frz' && ab === 'magma_core') return ab;
    return '';
  }

  /** Applies a status. With `announce`, failures print a reason (status moves). */
  private inflict(t: Side, st: Exclude<Status, ''>, announce: boolean): boolean {
    const m = this.activeMon(t);
    if (m.hp <= 0) return false;
    const L = this.label(t);
    const block = this.statusBlock(t, st);
    if (block) {
      if (announce) {
        this.said = true;
        if (block === 'has') this.msg(m.st === st ? `${L} is already ${STATUS_ADJ[st]}!` : 'But it failed!');
        else if (block === 'type') this.msg(`It doesn't affect ${L}...`);
        else {
          this.abilityPop(t);
          this.msg(`${L}'s ${abilityName(block)} prevents it!`);
        }
      }
      return false;
    }
    m.st = st;
    if (st === 'slp') m.sc = this.sleepTurns(t, randInt(this.rng, 1, 3));
    if (st === 'tox') this.vols[t].tox = 1;
    this.emit({ t: 'status', side: t, st });
    this.msg(`${L} ${STATUS_GAIN[st]}`);
    return true;
  }

  private confuse(t: Side, announce: boolean): boolean {
    const v = this.vols[t];
    if (this.activeMon(t).hp <= 0) return false;
    if (v.conf > 0) {
      if (announce) {
        this.said = true;
        this.msg(`${this.label(t)} is already confused!`);
      }
      return false;
    }
    v.conf = randInt(this.rng, 3, 5); // 2-4 confused turns, then it snaps out
    this.emit({ t: 'confused', side: t });
    this.msg(`${this.label(t)} became confused!`);
    return true;
  }

  private seed(t: Side, announce: boolean): boolean {
    const v = this.vols[t];
    if (v.seeded || this.activeMon(t).hp <= 0) {
      if (announce && v.seeded) {
        this.said = true;
        this.msg(`${this.label(t)} is already seeded!`);
      }
      return false;
    }
    v.seeded = true;
    this.msg(`${this.label(t)} was seeded!`);
    return true;
  }

  private changeStats(s: Side, stats: NonNullable<MoveEffect['stats']>, byFoe: boolean): void {
    for (const k of Object.keys(stats) as BStat[]) {
      const d = stats[k] ?? 0;
      if (d) this.changeStat(s, k, d, byFoe);
    }
  }

  /** Changes one stage; byFoe drops can be blocked by Iron Will / Keen Eye. Returns applied delta. */
  private changeStat(s: Side, stat: BStat, delta: number, byFoe: boolean): number {
    const m = this.activeMon(s);
    if (m.hp <= 0 || !delta) return 0;
    const ab = this.ab(s);
    const L = this.label(s);
    if (delta < 0 && byFoe && (ab === 'iron_will' || (ab === 'keen_eye' && stat === 'acc'))) {
      this.abilityPop(s);
      this.msg(`${L}'s ${abilityName(ab)} prevents its ${STAT_NAME[stat]} from dropping!`);
      return 0;
    }
    const v = this.vols[s];
    const cur = v.stages[stat];
    const next = clamp(cur + delta, -6, 6);
    const d = next - cur;
    v.stages[stat] = next;
    this.emit({ t: 'stat', side: s, stat, delta: d });
    const nm = `${L}'s ${STAT_NAME[stat]}`;
    if (d === 0) this.msg(`${nm} won't go any ${delta > 0 ? 'higher' : 'lower'}!`);
    else if (d > 0) this.msg(`${nm} ${d === 1 ? 'rose' : d === 2 ? 'rose sharply' : 'rose drastically'}!`);
    else this.msg(`${nm} ${d === -1 ? 'fell' : d === -2 ? 'harshly fell' : 'severely fell'}!`);
    return d;
  }

  /** Absorbing abilities (Hover, Sponge, Kindle, Conductor, Sap Eater, Wind Rider). */
  private tryAbsorb(t: Side, move: Move): boolean {
    const ab = this.ab(t);
    if (ABSORB[ab] !== move.type) return false;
    const L = this.label(t);
    this.abilityPop(t);
    switch (ab) {
      case 'hover':
        this.emit({ t: 'immune', side: t });
        this.msg(`${L} floats above the attack!`);
        break;
      case 'sponge':
      case 'conductor': {
        const a = this.healSide(t, Math.max(1, Math.floor(maxHp(this.activeMon(t)) / 4)));
        this.msg(a > 0 ? `${L} absorbed the attack and restored HP!` : `${L} absorbed the attack!`);
        break;
      }
      case 'kindle':
        this.vols[t].kindled = true;
        this.msg(`${L} absorbed the flames! Its Flame moves grew stronger!`);
        break;
      default: // sap_eater, wind_rider
        this.msg(`${L} absorbed the attack!`);
        this.changeStat(t, 'atk', 1, false);
    }
    return true;
  }

  /** Coat abilities of the holder react to the attacker's contact move (30%). */
  private contactAbility(att: Side, holder: Side): void {
    const effect = COAT[this.ab(holder)];
    if (!effect || this.activeMon(att).hp <= 0) return;
    if (this.rng() >= 0.3) return;
    if (effect === 'spd') {
      this.abilityPop(holder);
      this.changeStat(att, 'spd', -1, true);
      return;
    }
    if (this.statusBlock(att, effect)) return;
    this.abilityPop(holder);
    this.inflict(att, effect, false);
  }

  // ---------------------------------------------------------------------------------------------
  // End of turn
  // ---------------------------------------------------------------------------------------------

  private endOfTurn(): void {
    for (const s of this.speedOrder()) {
      if (this.over) return;
      const m = this.activeMon(s);
      if (m.hp <= 0) continue;
      const v = this.vols[s];
      const max = maxHp(m);
      const L = this.label(s);
      if (m.st && m.st !== 'frz' && m.st !== 'slp' && this.bonded(s) && this.rng() < 0.2) {
        const what = m.st === 'brn' ? 'burn' : m.st === 'par' ? 'paralysis' : 'poison';
        m.st = '';
        this.msg(`${L} shook off its ${what} so you wouldn't worry!`);
        this.emit({ t: 'cure', side: s });
      }
      if (m.st === 'brn') {
        this.msg(`${L} is hurt by its burn!`);
        this.hurt(s, Math.max(1, Math.floor(max / 16)), 'brn');
      } else if (m.st === 'psn') {
        this.msg(`${L} is hurt by poison!`);
        this.hurt(s, Math.max(1, Math.floor(max / 8)), 'psn');
      } else if (m.st === 'tox') {
        this.msg(`${L} is hurt by poison!`);
        this.hurt(s, Math.max(1, Math.floor((max * v.tox) / 16)), 'tox');
        v.tox = Math.min(15, v.tox + 1);
      }
      if (m.hp > 0 && v.seeded) {
        const t = other(s);
        this.msg(`${L}'s health is sapped by the seed!`);
        const d = this.hurt(s, Math.max(1, Math.floor(max / 8)), 'leech');
        if (this.activeMon(t).hp > 0) this.healSide(t, d);
      }
      if (m.hp > 0 && this.ab(s) === 'regrowth' && m.hp < max) {
        this.abilityPop(s);
        this.healSide(s, Math.max(1, Math.floor(max / 16)));
        this.msg(`${L} restored a little HP!`);
      }
      if (m.hp > 0 && m.st !== '' && this.ab(s) === 'aurora_veil' && this.rng() < 0.3) {
        this.abilityPop(s);
        this.cureSide(s);
      }
      this.checkFaints();
      this.checkEnd();
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Items, capture, run
  // ---------------------------------------------------------------------------------------------

  private doItem(s: Side, item: string, target: number): void {
    const side = this.sides[s];
    const def = ITEM_BY_KEY[item];
    if (!def || !this.canUseItem(s, item, target)) {
      this.msg("It won't have any effect.");
      return;
    }
    if (side.items) side.items[item] = (side.items[item] ?? 0) - 1;
    const m = side.party[target];
    const isActive = target === this.active[s];
    const name = displayName(m);
    const max = maxHp(m);
    this.emit({ t: 'item', side: s, item, target });
    this.msg(`${side.name} used ${def.name}${isActive ? '' : ` on ${name}`}!`);
    if (def.revive) {
      m.hp = Math.max(1, Math.floor(max * def.revive));
      m.st = '';
      m.sc = 0;
      this.msg(`${name} was revived!`);
    } else {
      if (def.heal && m.hp < max) {
        const a = Math.min(def.heal, max - m.hp);
        m.hp += a;
        if (isActive) this.emit({ t: 'heal', side: s, amount: a, hp: m.hp, max });
        this.msg(`${name} recovered ${a} HP!`);
      }
      if (def.cure) {
        const had = m.st !== '' || (isActive && this.vols[s].conf > 0);
        if (m.st !== '') {
          m.st = '';
          m.sc = 0;
          if (isActive) this.emit({ t: 'cure', side: s });
        }
        if (isActive) this.vols[s].conf = 0;
        if (had) this.msg(`${name} was cured!`);
      }
      if (def.pp) {
        for (const mv of m.mv) mv.pp = Math.min(moveMaxPp(mv.k), mv.pp + def.pp);
        this.msg(`${name}'s PP was restored!`);
      }
    }
    if (def.friend) m.fr = Math.min(255, (m.fr | 0) + def.friend);
  }

  private doCapture(s: Side, capsule: string): void {
    const t = other(s);
    const def = ITEM_BY_KEY[capsule];
    const bag = this.sides[s].items;
    if (!def || def.cat !== 'capsule' || !this.canCapture(s) || (bag && !((bag[capsule] ?? 0) > 0))) {
      this.msg("It can't be used now.");
      return;
    }
    if (bag) bag[capsule] = (bag[capsule] ?? 0) - 1;
    const target = this.activeMon(t);
    this.msg(`${this.sides[s].name} threw ${def.name.match(/^[AEIOU]/) ? 'an' : 'a'} ${def.name}!`);
    const a = captureValue(target, capsule, { turnNo: this.turnNo, night: this.opts.night, underground: this.opts.underground });
    let shakes = 0;
    if (a >= 255) shakes = 3;
    else {
      const b = 65536 / Math.pow(255 / a, 0.1875);
      while (shakes < 3 && Math.floor(this.rng() * 65536) < b) shakes++;
    }
    const success = shakes === 3;
    this.emit({ t: 'capture', side: s, shakes, success });
    if (success) {
      target.cap = capsule;
      if (def.cond === 'heal') healFull(target);
      this.captured = target;
      this.msg(`Gotcha! ${displayName(target)} was caught!`);
      this.finish(s, 'capture');
    } else {
      this.msg(['It burst out right away!', 'It wriggled free!', 'So close! It broke out at the last moment!'][Math.min(2, shakes)]);
    }
  }

  private doRun(s: Side): void {
    const t = other(s);
    const side = this.sides[s];
    side.runTries++;
    const mine = this.effectiveSpeed(s), theirs = this.effectiveSpeed(t);
    let ok = mine >= theirs || this.activeMon(t).hp <= 0;
    if (!ok) {
      const f = Math.floor((mine * 128) / Math.max(1, theirs)) + 30 * side.runTries;
      ok = this.rng() * 256 < f;
    }
    this.emit({ t: 'run', side: s, success: ok });
    if (ok) {
      this.msg('Got away safely!');
      this.finish(-1, 'run');
    } else this.msg("Couldn't get away!");
  }

  // ---------------------------------------------------------------------------------------------
  // AI internals
  // ---------------------------------------------------------------------------------------------

  /** Expected (average, non-crit) damage of a move including multi-hit, 0 if absorbed/immune. */
  private expDamage(att: Fighter, def: Fighter, move: Move): number {
    const bash = move === BASH_MOVE;
    if (!bash && ABSORB[abilityOf(def.mon)] === move.type) return 0;
    return computeDamage(att, def, move, 0.925, false, bash).dmg * avgHits(move);
  }

  /** Best expected damage (x accuracy) the attacker can do with its usable moves. */
  private bestDamage(att: Fighter, def: Fighter): number {
    let best = 0, any = false;
    for (const mv of att.mon.mv) {
      const move = MOVE_BY_KEY[mv.k];
      if (!move || mv.pp <= 0) continue;
      any = true;
      if (move.cat === 'status') continue;
      const acc = move.acc <= 0 || fx(move, 'never_miss') ? 1 : move.acc / 100;
      best = Math.max(best, this.expDamage(att, def, move) * acc);
    }
    if (!any) best = this.expDamage(att, def, BASH_MOVE);
    return best;
  }

  /** How good party member idx of side s looks against the current foe (-1..~1.15). */
  private matchup(s: Side, idx: number): number {
    const t = other(s);
    const m = this.sides[s].party[idx];
    const foe = this.activeMon(t);
    if (!m || m.hp <= 0 || foe.hp <= 0) return 0;
    const isActive = idx === this.active[s];
    const me: Fighter = isActive ? this.fighter(s) : { mon: m, stages: ZERO, kindled: false };
    const them = this.fighter(t);
    const off = Math.min(1, this.bestDamage(me, them) / foe.hp);
    const def = Math.min(1, this.bestDamage(them, me) / m.hp);
    const faster = monSpeed(m, me.stages) > this.effectiveSpeed(t);
    return off - def + (faster ? 0.15 : -0.05);
  }

  private greedySlot(s: Side, slots: number[]): number {
    const t = other(s);
    const me = this.fighter(s), foe = this.fighter(t);
    let best = slots[0], bestScore = -Infinity;
    for (const slot of slots) {
      const move = this.moveFor(s, slot);
      let sc: number;
      if (move.cat === 'status') sc = -1 + this.rng();
      else sc = this.expDamage(me, foe, move) * this.hitChance(s, t, move) + this.rng() * 0.5;
      if (sc > bestScore) {
        bestScore = sc;
        best = slot;
      }
    }
    return best;
  }

  private smartSlot(s: Side, slots: number[], lvl: AiLevel): number {
    const t = other(s);
    const me = this.activeMon(s), foe = this.activeMon(t);
    const myMax = maxHp(me), foeMax = maxHp(foe);
    const meF = this.fighter(s), foeF = this.fighter(t);
    const v = this.vols[s], fv = this.vols[t];
    const mySpd = this.effectiveSpeed(s), foeSpd = this.effectiveSpeed(t);
    const foeBest = this.bestDamage(foeF, meF);
    const threatened = lvl >= 3 && foeSpd > mySpd && foeBest >= me.hp;
    const hpRatio = me.hp / myMax;
    const foeTypes = speciesOf(foe).types;
    const fStats = calcStats(foe);
    const hasPhys = me.mv.some((m) => MOVE_BY_KEY[m.k]?.cat === 'physical');
    const hasSpec = me.mv.some((m) => MOVE_BY_KEY[m.k]?.cat === 'special');
    const relevance: Record<BStat, number> = {
      atk: hasPhys ? 1 : 0.1, sat: hasSpec ? 1 : 0.1, spd: mySpd <= foeSpd ? 1 : 0.3, def: 0.6, sdf: 0.6, acc: 0.4, eva: 0.6,
    };
    const foeRelevance: Record<BStat, number> = {
      atk: fStats.atk >= fStats.sat ? 1 : 0.3, sat: fStats.sat > fStats.atk ? 1 : 0.3, spd: foeSpd >= mySpd ? 0.8 : 0.2,
      def: hasPhys ? 0.7 : 0.1, sdf: hasSpec ? 0.7 : 0.1, acc: 0.5, eva: 0.3,
    };
    const statusValue: Record<Exclude<Status, ''>, number> = {
      slp: 55, frz: 50, tox: 45, par: foeSpd > mySpd ? 48 : 36, brn: fStats.atk > fStats.sat ? 50 : 32, psn: 30,
    };

    let best = slots[0], bestScore = -Infinity;
    for (const slot of slots) {
      const move = this.moveFor(s, slot);
      const accP = this.hitChance(s, t, move);
      let sc = 0;
      if (move.cat !== 'status') {
        const dmg = this.expDamage(meF, foeF, move);
        if (dmg <= 0) sc = -40;
        else {
          const ko = dmg >= foe.hp;
          sc = Math.min(1, dmg / Math.max(1, foe.hp)) * 100 * accP;
          if (ko) sc += 40 * accP;
          if (ko && move.prio > 0) sc += 20;
          if (threatened && move.prio > 0) sc += ko ? 40 : 15;
          const rc = fx(move, 'recoil');
          if (rc && this.ab(s) !== 'rock_head') sc -= ((Math.min(dmg, foe.hp) * (rc.ratio ?? 0.3)) / Math.max(1, me.hp)) * 40;
          const dr = fx(move, 'drain');
          if (dr) sc += (1 - hpRatio) * 30 * (dr.ratio ?? 0.5);
          for (const e of move.effects) {
            const p = (e.chance ?? 100) / 100;
            const st = EFFECT_STATUS[e.e];
            if (st && !this.statusBlock(t, st)) sc += p * 12;
            else if (e.e === 'flinch' && mySpd > foeSpd) sc += p * 10;
            else if (e.e === 'confuse' && fv.conf === 0) sc += p * 8;
            else if (e.e === 'stat' && e.stats) {
              for (const k of Object.keys(e.stats) as BStat[]) {
                const d = e.stats[k] ?? 0;
                if (e.target === 'self') sc += d < 0 ? (ko ? 0 : 4 * d) : 3 * d * p;
                else sc += -d * 3 * p;
              }
            }
          }
        }
      } else {
        const blocked =
          targetsFoe(move) && (typeEffect(move.type, foeTypes) === 0 || ABSORB[abilityOf(foe)] === move.type);
        if (blocked) sc = -30;
        else {
          for (const e of move.effects) {
            const st = EFFECT_STATUS[e.e];
            if (st) {
              if (!this.statusBlock(t, st)) sc += statusValue[st] * accP * ((e.chance ?? 100) / 100);
              continue;
            }
            switch (e.e) {
              case 'confuse':
                if (fv.conf === 0) sc += 25 * accP;
                break;
              case 'leech':
                if (!fv.seeded && !foeTypes.includes('leaf')) sc += 30 * accP;
                break;
              case 'stat':
                for (const k of Object.keys(e.stats ?? {}) as BStat[]) {
                  const d = e.stats?.[k] ?? 0;
                  if (e.target === 'self') {
                    if (d > 0) sc += v.stages[k] < 2 && hpRatio > 0.6 ? 12 * d * relevance[k] : 1;
                    else sc -= 3 * -d;
                  } else if (d < 0) {
                    const ironWill = abilityOf(foe) === 'iron_will';
                    if (!ironWill && fv.stages[k] > -2) sc += 7 * -d * foeRelevance[k] * accP;
                  }
                }
                break;
              case 'heal': {
                const missing = 1 - hpRatio;
                sc += missing > 0.5 ? 75 * missing : missing > 0.3 ? 22 : -25;
                break;
              }
              case 'rest':
                sc += this.ab(s) === 'insomniac' || hpRatio >= 1 ? -50 : hpRatio < 0.35 || (me.st && hpRatio < 0.6) ? 55 : -20;
                break;
              case 'cure':
                sc += me.st ? 35 : 0;
                break;
              case 'protect': {
                const foeChip = foe.st === 'psn' || foe.st === 'tox' || foe.st === 'brn' || fv.seeded;
                sc += v.protChain > 0 ? -50 : lvl >= 3 && foeChip ? 28 : 4;
                break;
              }
              default:
                break;
            }
          }
          // Setting up is pointless when about to be knocked out first.
          if (threatened && !fx(move, 'protect')) sc -= 30;
          if (foe.hp <= foeMax * 0.25 && !fx(move, 'heal') && !fx(move, 'rest')) sc -= 15;
        }
      }
      sc += this.rng() * (lvl >= 3 ? 4 : 14);
      if (sc > bestScore) {
        bestScore = sc;
        best = slot;
      }
    }
    return best;
  }

  /**
   * 1v1 "KO race" estimate: how many more attacks we land than we need to KO the foe (positive =
   * we win the exchange). `freeHit` = we first take a hit (switching in).
   */
  private race(myHp: number, myDmg: number, foeHp: number, foeDmg: number, faster: boolean, freeHit: boolean): number {
    if (freeHit) myHp -= foeDmg;
    if (myHp <= 0) return -10;
    const need = myDmg > 0 ? Math.ceil(foeHp / myDmg) : 99;
    const survive = foeDmg > 0 ? Math.ceil(myHp / foeDmg) : 99;
    return clamp((faster ? survive : survive - 1) - need, -10, 10);
  }

  /** Race score of party member idx (bench or active) against the current foe. */
  private raceFor(s: Side, idx: number, freeHit: boolean): number {
    const t = other(s);
    const m = this.sides[s].party[idx];
    const foe = this.activeMon(t);
    const isActive = idx === this.active[s];
    const me: Fighter = isActive ? this.fighter(s) : { mon: m, stages: ZERO, kindled: false };
    const them = this.fighter(t);
    const faster = monSpeed(m, me.stages) > this.effectiveSpeed(t);
    return this.race(m.hp, this.bestDamage(me, them), foe.hp, this.bestDamage(them, me), faster, freeHit);
  }

  private aiSwitch(s: Side, lvl: AiLevel): Action | null {
    const side = this.sides[s];
    if (side.isWild) return null;
    const bench = this.bench(s);
    if (!bench.length) return null;
    const t = other(s);
    if (this.activeMon(t).hp <= 0) return null;
    if (this.turnNo - this.vols[s].inTurn < 2) return null; // no ping-pong
    if (side.switches >= (lvl >= 3 ? 6 : 3)) return null;
    const cur = this.raceFor(s, this.active[s], false);
    if (cur >= 0) return null;
    // Level 2 only bails out of matchups where it can barely scratch the foe.
    if (lvl === 2 && (this.bestDamage(this.fighter(s), this.fighter(t)) > this.activeMon(t).hp * 0.2 || this.rng() < 0.4)) return null;
    let best = -1, bestScore = -Infinity;
    for (const i of bench) {
      if (lvl >= 3 && i === side.ace) continue;
      const sc = this.raceFor(s, i, true);
      if (sc > bestScore) {
        bestScore = sc;
        best = i;
      }
    }
    if (best < 0 || bestScore < 1 || bestScore < cur + 2) return null;
    return { kind: 'switch', to: best };
  }

  private aiItem(s: Side, lvl: AiLevel): Action | null {
    const side = this.sides[s];
    const bag = side.items;
    if (side.isWild || !bag) return null;
    const idx = this.active[s];
    const m = this.activeMon(s);
    const max = maxHp(m);
    const ratio = m.hp / max;
    const usable = (pred: (d: ItemDef) => boolean) =>
      Object.keys(bag).filter((k) => {
        const d = ITEM_BY_KEY[k];
        return !!d && (bag[k] ?? 0) > 0 && pred(d) && this.canUseItem(s, k, idx);
      });
    const heals = usable((d) => !!d.heal);
    if (heals.length) {
      heals.sort((a, b) => (ITEM_BY_KEY[a].heal ?? 0) - (ITEM_BY_KEY[b].heal ?? 0));
      if (lvl >= 3) {
        // Heal when the next hit would knock it out (or HP is low) and the heal buys at least one more hit;
        // never when it could simply finish the foe first.
        const t = other(s);
        const foeDmg = this.bestDamage(this.fighter(t), this.fighter(s));
        const myDmg = this.bestDamage(this.fighter(s), this.fighter(t));
        const faster = this.effectiveSpeed(s) > this.effectiveSpeed(t);
        const finishes = myDmg >= this.activeMon(t).hp && (faster || foeDmg < m.hp);
        const danger = m.hp <= foeDmg * 1.05 || ratio <= 0.3;
        if (danger && !finishes) {
          const item = heals.find((k) => Math.min(max, m.hp + (ITEM_BY_KEY[k].heal ?? 0)) > foeDmg * 1.6) ?? heals[heals.length - 1];
          if (Math.min(max, m.hp + (ITEM_BY_KEY[item].heal ?? 0)) > foeDmg * 1.1) return { kind: 'item', item, target: idx };
        }
      } else if (ratio <= 0.25 && this.rng() < 0.7) {
        const missing = max - m.hp;
        const item = heals.find((k) => (ITEM_BY_KEY[k].heal ?? 0) >= missing * 0.6) ?? heals[heals.length - 1];
        return { kind: 'item', item, target: idx };
      }
    }
    if (m.st !== '' && m.st !== 'psn' && ratio > 0.4 && this.rng() < (lvl >= 3 ? 0.7 : 0.4)) {
      const cures = usable((d) => !!d.cure && !d.heal);
      if (cures.length) return { kind: 'item', item: cures[0], target: idx };
    }
    return null;
  }
}

// ================================================================================================
// helpers
// ================================================================================================

function freshVol(turn: number): Vol {
  return {
    stages: zeroStages(), conf: 0, protChain: 0, protecting: false, protTried: false, seeded: false, flinch: false,
    tox: 1, kindled: false, moved: false, inTurn: turn, down: false,
  };
}

/** Index of the strongest party member (level first, then base stat total). */
function aceOf(party: MonData[]): number {
  let best = 0, bestScore = -Infinity;
  party.forEach((m, i) => {
    const sp = SPECIES_BY_KEY[m.sp];
    const bst = sp ? sp.stats.hp + sp.stats.atk + sp.stats.def + sp.stats.sat + sp.stats.sdf + sp.stats.spd : 0;
    const sc = m.lv * 1000 + bst;
    if (sc > bestScore) {
      bestScore = sc;
      best = i;
    }
  });
  return best;
}
