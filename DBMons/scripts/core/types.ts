// Shared data types for DBMon scripts. Mirrors data/SCHEMA.md.
export type StatKey = 'hp' | 'atk' | 'def' | 'sat' | 'sdf' | 'spd';
export const STAT_KEYS: StatKey[] = ['hp', 'atk', 'def', 'sat', 'sdf', 'spd'];
export type TypeKey =
  | 'beast' | 'flame' | 'aqua' | 'leaf' | 'volt' | 'frost' | 'terra' | 'gale'
  | 'brawl' | 'toxic' | 'metal' | 'shade' | 'lumen' | 'spirit' | 'swarm' | 'wyrm';

export interface Evolution { to: string; level?: number; item?: string; friendship?: boolean }

export interface Species {
  id: number;
  key: string;
  name: string;
  types: TypeKey[];
  stats: Record<StatKey, number>;
  abilities: string[];
  evolves: Evolution[];
  stage: number;
  family: string;
  catchRate: number;
  xp: number;
  growth: 'fast' | 'medium' | 'slow';
  rarity: 'starter' | 'common' | 'uncommon' | 'rare' | 'very_rare' | 'legendary' | 'mythic';
  /** only met in the story (never wild, never on a trainer's team) */
  story?: boolean;
  habitats: string[];
  time: 'any' | 'day' | 'night';
  levels: [number, number];
  height: number;
  weight: number;
  move: 'walk' | 'fly' | 'hover' | 'swim' | 'amphibious';
  ride: 'none' | 'land' | 'swim' | 'fly';
  dex: string;
  look: Record<string, any>;
  /** Signature move key (final starter forms and legends). */
  signature?: string;
  /** Mega form: unlocked with a Mega Ring once per battle. */
  mega?: MegaForm;
}

export interface MegaForm { name: string; form: string; stats: Record<StatKey, number>; look: Record<string, any>; ability?: string }

export type EffectKind =
  | 'burn' | 'poison' | 'toxic' | 'paralyze' | 'sleep' | 'freeze' | 'confuse' | 'flinch'
  | 'stat' | 'heal' | 'drain' | 'recoil' | 'multi' | 'crit' | 'protect' | 'fixed' | 'rest'
  | 'cure' | 'leech' | 'never_miss';

export interface MoveEffect {
  e: EffectKind;
  chance?: number;            // percent, default 100
  target?: 'self' | 'foe';    // for stat
  stats?: Partial<Record<'atk' | 'def' | 'sat' | 'sdf' | 'spd' | 'acc' | 'eva', number>>;
  ratio?: number;             // heal/drain/recoil
  min?: number; max?: number; // multi
  damage?: string;            // fixed: "level"
}

export interface Move {
  key: string;
  name: string;
  type: TypeKey;
  cat: 'physical' | 'special' | 'status';
  power: number;
  acc: number;                // 0 = never misses
  pp: number;
  prio: number;
  tier: number;
  contact: boolean;
  effects: MoveEffect[];
  fx: string;
  desc: string;
  /** Owner species key of a signature move (excluded from every other learnset). */
  sig?: string;
  /** Cinematic sequence key (see scripts/game/cine.ts). */
  cine?: string;
}

export interface TypeInfo { name: string; color: string; dark: string; strong: TypeKey[]; weak: TypeKey[]; immune: TypeKey[] }
export interface Ability { name: string; desc: string }
export interface Nature { name: string; up: StatKey | null; down: StatKey | null }

/** Persistent status, '' = healthy. */
export type Status = '' | 'brn' | 'psn' | 'tox' | 'par' | 'slp' | 'frz';

/** A DBMon owned by a player or NPC. Stored as JSON in dynamic properties, so keep keys short. */
export interface MonData {
  uid: string;                // unique id
  sp: string;                 // species key
  lv: number;                 // 1..100
  xp: number;                 // total experience points
  nat: number;                // index into natures.json
  ab: number;                 // ability slot (0/1; clamp to species abilities length)
  shiny: boolean;
  iv: number[];               // 6 values 0..31, order hp atk def sat sdf spd
  ev: number[];               // 6 effort values 0..252 (sum <= 510)
  hp: number;                 // current HP
  st: Status;
  sc?: number;                // sleep turns remaining
  mv: { k: string; pp: number }[]; // 1..4 known moves with remaining PP
  fr: number;                 // friendship 0..255
  nick?: string;
  cap: string;                // capsule item key it was caught in
  ot: string;                 // original trainer name
  held?: string;              // held item key
  g: 0 | 1 | 2;               // 0 male, 1 female, 2 genderless
  fm?: 0 | 1;                 // battle form: 1 = Mega / Shadow form (reverted after battle)
  mem?: string[];             // memory codes (game/bond.ts): met, evolved, badges, legends, champion, win milestones
  wn?: number;                // battles won together
}
