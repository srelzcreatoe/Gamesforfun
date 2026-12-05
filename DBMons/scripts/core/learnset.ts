// Deterministic learnsets. The data has no per-species learnsets, so they are derived from the
// species' types and the move tiers:
//
//  * STAB pool: every move of the species' own types (tiers 1..5).
//  * Basics:   non-Beast lines also learn a Beast tier-1 "tackle" (at Lv 1), sometimes the Beast tier-1
//              status move, and one Beast tier-2 move.
//  * Coverage: 1-2 damaging moves of other types, chosen by a hash of the FAMILY key (so a whole
//              evolution line shares them) and matching the line's better attacking stat.
//  * Tier -> level bands: tier1 1-9, tier2 10-24, tier3 25-39, tier4 40-54, tier5 55-70
//    (legendary/mythic: 1-5, 6-17, 18-30, 31-43, 44-56). Moves inside a band are spread evenly,
//    weaker moves first, with a small family-hashed jitter.
//  * Lv 1 always has at least one damaging STAB move.
//  * Signature moves (move.sig) are excluded from all pools; the owner learns its own at the level
//    it evolves into its final form (legends: Lv 40).
//
// Members of a family with the same types get identical learnsets; a later stage that gains a type also
// learns that type's moves. Later stages simply keep learning the higher tiers as they level up.
// Results are cached per species key.
import { MOVES, MOVE_BY_KEY, SPECIES, SPECIES_BY_KEY, TYPE_ORDER } from './data';
import type { Move, Species, TypeKey } from './types';
import { hashString } from './rng';

export interface LearnEntry { lv: number; move: string }

type Band = [number, number];
const NORMAL_BANDS: Band[] = [[1, 9], [10, 24], [25, 39], [40, 54], [55, 70]];
const LEGEND_BANDS: Band[] = [[1, 5], [6, 17], [18, 30], [31, 43], [44, 56]];

const cache = new Map<string, LearnEntry[]>();
const familyTypeCache = new Map<string, Set<TypeKey>>();
let movesByTypeTier: Map<string, Move[]> | null = null;

/** Drops cached learnsets (only needed if species/move data is changed at runtime, e.g. in tests). */
export function clearLearnsetCache(): void {
  cache.clear();
  familyTypeCache.clear();
  movesByTypeTier = null;
}

/** True for physical/special moves (anything that is not a pure status move). */
export function isDamaging(m: Move | undefined): boolean {
  return !!m && m.cat !== 'status';
}

function typeTier(type: TypeKey, tier: number): Move[] {
  if (!movesByTypeTier) {
    movesByTypeTier = new Map();
    for (const m of MOVES) {
      if (m.sig) continue; // signature moves are only learned by their owner
      const k = m.type + tier0(m.tier);
      let arr = movesByTypeTier.get(k);
      if (!arr) movesByTypeTier.set(k, (arr = []));
      arr.push(m);
    }
  }
  return movesByTypeTier.get(type + tier0(tier)) ?? [];
}
function tier0(t: number): number {
  return Math.max(1, Math.min(5, Math.round(t || 1)));
}

/** Union of the types of every member of a family (used so coverage picks are family-wide). */
function familyTypes(famKey: string): Set<TypeKey> {
  let set = familyTypeCache.get(famKey);
  if (set) return set;
  set = new Set<TypeKey>();
  for (const s of SPECIES) if (s.family === famKey || s.key === famKey) s.types.forEach((t) => set!.add(t));
  const root = SPECIES_BY_KEY[famKey];
  if (root) root.types.forEach((t) => set!.add(t));
  familyTypeCache.set(famKey, set);
  return set;
}

/** Deterministically pick from candidates, preferring the given attack category. */
function choose(cands: Move[], physical: boolean, h: number): Move | undefined {
  if (!cands.length) return undefined;
  const want = physical ? 'physical' : 'special';
  const pref = cands.filter((m) => m.cat === want);
  const list = pref.length ? pref : cands;
  return list[h % list.length];
}

/** Rough "strength" used to order moves inside a band (weaker first, status moves interleaved). */
function strength(m: Move, famKey: string): number {
  if (m.cat === 'status') return 45 + (hashString(famKey + '#' + m.key) % 40);
  let p = m.power;
  for (const e of m.effects) {
    if (e.e === 'multi') p *= ((e.min ?? 2) + (e.max ?? 5)) / 2;
    if (e.e === 'fixed') p = 65;
  }
  return p;
}

function buildLearnset(sp: Species): LearnEntry[] {
  const famKey = sp.family && SPECIES_BY_KEY[sp.family] ? sp.family : sp.key;
  const root = SPECIES_BY_KEY[famKey] ?? sp;
  const legendary = sp.rarity === 'legendary' || sp.rarity === 'mythic';
  const bands = legendary ? LEGEND_BANDS : NORMAL_BANDS;
  const physical = root.stats.atk >= root.stats.sat;
  const fh = hashString(famKey);
  const level = new Map<string, number>();
  const set = (key: string, lv: number) => {
    const cur = level.get(key);
    if (cur === undefined || lv < cur) level.set(key, lv);
  };

  // --- Lv 1: a damaging STAB move (fallbacks keep this robust against odd data) ---------------
  let starter: Move | undefined;
  for (const tier of [1, 2, 3]) {
    for (const t of sp.types) {
      starter = choose(typeTier(t, tier).filter(isDamaging), physical, fh);
      if (starter) break;
    }
    if (starter) break;
  }
  if (!starter) starter = choose(typeTier('beast', 1).filter(isDamaging), physical, fh);
  if (!starter) starter = MOVES.find(isDamaging);
  if (starter) set(starter.key, 1);

  // --- pool of moves to spread over the tier bands ---------------------------------------------
  const pool: Move[] = [];
  for (const t of sp.types) for (let tier = 1; tier <= 5; tier++) pool.push(...typeTier(t, tier));

  if (!sp.types.includes('beast')) {
    const b1 = typeTier('beast', 1);
    const tackle = choose(b1.filter(isDamaging), physical, fh >>> 4);
    if (tackle) set(tackle.key, 1);
    const b1s = b1.filter((m) => !isDamaging(m));
    if (b1s.length && fh & 1) pool.push(b1s[(fh >>> 9) % b1s.length]);
    const b2 = typeTier('beast', 2);
    if (b2.length) pool.push(b2[(fh >>> 5) % b2.length]);
  }

  // --- coverage moves (family-wide) --------------------------------------------------------------
  const own = familyTypes(famKey);
  const covTypes = TYPE_ORDER.filter((t) => t !== 'beast' && !own.has(t));
  if (covTypes.length) {
    const nCov = 1 + ((fh >>> 12) & 1);
    const first = (fh >>> 14) % covTypes.length;
    const step = covTypes.length > 1 ? 1 + ((fh >>> 20) % (covTypes.length - 1)) : 0;
    for (let i = 0; i < nCov; i++) {
      const t = covTypes[(first + i * step) % covTypes.length];
      const tier = i === 0 ? 2 + ((fh >>> 24) & 1) : 3 + ((fh >>> 25) & 1);
      const m = choose(typeTier(t, tier).filter(isDamaging), physical, fh >>> (6 + i * 3));
      if (m) pool.push(m);
    }
  }

  // --- spread over bands ------------------------------------------------------------------------
  const byTier: Move[][] = [[], [], [], [], []];
  const seen = new Set(level.keys());
  for (const m of pool) {
    if (seen.has(m.key)) continue;
    seen.add(m.key);
    byTier[tier0(m.tier) - 1].push(m);
  }
  for (let t = 0; t < 5; t++) {
    const list = byTier[t];
    if (!list.length) continue;
    list.sort((a, b) => strength(a, famKey) - strength(b, famKey) || (a.key < b.key ? -1 : 1));
    let [lo, hi] = bands[t];
    if (t === 0) lo = Math.min(hi, lo + 2); // Lv 1 is reserved for the starting moves
    const span = hi - lo + 1;
    list.forEach((m, i) => {
      const jitter = ((hashString(famKey + ':' + m.key) % 1000) / 1000 - 0.5) * 0.6;
      const lv = Math.max(lo, Math.min(hi, lo + Math.floor(((i + 0.5 + jitter) * span) / list.length)));
      set(m.key, lv);
    });
  }

  // --- signature move: on evolving into the final form (or Lv 40 for legends) ---------------------
  if (sp.signature && MOVE_BY_KEY[sp.signature]) {
    const pre = SPECIES.find((x) => x.evolves.some((e) => e.to === sp.key && e.level));
    const evoLv = pre?.evolves.find((e) => e.to === sp.key)?.level;
    set(sp.signature, evoLv ?? (legendary ? 40 : 45));
  }

  const out: LearnEntry[] = [];
  level.forEach((lv, move) => out.push({ lv, move }));
  out.sort((a, b) => a.lv - b.lv || strength(MOVE_BY_KEY[a.move], famKey) - strength(MOVE_BY_KEY[b.move], famKey) || (a.move < b.move ? -1 : 1));
  return out;
}

/** Full learnset of a species, sorted by level. Unknown species -> []. Do not mutate the result. */
export function getLearnset(speciesKey: string): LearnEntry[] {
  let ls = cache.get(speciesKey);
  if (ls) return ls;
  const sp = SPECIES_BY_KEY[speciesKey];
  if (!sp) return [];
  ls = buildLearnset(sp);
  cache.set(speciesKey, ls);
  return ls;
}

/** Every move key learnable at or below `lv`, oldest first (e.g. for a move-relearner menu). */
export function learnableUpTo(speciesKey: string, lv: number): string[] {
  return getLearnset(speciesKey).filter((e) => e.lv <= Math.max(1, lv)).map((e) => e.move);
}

/**
 * The moveset a freshly generated mon of this level knows: the last 4 learnable moves, but keeping
 * at least two damaging moves when it has learned that many (always at least one): the most recent
 * older damaging moves replace the oldest status moves. Returned in learn order.
 */
export function movesAtLevel(speciesKey: string, lv: number): string[] {
  const keys = learnableUpTo(speciesKey, lv);
  const dmg = (k: string) => isDamaging(MOVE_BY_KEY[k]);
  const out = keys.slice(-4);
  const want = Math.min(2, keys.filter(dmg).length);
  for (let i = keys.length - 1; i >= 0 && out.filter(dmg).length < want; i--) {
    const k = keys[i];
    if (!dmg(k) || out.includes(k)) continue;
    const j = out.findIndex((x) => !dmg(x)); // oldest status move
    if (j < 0) break;
    out.splice(j, 1);
    out.push(k);
  }
  const order = new Map(keys.map((k, i) => [k, i]));
  return out.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
}

/** Moves first learned exactly at `lv`. */
export function newMovesAt(speciesKey: string, lv: number): string[] {
  return getLearnset(speciesKey).filter((e) => e.lv === lv).map((e) => e.move);
}
