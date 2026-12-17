import { Player, system, world } from '@minecraft/server';

export interface Settings {
  sense: boolean;      // spider-sense alerts
  skyAnchor: boolean;  // allow swinging with no building in sight
  music: boolean;      // soundtrack
  cling: boolean;      // auto wall-cling
  unlockAll: boolean;  // story skip
  hud: boolean;        // status action bar
  cinematics: boolean; // story cutscenes
  tricks: boolean;     // flips when letting go of a web
  crimes: boolean;     // random street crimes near you
}

export type StatKey = 'strength' | 'durability' | 'health' | 'speed' | 'webs' | 'sense';

export interface Hero {
  level: number;
  xp: number;
  points: number;
  ranks: Record<StatKey, number>;
}

export interface Stats {
  swing: number;
  webs: number;
  zips: number;
  kills: number;
  bosses: number;
  dodges: number;
  episodes: number;
  crimes: number;
}

export interface Home { x: number; y: number; z: number; dim: string }

export interface PData {
  v: number;
  powers: boolean;
  hormone: number;
  instability: number;
  corruption: number;
  bonded: boolean;
  saga: number;
  obj: number;
  prog: number;
  done: number[];
  echoes: number[];
  stats: Stats;
  settings: Settings;
  welcomed: boolean;
  home?: Home;
  episodeUntil: number;
  hero: Hero;
  seenCine: string[];
  abilities: string[]; // abilities ever granted (their items return if lost)
  hiddenAbilities: string[]; // optional abilities switched off in Spider Wheel > Abilities
  gadget: string;      // selected gadget
  symPower: string;    // selected symbiote power
  mods: string[];      // equipped suit mods (2 slots)
  skills: string[];    // unlocked skills
}

const KEY = 'spidey:data';

export function defaults(): PData {
  return {
    v: 2,
    powers: false,
    hormone: 0,
    instability: 0,
    corruption: 0,
    bonded: false,
    saga: 0,
    obj: 0,
    prog: 0,
    done: [],
    echoes: [],
    stats: { swing: 0, webs: 0, zips: 0, kills: 0, bosses: 0, dodges: 0, episodes: 0, crimes: 0 },
    settings: {
      sense: true, skyAnchor: true, music: true, cling: true, unlockAll: false, hud: true, cinematics: true, tricks: true,
      crimes: true,
    },
    welcomed: false,
    episodeUntil: 0,
    hero: { level: 1, xp: 0, points: 5, ranks: { strength: 0, durability: 0, health: 0, speed: 0, webs: 0, sense: 0 } },
    seenCine: [],
    abilities: [],
    hiddenAbilities: [],
    gadget: 'bomb',
    symPower: 'lash',
    mods: [],
    skills: [],
  };
}

const cache = new Map<string, PData>();
const dirty = new Set<string>();

export function data(p: Player): PData {
  let d = cache.get(p.id);
  if (d) return d;
  d = defaults();
  try {
    const raw = p.getDynamicProperty(KEY);
    if (typeof raw === 'string') {
      const parsed = JSON.parse(raw) as Partial<PData>;
      d = {
        ...d,
        ...parsed,
        stats: { ...d.stats, ...(parsed.stats ?? {}) },
        settings: { ...d.settings, ...(parsed.settings ?? {}) },
        hero: {
          ...d.hero,
          ...(parsed.hero ?? {}),
          ranks: { ...d.hero.ranks, ...(parsed.hero?.ranks ?? {}) },
        },
        seenCine: Array.isArray(parsed.seenCine) ? parsed.seenCine : [],
        abilities: Array.isArray(parsed.abilities) ? parsed.abilities : [],
        hiddenAbilities: Array.isArray(parsed.hiddenAbilities) ? parsed.hiddenAbilities : [],
        mods: Array.isArray(parsed.mods) ? parsed.mods : [],
        skills: Array.isArray(parsed.skills) ? parsed.skills : [],
      };
      d.v = 2;
    }
  } catch {
    /* corrupt data: start fresh */
  }
  cache.set(p.id, d);
  return d;
}

export function save(p: Player) {
  dirty.add(p.id);
}

export function flush(p: Player) {
  const d = cache.get(p.id);
  if (!d) return;
  try {
    p.setDynamicProperty(KEY, JSON.stringify(d));
    dirty.delete(p.id);
  } catch {
    /* player gone */
  }
}

export function reset(p: Player) {
  cache.set(p.id, defaults());
  flush(p);
}

export function forget(id: string) {
  cache.delete(id);
  dirty.delete(id);
}

system.runInterval(() => {
  if (!dirty.size) return;
  for (const p of world.getAllPlayers()) if (dirty.has(p.id)) flush(p);
}, 40);

// ------------------------------------------------------------------ world data
export interface WData {
  cityBuilt: boolean;
  cityVersion: number;
  arenaClearTick: number;
  kbMode: string;
}

let wcache: WData | undefined;

export function wdata(): WData {
  if (wcache) return wcache;
  wcache = { cityBuilt: false, cityVersion: 0, arenaClearTick: -99999, kbMode: '' };
  try {
    const raw = world.getDynamicProperty('spidey:world');
    if (typeof raw === 'string') wcache = { ...wcache, ...(JSON.parse(raw) as Partial<WData>) };
  } catch {
    /* fresh */
  }
  return wcache;
}

export function wsave() {
  if (!wcache) return;
  try {
    world.setDynamicProperty('spidey:world', JSON.stringify(wcache));
  } catch {
    /* ignore */
  }
}
