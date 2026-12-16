// Persistent per-player data (party, PC boxes, dex, badges, money, settings) in dynamic properties.
import { Player, world } from '@minecraft/server';
import type { MonData } from '../core/types';
import { SPECIES } from '../core/data';

export const BOX_SIZE = 30;
export const BOX_COUNT = 12;

export interface PlayerData {
  v: number;
  party: MonData[];
  starter: string;          // chosen starter key ('' = not yet)
  megaRing?: boolean;       // received the Mega Ring from the Professor
  coins: number;
  badges: number;           // bitmask of 8 gym badges
  elite: number;            // number of elite council members beaten in the current run (0..4)
  champion: number;         // times champion beaten
  seen: string;             // dex bitsets as hex-ish strings ('0'/'1' per species id)
  caught: string;
  beaten: string[];         // ids of route trainers beaten (with day number suffix for refresh)
  out: string;              // uid of the party mon that is currently sent out ('' = none)
  cam: boolean;             // battle camera on
  hud: boolean;             // party HUD on
  ui?: 'c' | 'k';           // interface style: c = Cobblemon-style screens (default), k = classic forms/text HUD
  theme?: 'l' | 'd';        // light / dark theme of the custom screens
  steps: number;            // battles fought (stats)
  caughtCount: number;
  play: number;             // minutes played
  lastHeal?: { x: number; y: number; z: number };
  story?: StoryData;
  pt?: number;              // day of the last Partner Talk (daily bond + gift)
}

/** Story progress (scripts/game/story.ts). */
export interface StoryData {
  q: number;                // index of the current quest
  on: boolean;              // story mode (quests, gating, scenes); can be turned off in Settings
  f: string[];              // flags (choices, encounters, catches)
  rs: string;               // rival's starter key
  rw: number;               // battles won against the rival
  rl: number;               // battles lost against the rival
  day?: number;             // day of the last postgame rival rematch
  seen?: string[];          // journal entries unlocked
  v?: number;               // quest list version `q` indexes (see V1_IDS in story.ts); missing = 1
}

const KEY = 'dbm:data';
const cache = new Map<string, PlayerData>();
const dirty = new Set<string>();

function fresh(): PlayerData {
  return { v: 1, party: [], starter: '', coins: 3000, badges: 0, elite: 0, champion: 0, seen: '', caught: '', beaten: [], out: '', cam: true, hud: true, steps: 0, caughtCount: 0, play: 0 };
}

export function getData(p: Player): PlayerData {
  let d = cache.get(p.id);
  if (d) return d;
  // a player that already left: never cache a blank record under their id (it would overwrite the save on rejoin)
  if (!p.isValid) return fresh();
  d = fresh();
  try {
    const raw = p.getDynamicProperty(KEY);
    if (typeof raw === 'string' && raw.length) d = { ...d, ...JSON.parse(raw) };
  } catch (e) { console.warn('[DBMon] corrupt player data, resetting', e); }
  cache.set(p.id, d!);
  return d!;
}

export function markDirty(p: Player) { dirty.add(p.id); }

export function saveData(p: Player) {
  const d = cache.get(p.id);
  if (!d) return;
  try {
    const s = JSON.stringify(d);
    if (s.length > 32000) console.warn('[DBMon] player data near size limit', s.length);
    p.setDynamicProperty(KEY, s);
    dirty.delete(p.id);
  } catch (e) { console.warn('[DBMon] save failed', e); }
}

export function flushAll() {
  for (const p of world.getAllPlayers()) if (dirty.has(p.id)) saveData(p);
}
export function forget(id: string) { cache.delete(id); dirty.delete(id); }

// ------------------------------------------------------------------------------- PC boxes
export function getBox(p: Player, i: number): MonData[] {
  try {
    const raw = p.getDynamicProperty(`dbm:box${i}`);
    if (typeof raw === 'string' && raw.length) return JSON.parse(raw) as MonData[];
  } catch { /* ignore */ }
  return [];
}
export function setBox(p: Player, i: number, mons: MonData[]) {
  p.setDynamicProperty(`dbm:box${i}`, JSON.stringify(mons.slice(0, BOX_SIZE)));
}
/** Deposit into the first box with room. Returns box index or -1 when everything is full. */
export function depositToPC(p: Player, mon: MonData): number {
  for (let i = 0; i < BOX_COUNT; i++) {
    const b = getBox(p, i);
    if (b.length < BOX_SIZE) { b.push(mon); setBox(p, i, b); return i; }
  }
  return -1;
}

// ------------------------------------------------------------------------------- dex
function setBit(s: string, id: number): string {
  const arr = s.padEnd(SPECIES.length + 1, '0').split('');
  arr[id] = '1';
  return arr.join('');
}
export const hasBit = (s: string, id: number) => s.charAt(id) === '1';
export function markSeen(p: Player, id: number) { const d = getData(p); if (!hasBit(d.seen, id)) { d.seen = setBit(d.seen, id); markDirty(p); } }
export function markCaught(p: Player, id: number) { const d = getData(p); d.seen = setBit(d.seen, id); if (!hasBit(d.caught, id)) { d.caught = setBit(d.caught, id); } d.caughtCount++; markDirty(p); }
export const countBits = (s: string) => [...s].filter((c) => c === '1').length;
export const badgeCount = (d: PlayerData) => { let n = 0; for (let i = 0; i < 8; i++) if (d.badges & (1 << i)) n++; return n; };

// ------------------------------------------------------------------------------- world flags
export function worldGet<T>(key: string, def: T): T {
  try { const raw = world.getDynamicProperty(key); if (typeof raw === 'string') return JSON.parse(raw) as T; } catch { /* ignore */ }
  return def;
}
export function worldSet(key: string, v: unknown) { world.setDynamicProperty(key, JSON.stringify(v)); }
