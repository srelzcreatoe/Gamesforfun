// Trainer definitions and deterministic team building (gyms, Elite Council, Champion, route trainers).
import { SPECIES, SPECIES_BY_KEY, TYPE_ORDER } from '../core/data';
import type { MonData, Species } from '../core/types';
import { makeMon } from '../core/mon';
import { rngFrom } from './rngutil';
import LEAGUE from '../../data/league.json';

export interface TrainerDef {
  id: string;                 // unique id (route trainers: 'rt:<x>:<z>')
  name: string;
  title: string;
  npc: string;                // skin id
  kind: 'route' | 'gym' | 'elite' | 'champion' | 'story';
  ai: 0 | 1 | 2 | 3;
  team: MonData[];
  reward: number;
  quote: string;
  lose: string;
  gym?: number;               // gym index 0..7
  elite?: number;             // 0..3
  items?: Record<string, number>;
  /** Carries a Mega Ring (Mega Evolves its Mega-capable mon once per battle). */
  megaRing?: boolean;
}

export const GYMS = LEAGUE.gyms;
export const ELITE = LEAGUE.elite;
export const CHAMPION = LEAGUE.champion;

/** final-ish species of a type sorted by stat total, filtered by a max stage */
function pool(type: string | null, minStage: number, maxStage: number, allowLegend = false): Species[] {
  return SPECIES.filter((s) => (!type || s.types.includes(type as any)) && s.stage >= minStage && s.stage <= maxStage && !s.story && (allowLegend || (s.rarity !== 'legendary' && s.rarity !== 'mythic')));
}
const bst = (s: Species) => s.stats.hp + s.stats.atk + s.stats.def + s.stats.sat + s.stats.sdf + s.stats.spd;

/** Most evolved form a species may plausibly have at a level. */
export function evolveForLevel(key: string, lv: number): string {
  let s = SPECIES_BY_KEY[key];
  for (let guard = 0; guard < 3 && s; guard++) {
    const ev = s.evolves[0];
    if (!ev) break;
    const need = ev.level ?? (ev.item ? 30 : 28);
    if (lv < need) break;
    s = SPECIES_BY_KEY[ev.to] ?? s;
  }
  return s.key;
}

export function teamOf(type: string, size: number, levels: [number, number], seed: string, ace = true): MonData[] {
  const r = rngFrom(seed);
  const late = levels[0] >= 40;
  let cands = pool(type, 1, 3).map((s) => ({ s, k: evolveForLevel(s.key, levels[1]) }));
  // de-duplicate evolution lines
  const seen = new Set<string>();
  cands = cands.filter((c) => (seen.has(c.k) ? false : (seen.add(c.k), true)));
  cands.sort((a, b) => bst(SPECIES_BY_KEY[b.k]) - bst(SPECIES_BY_KEY[a.k]));
  if (!late) cands = cands.slice(Math.min(2, Math.max(0, cands.length - size)));
  const chosen: string[] = [];
  const top = cands.slice(0, Math.max(size + 3, 6));
  while (chosen.length < size && top.length) {
    const i = Math.floor(r() * Math.min(top.length, size + 2));
    chosen.push(top.splice(i, 1)[0].k);
  }
  // pad with any species of the type if the pool was small
  for (const s of pool(type, 1, 3)) { if (chosen.length >= size) break; const k = evolveForLevel(s.key, levels[1]); if (!chosen.includes(k)) chosen.push(k); }
  chosen.sort((a, b) => bst(SPECIES_BY_KEY[a]) - bst(SPECIES_BY_KEY[b]));
  return chosen.map((k, i) => {
    const lv = Math.round(levels[0] + ((levels[1] - levels[0]) * i) / Math.max(1, chosen.length - 1));
    const m = makeMon(k, ace && i === chosen.length - 1 ? levels[1] : lv, { rng: r, ot: 'League' });
    return m;
  });
}

export function gymTrainer(i: number): TrainerDef {
  const g = GYMS[i];
  return {
    id: `gym:${i}`, name: g.leader, title: `Gym Leader - ${g.gym}`, npc: g.npc, kind: 'gym', ai: i < 3 ? 1 : 2,
    team: teamOf(g.type, g.team, g.levels as [number, number], `gym${i}`), reward: g.reward, quote: g.quote, lose: g.lose, gym: i,
    items: { super_tonic: i < 4 ? 1 : 2 },
    megaRing: i >= 6,
  };
}
export function eliteTrainer(i: number): TrainerDef {
  const e = ELITE[i];
  return {
    id: `elite:${i}`, name: e.name, title: e.title, npc: e.npc, kind: 'elite', ai: 3,
    team: teamOf(e.type, e.team, e.levels as [number, number], `elite${i}`), reward: 9000 + i * 1000, quote: e.quote, lose: 'Well fought. Go on - the next seat awaits.', elite: i,
    items: { mega_tonic: 2, full_restore: 1 },
    megaRing: true,
  };
}
export function championTrainer(): TrainerDef {
  const c = CHAMPION;
  // champion: mixed team with a lumen ace
  const r = rngFrom('champion');
  const types = ['lumen', 'wyrm', 'flame', 'aqua', 'leaf', 'volt'];
  const team: MonData[] = [];
  const used = new Set<string>();
  types.forEach((t, i) => {
    const cands = pool(t, 2, 3).map((s) => evolveForLevel(s.key, c.levels[1])).filter((k) => !used.has(k));
    cands.sort((a, b) => bst(SPECIES_BY_KEY[b]) - bst(SPECIES_BY_KEY[a]));
    // the ace (first pick) is a Mega-capable partner when the type has one
    const megaAce = i === 0 ? cands.find((x) => SPECIES_BY_KEY[x]?.mega) : undefined;
    const k = megaAce ?? cands[Math.floor(r() * Math.min(3, cands.length))] ?? cands[0];
    if (!k) return;
    used.add(k);
    team.push(makeMon(k, i === 0 ? c.levels[1] : c.levels[0] + i, { rng: r, ot: 'Champion' }));
  });
  team.push(team.shift()!); // ace last
  return { id: 'champion', name: c.name, title: c.title, npc: c.npc, kind: 'champion', ai: 3, team, reward: 25000, quote: c.quote, lose: c.lose, items: { full_restore: 3 }, megaRing: true };
}

const CLASSES = ['Rookie', 'Camper', 'Picnic Pal', 'Hiker', 'Diver', 'Ranger', 'Scholar', 'Ace Trainer', 'Ace Trainer', 'Swarm Keeper', 'Biker', 'Kindler', 'Mystic', 'Rider', 'Lass', 'Fisher'];
const CLASS_TYPES: Record<string, string[]> = {
  Rookie: ['beast', 'swarm'], Camper: ['leaf', 'beast'], 'Picnic Pal': ['lumen', 'leaf'], Hiker: ['terra', 'brawl'], Diver: ['aqua'], Ranger: ['leaf', 'gale'],
  Scholar: ['spirit', 'lumen'], 'Ace Trainer': [], 'Swarm Keeper': ['swarm'], Biker: ['toxic', 'metal'], Kindler: ['flame'], Mystic: ['shade', 'spirit'], Rider: ['gale', 'wyrm'], Lass: ['beast', 'lumen'], Fisher: ['aqua'],
};
const FIRST = ['Ari', 'Bo', 'Cal', 'Dina', 'Eli', 'Fay', 'Gus', 'Hana', 'Ivo', 'Juno', 'Kit', 'Lev', 'Mae', 'Nico', 'Ola', 'Pip', 'Quin', 'Rae', 'Sol', 'Tam', 'Uma', 'Vic', 'Wren', 'Xan', 'Yara', 'Zed'];
const LINES = ['Our eyes met - that means a battle!', "My team's been training all week!", "I won't go easy on you!", 'Ready? Let\'s go!', "I've been waiting for a challenger like you.", 'Show me your best DBMon!', "Hey! You look strong. Battle me!", "Win or lose, it'll be fun!"];

/** Deterministic route trainer for a world position; level from distance and the player's badges. */
export function routeTrainer(x: number, z: number, badges: number, distFromSpawn: number): TrainerDef {
  const r = rngFrom(`rt:${x}:${z}`);
  const ci = Math.floor(r() * CLASSES.length);
  const cls = CLASSES[ci];
  const ts = CLASS_TYPES[cls];
  const type = ts.length ? ts[Math.floor(r() * ts.length)] : TYPE_ORDER[Math.floor(r() * TYPE_ORDER.length)];
  const base = Math.min(62, 4 + badges * 6 + Math.floor(distFromSpawn / 120));
  const size = 1 + Math.min(4, Math.floor(badges / 2) + (r() < 0.4 ? 1 : 0));
  const team = teamOf(type, size, [Math.max(2, base - 2), base + 1], `rt:${x}:${z}:${badges}`, false);
  return {
    id: `rt:${x}:${z}`, name: `${cls} ${FIRST[Math.floor(r() * FIRST.length)]}`, title: cls, npc: `trainer_${ci}`, kind: 'route', ai: badges >= 4 ? 2 : 1,
    team, reward: 120 + base * 40, quote: LINES[Math.floor(r() * LINES.length)], lose: ['You\'re really good!', 'Aww, I lost...', 'Great battle!', 'I need more training!'][Math.floor(r() * 4)],
  };
}
