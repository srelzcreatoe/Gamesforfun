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
  moves: boolean;      // the spider's own walk, run and jump
  crimes: boolean;     // random street crimes near you
  sidebar: boolean;    // SPIDER-OS scoreboard on the right
  landmarks: boolean;  // new landmarks (apartments, saga sites) appear as you explore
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
  abilitiesOpen: boolean; // abilities out in the hotbar (false: put away with the toggle in slot 9)
  stash: { from: number; to: number; id: string }[]; // player items the abilities pushed out of the hotbar
  gadget: string;      // selected gadget
  symPower: string;    // selected symbiote power
  locker: Record<string, number>; // rewards that didn't fit in the inventory (item id -> how many)
  mods: string[];      // equipped suit mods (2 slots)
  skills: string[];    // unlocked skills
  packs: number;       // backpacks opened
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
      sense: true, skyAnchor: true, music: true, cling: true, unlockAll: false, hud: true, cinematics: true, tricks: true, moves: true,
      crimes: true, sidebar: true, landmarks: true,
    },
    welcomed: false,
    episodeUntil: 0,
    hero: { level: 1, xp: 0, points: 5, ranks: { strength: 0, durability: 0, health: 0, speed: 0, webs: 0, sense: 0 } },
    seenCine: [],
    abilities: [],
    hiddenAbilities: [],
    abilitiesOpen: true,
    stash: [],
    gadget: 'bomb',
    symPower: 'lash',
    locker: {},
    mods: [],
    skills: [],
    packs: 0,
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
        abilitiesOpen: parsed.abilitiesOpen !== false,
        stash: Array.isArray(parsed.stash)
          ? parsed.stash.filter((s: any) => s && Number.isInteger(s.from) && Number.isInteger(s.to) && typeof s.id === 'string')
          : [],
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

/** Starts the story over. Items in the locker stay, like the ones in the inventory. */
export function reset(p: Player) {
  const { locker } = data(p);
  cache.set(p.id, { ...defaults(), locker });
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
  push: number;           // how much of a sideways push this device really turns into movement (1 = all of it)
  dpBeaten: boolean;      // the Incursion boss fight: Deadpool beaten
  wvBeaten: boolean;      // Wolverine beaten (the core's shield is down)
  coreDestroyed: boolean; // the core is gone for good (until the saga is replayed)
  arenaV2: boolean;       // the old fight's state has been read (worlds from 2.1 and older)
  battleVersion: number;  // Battleworld: which version of it stands (0 = not built)
  gateOpen: boolean;      // the citadel's force gate is down
}

let wcache: WData | undefined;

export function wdata(): WData {
  if (wcache) return wcache;
  wcache = {
    cityBuilt: false, cityVersion: 0, arenaClearTick: -99999, kbMode: '', push: 1, dpBeaten: false, wvBeaten: false,
    coreDestroyed: false, arenaV2: false, battleVersion: 0, gateOpen: false,
  };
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
