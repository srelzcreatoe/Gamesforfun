// Natural spawning of wild DBMon around players, by biome habitat, time, rarity and progress.
import { Player, Dimension, Vector3, world, EquipmentSlot, EntityEquippableComponent, WeatherType } from '@minecraft/server';
import { SPECIES } from '../core/data';
import type { Species } from '../core/types';
import { makeMon } from '../core/mon';
import { getData, badgeCount } from './store';
import { spawnWild } from './mons';
import { isFree, isSolidish, errorLog, sound } from './util';
import { groveAt } from './grove';

export function habitatOf(biomeId: string, y: number, underground: boolean): string {
  const b = biomeId.replace('minecraft:', '');
  if (/hell|nether|crimson|warped|soulsand|soul_sand|basalt/.test(b)) return 'nether';
  if (/the_end|end_/.test(b)) return 'end';
  if (underground || /deep_dark|dripstone|lush_caves/.test(b)) return 'cave';
  if (/mushroom/.test(b)) return 'mushroom';
  if (/cherry/.test(b)) return 'cherry';
  if (/ocean/.test(b)) return 'ocean';
  if (/river/.test(b)) return 'river';
  if (/beach|shore/.test(b)) return 'beach';
  if (/swamp|mangrove/.test(b)) return 'swamp';
  if (/mesa|badlands/.test(b)) return 'badlands';
  if (/desert/.test(b)) return 'desert';
  if (/savanna/.test(b)) return 'savanna';
  if (/jungle|bamboo/.test(b)) return 'jungle';
  if (/stony_peaks/.test(b)) return 'mountain';
  if (/ice|frozen|snow|cold|grove|jagged|peaks/.test(b)) return 'snow';
  if (/extreme_hills|windswept|mountain|stony|meadow/.test(b)) return y > 100 || /meadow/.test(b) ? 'mountain' : 'mountain';
  if (/taiga|redwood|mega/.test(b)) return 'taiga';
  if (/forest|birch|roofed|pale/.test(b)) return 'forest';
  return 'plains';
}

const RARITY_W: Record<string, number> = { common: 100, uncommon: 42, rare: 14, very_rare: 4, starter: 1.5, legendary: 0.35, mythic: 0.12 };
const WATER_MOVES = new Set(['swim']);
/** Dreamroot Groves draw these types from every habitat. */
export const GROVE_TYPES = new Set(['lumen', 'spirit', 'leaf', 'gale', 'swarm']);

/** Thunderstorms (tracked from weather changes): Volt DBMon swarm and Fulminyx may descend. */
let storm = false;
try { world.afterEvents.weatherChange.subscribe((e) => { if (e.dimension === 'minecraft:overworld' || e.dimension === 'overworld') storm = e.newWeather === WeatherType.Thunder; }); } catch { /* weather events unavailable */ }
export const isStorm = () => storm;

function isNight(): boolean { const t = world.getTimeOfDay(); return t >= 13000 && t < 23000; }

/** Candidates for a habitat with weights (already filtered by time/progress). */
export function candidates(habitat: string, night: boolean, badges: number, champ: boolean, water: boolean, thunder = false, grove = false): { s: Species; w: number }[] {
  const out: { s: Species; w: number }[] = [];
  for (const s of SPECIES) {
    if (s.story) continue; // story-only legends are never wild
    if (grove ? !s.types.some((t) => GROVE_TYPES.has(t)) : !s.habitats.includes(habitat)) continue;
    if (s.time === 'day' && night) continue;
    if (s.time === 'night' && !night) continue;
    if (s.rarity === 'legendary' && badges < 8) continue;
    if (s.rarity === 'mythic' && !champ) continue;
    const swimmer = WATER_MOVES.has(s.move);
    if (water !== swimmer && !(water && s.move === 'amphibious')) continue;
    let w = RARITY_W[s.rarity] ?? 10;
    if (s.stage === 3) w *= 0.35; else if (s.stage === 2) w *= 0.6;
    if (thunder && s.types.includes('volt')) w *= s.rarity === 'mythic' || s.rarity === 'legendary' ? 30 : 2.5;
    if (grove && (s.rarity === 'rare' || s.rarity === 'very_rare')) w *= 3;
    out.push({ s, w });
  }
  return out;
}

function pick<T extends { w: number }>(arr: T[]): T | undefined {
  const tot = arr.reduce((a, b) => a + b.w, 0);
  let r = Math.random() * tot;
  for (const x of arr) { r -= x.w; if (r <= 0) return x; }
  return arr[arr.length - 1];
}

export function wildLevel(s: Species, loc: Vector3, badges: number): number {
  const [a, b] = s.levels;
  const base = a + Math.floor(Math.random() * (b - a + 1));
  const sp = world.getDefaultSpawnLocation();
  const far = Math.floor(Math.hypot(loc.x - sp.x, loc.z - sp.z) / 180);
  const bonus = Math.min(far, 4 + badges * 2) + Math.floor(badges * 1.5);
  return Math.max(1, Math.min(100, base + Math.min(bonus, Math.max(0, 70 - b))));
}

const MAX_NEAR = 9;
function hasLureCharm(p: Player): boolean {
  try { const eq = p.getComponent('minecraft:equippable') as EntityEquippableComponent | undefined; return eq?.getEquipment(EquipmentSlot.Offhand)?.typeId === 'dbmon:spawn_charm'; } catch { return false; }
}

export function spawnTick(p: Player) {
  try {
    const d = getData(p);
    if (!d.starter) return; // no wild spawns before the player picks a starter (keeps spawn calm)
    const dim = p.dimension;
    const near = dim.getEntities({ location: p.location, maxDistance: 52, families: ['dbmon'] }).filter((e) => !e.hasTag('dbmon_owned')).length;
    const charm = hasLureCharm(p);
    if (near >= MAX_NEAR + (charm ? 4 : 0)) return;
    if (Math.random() > (charm ? 0.9 : 0.6)) return;
    trySpawnNear(p, dim, charm);
  } catch (e) { errorLog('spawnTick', e); }
}

function trySpawnNear(p: Player, dim: Dimension, charm: boolean) {
  const d = getData(p);
  const ang = Math.random() * Math.PI * 2;
  const r = 18 + Math.random() * 22;
  const x = Math.floor(p.location.x + Math.cos(ang) * r), z = Math.floor(p.location.z + Math.sin(ang) * r);
  const py = Math.floor(p.location.y);
  if (!dim.isChunkLoaded({ x, y: py, z })) return;
  const top = dim.getTopmostBlock({ x, z });
  // underground?  player far below the surface -> spawn in caves near the player's height
  const pTop = dim.getTopmostBlock({ x: Math.floor(p.location.x), z: Math.floor(p.location.z) });
  const underground = dim.id === 'minecraft:overworld' && !!pTop && pTop.location.y > py + 10;
  let loc: Vector3 | undefined;
  let water = false;
  if (underground) {
    for (let dy = 6; dy >= -6 && !loc; dy--) {
      const b = dim.getBlock({ x, y: py + dy, z });
      const a1 = dim.getBlock({ x, y: py + dy + 1, z });
      const a2 = dim.getBlock({ x, y: py + dy + 2, z });
      if (isSolidish(b) && isFree(a1) && isFree(a2)) loc = { x: x + 0.5, y: py + dy + 1, z: z + 0.5 };
    }
  } else if (top) {
    if (top.isLiquid || top.typeId === 'minecraft:water' || top.typeId === 'minecraft:flowing_water') {
      if (top.typeId.includes('lava')) return;
      water = true;
      loc = { x: x + 0.5, y: top.location.y - 1.2, z: z + 0.5 };
    } else if (isSolidish(top)) {
      const a1 = dim.getBlock({ x, y: top.location.y + 1, z });
      if (!isFree(a1)) return;
      loc = { x: x + 0.5, y: top.location.y + 1, z: z + 0.5 };
      if (top.typeId.includes('leaves')) return; // not on tree tops
    }
  }
  if (!loc) return;
  // in the Nether/End the topmost block is the ceiling; search near the player instead
  if (dim.id !== 'minecraft:overworld') {
    loc = undefined;
    for (let dy = 8; dy >= -8 && !loc; dy--) {
      const b = dim.getBlock({ x, y: py + dy, z });
      const a1 = dim.getBlock({ x, y: py + dy + 1, z });
      const a2 = dim.getBlock({ x, y: py + dy + 2, z });
      if (isSolidish(b) && isFree(a1) && isFree(a2)) loc = { x: x + 0.5, y: py + dy + 1, z: z + 0.5 };
    }
    if (!loc) return;
  }
  let biome = 'minecraft:plains';
  try { biome = dim.getBiome(loc).id; } catch { /* ignore */ }
  const hab = habitatOf(biome, loc.y, underground);
  const habitat = water && hab !== 'ocean' && hab !== 'river' && hab !== 'swamp' && hab !== 'beach' ? 'river' : hab;
  const grove = dim.id === 'minecraft:overworld' && !underground ? groveAt(loc) : undefined;
  let cands = grove ? candidates(habitat, isNight(), badgeCountSafe(d), d.champion > 0, water, storm, true) : [];
  if (!cands.length) cands = candidates(habitat, isNight(), badgeCountSafe(d), d.champion > 0, water, storm);
  const c = pick(cands);
  if (!c) return;
  const lv = wildLevel(c.s, loc, badgeCountSafe(d));
  const shinyOdds = grove ? (charm ? 1 / 128 : 1 / 256) : charm ? 1 / 340 : 1 / 1024;
  const mon = makeMon(c.s.key, lv, { shiny: Math.random() < shinyOdds, ot: '' });
  // packs: common little ones sometimes come in pairs
  const e = spawnWild(dim, loc, mon);
  if (e && mon.shiny) sound(dim, 'random.levelup', loc, 0.6, 1.8);
  if (e && c.s.rarity === 'common' && c.s.stage === 1 && Math.random() < 0.25) {
    const m2 = makeMon(c.s.key, Math.max(1, lv - 1 + Math.floor(Math.random() * 3)), { shiny: Math.random() < shinyOdds, ot: '' });
    spawnWild(dim, { x: loc.x + 1, y: loc.y, z: loc.z + 1 }, m2);
  }
}
const badgeCountSafe = (d: ReturnType<typeof getData>) => badgeCount(d);
