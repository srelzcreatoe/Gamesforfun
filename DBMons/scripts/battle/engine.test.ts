// Tests for the DBMon core (rng, learnsets, mon progression) and the battle engine.
// Bundled and run in node by tools/test-battle.mjs:  node tools/test-battle.mjs [fuzzCount]
// No Node APIs are used here; output goes through the `log` callback.
import { ITEMS, MOVES, MOVE_BY_KEY, SPECIES, SPECIES_BY_ID, SPECIES_BY_KEY, TYPES, TYPE_ORDER, ABILITIES } from '../core/data';
import type { Evolution, MonData, Move, MoveEffect, Species, Status, TypeKey } from '../core/types';
import { mulberry32, pick, randInt } from '../core/rng';
import type { Rng } from '../core/rng';
import { clearLearnsetCache, getLearnset, isDamaging, learnableUpTo, movesAtLevel, newMovesAt } from '../core/learnset';
import {
  addEvs, calcStats, canEvolve, formName, evolve, gainXp, healFull, learnMove, levelForXp, makeMon, maxHp, moveMaxPp, typeEffect,
  xpForLevel, xpYield,
} from '../core/mon';
import {
  Battle, BASH_SLOT, captureProbability, captureValue, xpForDefeat,
} from './engine';
import type { Action, BattleEvent, Side, SideInit, BattleOpts } from './engine';
import HUDL from '../../data/hud_layout.json';
import { hudRecord, plateOf, battleForm, partyForm, summaryForm, starterForm, FORMS, moveTooltip, isCustomScreen, dialogForm, menuPage, BATTLE_FORM_TITLE } from '../core/uicodec';

// ================================================================================================
// Mini test harness
// ================================================================================================

let passed = 0;
let failed = 0;
const failures: string[] = [];
let current = '';

function check(cond: boolean, name: string, detail?: unknown): void {
  if (cond) passed++;
  else {
    failed++;
    let d = '';
    if (detail !== undefined) {
      try {
        d = ' :: ' + JSON.stringify(detail);
      } catch {
        d = ' :: ' + String(detail);
      }
    }
    failures.push(`[${current}] ${name}${d}`);
  }
}
function near(a: number, b: number, tol: number): boolean {
  return Math.abs(a - b) <= tol;
}
function section(name: string, fn: () => void): void {
  current = name;
  try {
    fn();
  } catch (e) {
    failed++;
    const err = e as Error;
    failures.push(`[${name}] threw: ${err && err.stack ? err.stack : String(e)}`);
  }
}

// ================================================================================================
// Fixtures
// ================================================================================================

const LOOK = { plan: 'quad', build: 'normal', head: 'normal', colors: {}, pattern: 'plain', eyes: 'round', mouth: 'smile' };

function species(
  key: string, types: TypeKey[], abilities: string[], st: number[], evolves: Evolution[] = [],
  stage = 1, family = key, rarity: Species['rarity'] = 'common', growth: Species['growth'] = 'medium',
): Species {
  return {
    id: 0, key, name: key.charAt(0).toUpperCase() + key.slice(1), types,
    stats: { hp: st[0], atk: st[1], def: st[2], sat: st[3], sdf: st[4], spd: st[5] },
    abilities, evolves, stage, family, catchRate: 120, xp: 60 + stage * 60, growth, rarity, habitats: ['plains'],
    time: 'any', levels: [3, 10], height: 1, weight: 10, move: 'walk', ride: 'none', dex: 'Test creature for unit tests.',
    look: LOOK,
  };
}

/** Small original fixture used only when data/species.json is missing or empty. */
const FIXTURE: Species[] = [
  species('cindercub', ['flame'], ['blaze_heart', 'ember_coat'], [45, 55, 40, 50, 40, 60], [{ to: 'cinderhound', level: 16 }], 1, 'cindercub', 'starter'),
  species('cinderhound', ['flame'], ['blaze_heart', 'ember_coat'], [60, 75, 55, 65, 55, 80], [{ to: 'pyrewolf', level: 36 }], 2, 'cindercub', 'starter'),
  species('pyrewolf', ['flame', 'shade'], ['blaze_heart', 'menace'], [80, 105, 75, 90, 70, 100], [], 3, 'cindercub', 'starter'),
  species('tusklet', ['aqua'], ['tide_heart', 'sponge'], [55, 45, 50, 55, 50, 40], [{ to: 'tuskwave', item: 'aqua_crystal' }], 1, 'tusklet'),
  species('tuskwave', ['aqua', 'frost'], ['tide_heart', 'thick_hide'], [90, 75, 85, 90, 85, 60], [], 2, 'tusklet'),
  species('mossfawn', ['leaf'], ['verdant_heart', 'regrowth'], [50, 45, 45, 55, 55, 55], [{ to: 'groveelk', friendship: true }], 1, 'mossfawn', 'uncommon'),
  species('groveelk', ['leaf', 'lumen'], ['regrowth', 'radiant'], [85, 80, 80, 95, 95, 85], [], 2, 'mossfawn', 'uncommon'),
  species('skyfinch', ['gale'], ['keen_eye', 'swift'], [40, 50, 40, 40, 40, 75]),
  species('gloomwisp', ['spirit'], ['hover', 'dread'], [50, 40, 45, 80, 70, 65], [], 1, 'gloomwisp', 'rare'),
  species('cragtitan', ['terra', 'metal'], ['steadfast', 'rock_head'], [90, 110, 130, 50, 70, 30], [], 1, 'cragtitan', 'rare', 'slow'),
  species('stormwyrm', ['wyrm', 'volt'], ['regal', 'conductor'], [100, 120, 95, 125, 95, 110], [], 1, 'stormwyrm', 'legendary', 'slow'),
  species('mothwisp', ['swarm', 'spirit'], ['hive_heart', 'serene'], [55, 50, 50, 70, 70, 70]),
  species('voltpup', ['volt'], ['storm_heart', 'static_coat'], [45, 60, 40, 55, 40, 80], [{ to: 'voltmastiff', level: 22 }], 1, 'voltpup', 'common', 'fast'),
  species('voltmastiff', ['volt', 'brawl'], ['grit', 'static_coat'], [75, 100, 70, 70, 65, 95], [], 2, 'voltpup', 'common', 'fast'),
];

function installFixtureIfNeeded(): boolean {
  if (SPECIES.length > 0) return false;
  FIXTURE.forEach((s, i) => {
    s.id = i + 1;
    SPECIES.push(s);
    SPECIES_BY_KEY[s.key] = s;
    SPECIES_BY_ID[s.id] = s;
  });
  clearLearnsetCache();
  return true;
}

/** Test-only species (registered in SPECIES_BY_KEY only, never in SPECIES). */
function tsp(ability: string, types: TypeKey[] = ['beast'], base = 100): string {
  const key = `zz_${ability || 'none'}_${types.join('_')}_${base}`;
  if (!SPECIES_BY_KEY[key]) SPECIES_BY_KEY[key] = species(key, types, ability ? [ability] : [], [base, base, base, base, base, base]);
  return key;
}

function tmove(key: string, type: TypeKey, cat: Move['cat'], power: number, effects: MoveEffect[], extra: Partial<Move> = {}): string {
  MOVE_BY_KEY[key] = {
    key, name: key, type, cat, power, acc: 0, pp: 999, prio: 0, tier: 1, contact: false, effects, fx: 'tackle', desc: 'test move', ...extra,
  };
  return key;
}

const ZZ_WAIT = tmove('zz_wait', 'beast', 'status', 0, []);
const ZZ_SLEEP = tmove('zz_sleep', 'spirit', 'status', 0, [{ e: 'sleep', chance: 100 }]);
const ZZ_CONFUSE = tmove('zz_confuse', 'spirit', 'status', 0, [{ e: 'confuse', chance: 100 }]);
const ZZ_FLINCH = tmove('zz_flinch', 'brawl', 'physical', 10, [{ e: 'flinch', chance: 100 }]);
const ZZ_TAP = tmove('zz_tap', 'brawl', 'physical', 20, [], { contact: true });
const ZZ_POISON10 = tmove('zz_poison10', 'brawl', 'physical', 1, [{ e: 'poison', chance: 10 }]);
const ZZ_NUKE = tmove('zz_nuke', 'brawl', 'physical', 250, []);

/** A mon with perfect IVs, no EVs, neutral nature and exactly the given moves. */
function tmon(sp: string, lv: number, moves: string[], nick?: string): MonData {
  const m = makeMon(sp, lv, { rng: mulberry32(7), nat: 20, shiny: false });
  m.iv = [31, 31, 31, 31, 31, 31];
  m.ev = [0, 0, 0, 0, 0, 0];
  m.ab = 0;
  m.mv = moves.map((k) => ({ k, pp: moveMaxPp(k) }));
  m.hp = maxHp(m);
  m.st = '';
  m.sc = 0;
  if (nick) m.nick = nick;
  return m;
}

function duel(a: MonData | MonData[], b: MonData | MonData[], seed = 1, opts: BattleOpts = {}, extraA: Partial<SideInit> = {}, extraB: Partial<SideInit> = {}): Battle {
  const bt = new Battle(
    { name: 'P', party: Array.isArray(a) ? a : [a], ai: 1, ...extraA },
    { name: 'F', party: Array.isArray(b) ? b : [b], ai: 1, ...extraB },
    { rng: mulberry32(seed), ...opts },
  );
  bt.start();
  return bt;
}
const mv = (slot: number): Action => ({ kind: 'move', slot });
/** Reads status without TS narrowing from earlier assignments (the battle mutates it). */
const stOf = (m: MonData): Status => m.st;
/** Refills PP of both active mons (long statistical loops would otherwise run dry). */
function refill(bt: Battle): void {
  for (const s of [0, 1] as Side[]) for (const x of bt.activeMon(s).mv) x.pp = moveMaxPp(x.k);
}
const msgs = (ev: BattleEvent[]): string[] => ev.filter((e): e is Extract<BattleEvent, { t: 'msg' }> => e.t === 'msg').map((e) => e.text);
function count(ev: BattleEvent[], pred: (e: BattleEvent) => boolean): number {
  let n = 0;
  for (const e of ev) if (pred(e)) n++;
  return n;
}

// ================================================================================================
// Tests
// ================================================================================================

function testTypeChart(): void {
  check(typeEffect('aqua', ['flame']) === 2, 'aqua > flame');
  check(typeEffect('flame', ['aqua']) === 0.5, 'flame < aqua');
  check(typeEffect('volt', ['terra']) === 0, 'volt immune terra');
  check(typeEffect('beast', ['spirit']) === 0, 'beast immune spirit');
  check(typeEffect('wyrm', ['lumen']) === 0, 'wyrm immune lumen');
  check(typeEffect('toxic', ['metal']) === 0, 'toxic immune metal');
  check(typeEffect('frost', ['terra', 'gale']) === 4, 'frost 4x terra/gale');
  check(typeEffect('leaf', ['flame', 'metal']) === 0.25, 'leaf 0.25x flame/metal');
  check(typeEffect('flame', ['leaf', 'aqua']) === 1, 'flame neutral leaf/aqua');
  check(typeEffect('terra', ['volt', 'gale']) === 0, 'immunity dominates dual type');
  check(typeEffect('brawl', ['beast']) === 2, 'brawl > beast');
  check(typeEffect('beast', ['beast']) === 1, 'beast neutral');
  for (const t of TYPE_ORDER) {
    const info = TYPES[t];
    for (const d of [...info.strong, ...info.weak, ...info.immune]) check(TYPE_ORDER.includes(d), `type ref ${t}->${d}`);
  }
}

function testStats(): void {
  const sp = tsp('');
  const m = tmon(sp, 50, ['body_bump']);
  let s = calcStats(m);
  check(s.hp === 175 && s.atk === 120 && s.def === 120 && s.spd === 120, 'Lv50 base100 IV31 neutral', s);
  m.nat = 0; // Fierce: +atk -def
  s = calcStats(m);
  check(s.atk === 132 && s.def === 108 && s.sat === 120, 'nature +10%/-10%', s);
  m.nat = 20;
  m.lv = 100;
  m.ev = [252, 0, 0, 0, 0, 0];
  check(maxHp(m) === 404, 'Lv100 252 HP EVs', maxHp(m));
  m.lv = 1;
  m.iv = [0, 0, 0, 0, 0, 0];
  m.ev = [0, 0, 0, 0, 0, 0];
  s = calcStats(m);
  check(s.hp === 13 && s.atk === 7, 'Lv1 IV0', s);
  // monotonic in level for every real species
  for (const spc of SPECIES) {
    const a = makeMon(spc.key, 10, { rng: mulberry32(3), nat: 20 });
    const b = { ...a, lv: 60 };
    const sa = calcStats(a), sb = calcStats(b);
    check(sb.hp > sa.hp && sb.atk > sa.atk, `stats grow with level ${spc.key}`);
  }
}

function testMakeMon(): void {
  const rng = mulberry32(99);
  const uids = new Set<string>();
  let shinies = 0;
  for (let i = 0; i < 600; i++) {
    const spc = pick(rng, SPECIES);
    const m = makeMon(spc.key, randInt(rng, 1, 100), { rng, shinyOdds: 8 });
    uids.add(m.uid);
    if (m.shiny) shinies++;
    check(m.iv.length === 6 && m.iv.every((v) => v >= 0 && v <= 31 && Number.isInteger(v)), 'IVs 0..31');
    check(m.mv.length >= 1 && m.mv.length <= 4, 'moves 1..4', m.mv);
    check(m.mv.every((x) => MOVE_BY_KEY[x.k] && x.pp === MOVE_BY_KEY[x.k].pp), 'moves exist with full PP');
    check(m.mv.some((x) => isDamaging(MOVE_BY_KEY[x.k])), 'has a damaging move');
    check(m.hp === maxHp(m) && m.fr === 70 && m.st === '', 'full hp, fr 70, healthy');
    check(m.ab >= 0 && m.ab < Math.max(1, spc.abilities.length), 'ability slot valid');
    check(m.xp === xpForLevel(spc.growth, m.lv), 'xp matches level');
    check(/^[0-9a-z]+$/.test(m.uid), 'uid base36');
    check(m.nat >= 0 && m.nat < 25, 'nature index');
  }
  check(uids.size === 600, 'uids unique', uids.size);
  check(shinies > 30 && shinies < 130, 'shinyOdds 1/8 honored', shinies);
  const forced = makeMon(SPECIES[0].key, 5, { shiny: true, ot: 'Alex', cap: 'prime_capsule', nat: 3 });
  check(forced.shiny && forced.ot === 'Alex' && forced.cap === 'prime_capsule' && forced.nat === 3, 'makeMon opts');
}

function testXp(): void {
  check(xpForLevel('medium', 10) === 1000 && xpForLevel('fast', 10) === 800 && xpForLevel('slow', 10) === 1250, 'growth curves');
  check(xpForLevel('medium', 1) === 0, 'Lv1 = 0 xp');
  for (const g of ['fast', 'medium', 'slow'] as const) {
    for (let lv = 1; lv <= 100; lv++) {
      check(levelForXp(g, xpForLevel(g, lv)) === lv, `levelForXp inverse ${g} ${lv}`);
      if (lv > 1) check(xpForLevel(g, lv) > xpForLevel(g, lv - 1), `monotonic ${g} ${lv}`);
    }
  }
  const spc = SPECIES.find((s) => s.evolves.some((e) => e.level !== undefined))!;
  const evo = spc.evolves.find((e) => e.level !== undefined)!;
  const m = makeMon(spc.key, Math.max(1, evo.level! - 2), { rng: mulberry32(5) });
  const startLv = m.lv;
  const r = gainXp(m, xpForLevel(spc.growth, evo.level!) - m.xp);
  check(m.lv === evo.level, 'gainXp reaches level', { lv: m.lv, want: evo.level });
  check(r.levelsGained.length === evo.level! - startLv && r.levelsGained[r.levelsGained.length - 1] === m.lv, 'levelsGained', r);
  check(r.evolveTo === evo.to || canEvolve(m, { kind: 'level' }) === r.evolveTo, 'evolveTo reported', r);
  check(m.hp <= maxHp(m) && m.hp > 0, 'hp grows within max');
  check(r.learned.every((k) => r.newMoves.includes(k) && m.mv.some((x) => x.k === k)), 'learned subset of newMoves');
  // XP yield
  const foe = makeMon(spc.key, 20, { rng: mulberry32(1) });
  check(xpYield(foe, true) === Math.floor(xpYield(foe, false) * 1.5) || Math.abs(xpYield(foe, true) - xpYield(foe, false) * 1.5) <= 1, 'trainer bonus 1.5x');
  check(xpForDefeat(foe, false, 2) === Math.floor(xpYield(foe, false) / 2), 'xp split');
  // EVs
  const t = makeMon(spc.key, 30, { rng: mulberry32(2) });
  const before = t.ev.reduce((a, b) => a + b, 0);
  addEvs(t, spc.key);
  check(t.ev.reduce((a, b) => a + b, 0) > before, 'addEvs adds');
  for (let i = 0; i < 400; i++) addEvs(t, spc.key);
  check(t.ev.every((v) => v <= 252) && t.ev.reduce((a, b) => a + b, 0) <= 510, 'EV caps', t.ev);
  // learnMove
  const lm = tmon(tsp(''), 20, ['body_bump', 'snap_lunge', 'claw_flick', 'fang_rush']);
  check(!learnMove(lm, 'ember_nip_not_real'), 'unknown move rejected');
  check(!learnMove(lm, 'body_bump', 0), 'known move rejected');
  check(!learnMove(lm, 'hoof_stamp'), 'full moveset needs a slot');
  check(learnMove(lm, 'hoof_stamp', 2) && lm.mv[2].k === 'hoof_stamp', 'replace slot');
  // healFull
  lm.hp = 1;
  lm.st = 'brn';
  lm.mv[0].pp = 0;
  healFull(lm);
  check(lm.hp === maxHp(lm) && stOf(lm) === '' && lm.mv[0].pp === moveMaxPp(lm.mv[0].k), 'healFull');
}

function learnableDamaging(sp: string, lv: number): number {
  return learnableUpTo(sp, lv).filter((k) => isDamaging(MOVE_BY_KEY[k])).length;
}

function testUI(): void {
  const width = (defs: (string | number)[][]) => defs.reduce((a, d) => a + Number(d[1]), 0);
  const textLen = HUDL.hud.prefix.length + width(HUDL.hud.text);
  const offs: Record<string, [number, number]> = {};
  { let at = HUDL.hud.prefix.length; for (const [k, w] of HUDL.hud.text as [string, number][]) { offs[k] = [at, w]; at += w; } }
  /** what a HUD label shows: the field slice without its '~' padding (as the JSON UI expression does) */
  const field = (rec: string, k: string) => rec.slice(offs[k][0], offs[k][0] + offs[k][1]).split('~').join('');
  const speciesKeys = new Set(SPECIES.map((s) => s.key));
  /** every token must be one the generated HUD has a static image (or panel) for */
  const tokenOk = (t: string) => /^(D|P|Q|B|L|N|bp=(gold|red|blue|purple|green|grey)|o[0-5]|x[0-5]|[af]x|[af]m|f[0-5]=[naf]|[af]g=[mf]|[af]d[0-5]=[oxse])$/.test(t)
    || (/^(p[0-5]|[af]p)=(.+)$/.test(t) && speciesKeys.has(t.split('=')[1]))
    || /^(h[0-5]|[af]h)=(0\d|1\d|20)$/.test(t) || /^(s[0-5]|[af]s)=(fnt|brn|psn|tox|par|slp|frz)$/.test(t);
  const sts: Status[] = ['', 'brn', 'psn', 'tox', 'par', 'slp', 'frz'];
  const rng = mulberry32(99);
  const all = SPECIES.map((sp) => {
    const m = makeMon(sp.key, 1 + (sp.id % 100), { rng });
    m.st = sts[sp.id % 7];
    if (sp.id % 5 === 0) m.hp = 0;
    m.shiny = sp.id % 3 === 0;
    if (sp.mega) m.fm = 1;
    if (sp.id % 4 === 0) m.nick = 'Ünïcode~|§cNick';
    return m;
  });
  for (let i = 0; i < all.length; i += 6) {
    const team = all.slice(i, i + 6);
    for (const theme of ['l', 'd'] as const) {
      const pr = hudRecord({ theme, party: { mons: team, outUid: team[0].uid, quest: { title: 'Ch.1 Whispers | ~ in the Grove', goal: 'Talk to Professor Quill  38m N' } } });
      const toks = pr.slice(textLen + 1, -1).split('|');
      check(pr.startsWith(HUDL.hud.prefix) && pr.charAt(textLen) === '|' && pr.endsWith('|') && /^[\x20-\x7e]*$/.test(pr), 'HUD record fixed ASCII + token list', pr.slice(0, 80));
      check(toks.every(tokenOk), 'party tokens all have an image', toks.filter((t) => !tokenOk(t)));
      check(toks.includes('P') && toks.includes('Q') && !toks.includes('B') && (theme === 'd') === toks.includes('D'), 'party mode tokens', toks.slice(0, 4));
      check(team.every((m, k) => toks.includes(`p${k}=${m.sp}`) && toks.includes(`o${k}`)), 'party portraits by token');
      check(field(pr, 'n0').length > 0 && field(pr, 'l0') === `Lv.${team[0].lv}` && field(pr, 'qt') === 'Ch.1 Whispers   in the Grove', 'party text fields', [field(pr, 'n0'), field(pr, 'qt')]);
      check(!/\|[^|]*[~§][^|]*\|/.test(pr.slice(textLen)), 'no padding / colour codes in tokens');
      const bn = hudRecord({ theme, banner: '§d§lMega Dracolossus\n§eMega Evolution!' });
      check(field(bn, 'bt') === 'Mega Dracolossus' && field(bn, 'bc') === 'd' && field(bn, 'bs') === 'Mega Evolution!' && bn.includes('|N|') && bn.includes('|bp=purple|'), 'banner fields', bn.slice(0, 120));
      check(plateOf('6') === 'gold' && plateOf('c') === 'red', 'banner plates');
      const empty = hudRecord({ theme: 'l' });
      check(empty.length === textLen + 2 && !empty.includes('|N|') && !empty.includes('|P|'), 'empty record keeps the prefix only', empty.length);
      const a = { mon: team[0], team, stages: { atk: 6, def: -6, sat: 2, sdf: -1, spd: 3, acc: -2, eva: 1 }, foe: false, wild: false };
      const f = { mon: team[team.length - 1], team, foe: true, wild: i % 12 === 0 };
      const br = hudRecord({ theme, party: { mons: team, outUid: team[0].uid }, battle: { ally: a, foe: f, turn: 123, trainer: 'Elite Council Member With A Long Name', log: ['§fLine 1', '§6Line 2 ✦', 'L3', 'L4', 'L5', '§cLine 6'] } });
      const bt = br.slice(textLen + 1, -1).split('|');
      check(/^[\x20-\x7e]*$/.test(br) && bt.every(tokenOk), 'battle tokens all have an image', bt.filter((t) => !tokenOk(t)));
      check(bt.includes('B') && bt.includes('L') && !bt.includes('P') && bt.includes(`ap=${a.mon.sp}`) && bt.includes(`fp=${f.mon.sp}`), 'battle mode tokens (party column hidden)', bt.slice(0, 6));
      check(field(br, 'g4') === 'cLine 6' && field(br, 'g0') === '6Line 2' && field(br, 'turn') === 'Turn 123', 'battle log lines (colour + text)', [field(br, 'g0'), field(br, 'g4')]);
      check(f.wild === !bt.some((t) => t.startsWith('fd')), 'team dots only for trainers');
      const fm = battleForm({ theme, ally: a, foe: f, turn: 3, log: [], prompt: 'x', phase: 'moves', trainerBattle: true, moves: team[0].mv.map((x) => ({ key: x.k, pp: x.pp, eff: 2, dmg: [10, 12] as [number, number] })), mega: 'on' });
      check(fm.buttons.length === FORMS.battle.count && fm.title === 'dbm.battle.moves', 'battle form size/title');
      check(fm.buttons.slice(0, team[0].mv.length).every((b) => !!b.icon && b.text.length > 0), 'move buttons have card + text');
      const pf = partyForm(team, { theme, header: 'Party' });
      check(pf.buttons.length === FORMS.party.count && pf.buttons.slice(0, team.length).every((b) => b.icon?.startsWith('textures/dbm/p/')), 'party form portraits');
      for (const tab of ['info', 'moves', 'stats'] as const) {
        const sf = summaryForm(team[1] ?? team[0], { theme, tab, actions: ['A', 'B', '', 'D', 'E'], canPrev: true, canNext: false });
        check(sf.buttons.length === FORMS.summary.count && sf.title === `dbm.summary.${tab}` && sf.buttons[FORMS.summary.next].text === '', 'summary form', sf.title);
      }
    }
  }
  const starters = SPECIES.filter((s) => s.rarity === 'starter' && s.stage === 1).map((s) => s.key);
  const sf = starterForm(starters, 0, 'l');
  check(starters.length <= FORMS.starter.ntiles && sf.buttons.length === FORMS.starter.count, 'starters fit the grid', starters.length);
  // custom-layout screens must never be re-wrapped as Pad menu pages (that broke the starter pick in 1.1.28)
  const custom = [sf.title, partyForm([], { theme: 'l', header: 'Party' }).title, summaryForm(tmon(starters[0], 5, []), { theme: 'l', tab: 'info', actions: [], canPrev: false, canNext: false }).title,
    dialogForm({ name: 'Rook', pic: 'x', faction: 'rival' }).title, BATTLE_FORM_TITLE('menu'), BATTLE_FORM_TITLE('moves'), menuPage('a', 'Pad', [{ text: 'x' }], 0).title];
  for (const t of custom) check(isCustomScreen(t), 'custom screen passes through unchanged', t);
  check(!isCustomScreen('§lChoose your partner') && !isCustomScreen('DBMon Pad'), 'plain menus get the Pad look');
  // the starter loop: tapping a tile selects it, GO confirms, X closes
  for (let i = 0; i < starters.length; i++) check(i < FORMS.starter.go && i !== FORMS.starter.close, 'starter tile index is a tile', i);
  check(FORMS.starter.go === FORMS.starter.ntiles && FORMS.starter.close !== FORMS.starter.go, 'starter GO and close are separate buttons');
  check(MOVES.every((m) => moveTooltip({ key: m.key, pp: m.pp, eff: 1 }).split('\n').length <= 10), 'tooltips fit');
}

function testMega(): void {
  const megaSp = SPECIES.find((x) => x.mega && x.key === 'haloback') ?? SPECIES.find((x) => x.mega);
  if (!megaSp) { check(true, 'no mega species in data'); return; }
  const plain = SPECIES.find((x) => !x.mega && x.stage === 3) ?? SPECIES[0];
  const dmg = (k: string) => k;
  const learn = (sp: string) => movesAtLevel(sp, 60).map(dmg);
  // without a ring: never Mega Evolves, even when asked
  let bt = duel(tmon(megaSp.key, 60, learn(megaSp.key)), tmon(plain.key, 60, learn(plain.key)), 3);
  check(!bt.canMega(0), 'no ring -> cannot mega');
  let ev = bt.turn({ kind: 'move', slot: 0, mega: true }, mv(0));
  check(!ev.some((e) => e.t === 'mega') && !bt.activeMon(0).fm, 'no ring -> no mega event');
  // with a ring: mega before moves, stats change, once per battle
  const me = tmon(megaSp.key, 60, learn(megaSp.key));
  const before = calcStats(me);
  bt = duel(me, tmon(plain.key, 60, learn(plain.key)), 3, {}, { megaRing: true });
  check(bt.canMega(0), 'ring -> can mega');
  ev = bt.turn({ kind: 'move', slot: 0, mega: true }, mv(0));
  const i = ev.findIndex((e) => e.t === 'mega');
  const firstMove = ev.findIndex((e) => e.t === 'move');
  check(i >= 0 && (firstMove < 0 || i < firstMove), 'mega happens before any move', { i, firstMove });
  check(me.fm === 1, 'form set');
  const after = calcStats(me);
  check(after.atk + after.def + after.sat + after.sdf + after.spd > before.atk + before.def + before.sat + before.sdf + before.spd, 'mega raises stats', { before, after });
  check(!bt.canMega(0), 'only once per battle');
  check(formName(me) === megaSp.mega!.name, 'form name');
  me.fm = 0;
  check(calcStats(me).atk === before.atk, 'revert restores stats');
  // AI with a ring Mega Evolves its mon
  const foe = tmon(megaSp.key, 60, learn(megaSp.key));
  bt = duel(tmon(plain.key, 60, learn(plain.key)), foe, 5, {}, {}, { megaRing: true, ai: 2 });
  ev = bt.turn(mv(0), bt.chooseAI(1));
  check(ev.some((e) => e.t === 'mega' && e.side === 1), 'AI uses mega');
}

function testLearnsets(): void {
  for (const spc of SPECIES) {
    const ls = getLearnset(spc.key);
    check(ls.length > 0, `learnset non-empty ${spc.key}`);
    check(ls.every((e) => !!MOVE_BY_KEY[e.move]), `move keys exist ${spc.key}`);
    check(ls.every((e, i) => i === 0 || ls[i - 1].lv <= e.lv), `sorted ${spc.key}`);
    check(new Set(ls.map((e) => e.move)).size === ls.length, `no duplicates ${spc.key}`);
    check(ls.some((e) => e.lv === 1 && isDamaging(MOVE_BY_KEY[e.move])), `damaging move at Lv1 ${spc.key}`);
    check(ls.filter((e) => e.lv <= 30).length >= 4, `>=4 moves by Lv30 ${spc.key}`, ls.filter((e) => e.lv <= 30).length);
    check(ls.every((e) => e.lv >= 1 && e.lv <= 70), `levels in range ${spc.key}`);
    const stab = ls.filter((e) => spc.types.includes(MOVE_BY_KEY[e.move].type));
    check(stab.length >= 8, `has STAB moves ${spc.key}`, stab.length);
    for (const lv of [1, 5, 20, 45, 100]) {
      const set = movesAtLevel(spc.key, lv);
      check(set.length >= 1 && set.length <= 4 && set.filter((k) => isDamaging(MOVE_BY_KEY[k])).length >= Math.min(2, learnableDamaging(spc.key, lv)), `movesAtLevel ${spc.key} ${lv}`, set);
    }
    check(newMovesAt(spc.key, 1).length >= 1, `newMovesAt(1) ${spc.key}`);
    // family members with identical types share the exact learnset (apart from a signature move)
    const root = SPECIES_BY_KEY[spc.family];
    const noSig = (l: typeof ls) => JSON.stringify(l.filter((e) => !MOVE_BY_KEY[e.move].sig));
    if (root && root.key !== spc.key && root.types.join() === spc.types.join()) {
      check(noSig(getLearnset(root.key)) === noSig(ls), `family shares learnset ${spc.key}`);
    }
    // signature moves: only the owner learns them, the owner always does
    check(ls.every((e) => !MOVE_BY_KEY[e.move].sig || MOVE_BY_KEY[e.move].sig === spc.key), `no foreign signature ${spc.key}`);
    if (spc.signature) check(ls.some((e) => e.move === spc.signature), `learns its signature ${spc.key}`);
  }
  check(getLearnset('nope_not_real').length === 0, 'unknown species -> []');
  check(getLearnset(SPECIES[0].key) === getLearnset(SPECIES[0].key), 'cached');
}

function testEvolutions(): void {
  let n = 0;
  for (const spc of SPECIES) {
    for (const e of spc.evolves) {
      n++;
      check(!!SPECIES_BY_KEY[e.to], `evolution target exists ${spc.key}->${e.to}`);
      const m = makeMon(spc.key, 5, { rng: mulberry32(11) });
      if (e.level !== undefined) {
        m.lv = e.level;
        check(canEvolve(m, { kind: 'level' }) !== null, `level evo at ${e.level} ${spc.key}`);
        if (spc.evolves.length === 1) check(canEvolve(m, { kind: 'level' }) === e.to, `level evo target ${spc.key}`);
        m.lv = e.level - 1;
        if (!spc.evolves.some((x) => x.level !== undefined && x.level <= m.lv)) check(canEvolve(m, { kind: 'level' }) === null, `no evo below level ${spc.key}`);
        check(canEvolve(m, { kind: 'item', item: 'flame_crystal_x' }) === null, `wrong item ${spc.key}`);
      }
      if (e.item !== undefined) {
        check(canEvolve(m, { kind: 'item', item: e.item }) === e.to, `item evo ${spc.key} ${e.item}`);
        check(canEvolve(m, { kind: 'level' }) === null || spc.evolves.some((x) => x.level !== undefined), `item evo not by level ${spc.key}`);
      }
      if (e.friendship) {
        m.fr = 219;
        check(canEvolve(m, { kind: 'friendship' }) === null, `friendship 219 ${spc.key}`);
        m.fr = 220;
        check(canEvolve(m, { kind: 'friendship' }) === e.to, `friendship 220 ${spc.key}`);
      }
      // evolve keeps HP ratio and recalculates
      const ev = makeMon(spc.key, Math.max(5, e.level ?? 30), { rng: mulberry32(12) });
      ev.hp = Math.max(1, Math.floor(maxHp(ev) / 2));
      const r = evolve(ev, e.to);
      check(ev.sp === e.to && r.from === spc.key && r.to === e.to, `evolve species ${spc.key}`);
      check(near(ev.hp / maxHp(ev), 0.5, 0.05), `evolve keeps HP ratio ${spc.key}`, { hp: ev.hp, max: maxHp(ev) });
      check(ev.mv.length <= 4 && r.newMoves.every((k) => !!MOVE_BY_KEY[k]), `evolve moves ${spc.key}`);
    }
    if (!spc.evolves.length) {
      const m = makeMon(spc.key, 100, { rng: mulberry32(13) });
      m.fr = 255;
      check(canEvolve(m, { kind: 'level' }) === null && canEvolve(m, { kind: 'friendship' }) === null, `final form ${spc.key}`);
    }
  }
  check(n > 0, 'some evolutions tested', n);
}

function testDamage(): void {
  const sp = tsp('');
  const a = tmon(sp, 50, ['body_bump'], 'Alpha');
  const b = tmon(sp, 50, [ZZ_WAIT], 'Beta');
  const bt = duel(a, b, 42);
  const r = bt.damageRange(0, 'body_bump');
  // base = floor(floor(22*40*120/120)/50)+2 = 19; STAB 1.5 -> [floor(19*.85*1.5), floor(19*1.5)]
  check(r.min === 24 && r.max === 28 && r.eff === 1, 'damageRange formula', r);
  const seen = new Set<number>();
  let crits = 0, hits = 0;
  for (let i = 0; i < 3000; i++) {
    b.hp = maxHp(b);
    refill(bt);
    const ev = bt.turn(mv(0), mv(0));
    for (const e of ev) {
      if (e.t === 'damage' && e.side === 1 && e.src === 'move') {
        hits++;
        if (e.crit) {
          crits++;
          check(e.amount >= 36 && e.amount <= 42, 'crit range', e.amount);
        } else {
          check(e.amount >= r.min && e.amount <= r.max, 'damage in range', e.amount);
          seen.add(e.amount);
        }
      }
    }
  }
  check(seen.size === r.max - r.min + 1, 'all damage values occur', [...seen]);
  check(near(crits / hits, 1 / 24, 0.015), 'crit rate ~1/24', crits / hits);
  // super effective, resisted, immune
  const terra = tsp('', ['terra']);
  const bt2 = duel(tmon(sp, 50, ['body_bump', 'flash_jab', 'tidal_lash']), tmon(terra, 50, [ZZ_WAIT]), 1);
  check(bt2.damageRange(0, 'body_bump').eff === 0.5, 'beast resisted by terra');
  check(bt2.damageRange(0, 'flash_jab').eff === 2, 'brawl super vs terra');
  const spirit = tsp('', ['spirit']);
  const bt3 = duel(tmon(sp, 50, ['body_bump']), tmon(spirit, 50, [ZZ_WAIT], 'Ghosty'), 1);
  const ev3 = bt3.turn(mv(0), mv(0));
  check(ev3.some((e) => e.t === 'immune' && e.side === 1) && !ev3.some((e) => e.t === 'damage'), 'immune: no damage', msgs(ev3));
  // fixed damage = level, respects immunity
  const fixedUser = tmon(sp, 37, ['mind_weight']);
  const bt4 = duel(fixedUser, tmon(sp, 50, [ZZ_WAIT]), 3);
  const ev4 = bt4.turn(mv(0), mv(0));
  check(ev4.some((e) => e.t === 'damage' && e.side === 1 && e.amount === 37), 'fixed damage = level');
  // multi-hit
  const multi = duel(tmon(sp, 50, ['thorn_volley']), tmon(sp, 100, [ZZ_WAIT]), 4);
  const hitCounts = new Set<number>();
  for (let i = 0; i < 300; i++) {
    const ev = multi.turn(mv(0), mv(0));
    hitCounts.add(count(ev, (e) => e.t === 'damage' && e.side === 1 && e.src === 'move'));
    multi.activeMon(1).hp = maxHp(multi.activeMon(1));
    multi.activeMon(0).mv[0].pp = 25;
  }
  check([...hitCounts].every((n) => n >= 2 && n <= 5) && hitCounts.size === 4, 'multi-hit 2..5', [...hitCounts]);
  // recoil & drain
  const rc = duel(tmon(sp, 50, ['wildheart_crash']), tmon(sp, 50, [ZZ_WAIT]), 5);
  const evr = rc.turn(mv(0), mv(0));
  const dealt = evr.find((e) => e.t === 'damage' && e.side === 1);
  const recoil = evr.find((e) => e.t === 'damage' && e.side === 0 && e.src === 'recoil');
  check(!!dealt && !!recoil && dealt.t === 'damage' && recoil.t === 'damage' && recoil.amount === Math.max(1, Math.floor(dealt.amount * 0.33)), 'recoil 33%', evr);
  const dr = duel(tmon(sp, 50, ['sap_sip']), tmon(sp, 50, [ZZ_WAIT]), 6);
  dr.activeMon(0).hp = 10;
  const evd = dr.turn(mv(0), mv(0));
  const dd = evd.find((e) => e.t === 'damage' && e.side === 1);
  const hh = evd.find((e) => e.t === 'heal' && e.side === 0);
  check(!!dd && !!hh && dd.t === 'damage' && hh.t === 'heal' && hh.amount === Math.max(1, Math.floor(dd.amount / 2)), 'drain 50%', evd);
  // burn halves physical damage
  const burnt = duel(tmon(sp, 50, ['body_bump']), tmon(sp, 50, [ZZ_WAIT]), 7);
  burnt.activeMon(0).st = 'brn';
  check(burnt.damageRange(0, 'body_bump').max === 14, 'burn halves physical', burnt.damageRange(0, 'body_bump'));
}

function testStatus(): void {
  const sp = tsp('');
  const fast = tsp('', ['beast'], 150);
  // toxic escalation, poison, burn chip
  {
    const a = tmon(sp, 50, [ZZ_WAIT], 'Alpha');
    const b = tmon(sp, 50, [ZZ_WAIT], 'Beta');
    b.st = 'tox';
    const bt = duel(a, b, 1);
    const amounts: number[] = [];
    for (let i = 0; i < 3; i++) for (const e of bt.turn(mv(0), mv(0))) if (e.t === 'damage' && e.src === 'tox') amounts.push(e.amount);
    check(JSON.stringify(amounts) === JSON.stringify([10, 21, 32]), 'toxic n/16', amounts);
    b.st = 'psn';
    const p = bt.turn(mv(0), mv(0)).find((e) => e.t === 'damage' && e.src === 'psn');
    check(!!p && p.t === 'damage' && p.amount === 21, 'poison 1/8');
    b.st = 'brn';
    const br = bt.turn(mv(0), mv(0)).find((e) => e.t === 'damage' && e.src === 'brn');
    check(!!br && br.t === 'damage' && br.amount === 10, 'burn 1/16');
  }
  // paralysis: speed halved and ~25% full paralysis
  {
    const a = tmon(sp, 50, ['body_bump'], 'Alpha');
    const b = tmon(sp, 100, [ZZ_WAIT], 'Beta');
    const bt = duel(a, b, 2);
    const spd = bt.effectiveSpeed(0);
    a.st = 'par';
    check(bt.effectiveSpeed(0) === spd / 2, 'par halves speed');
    let para = 0, moved = 0;
    for (let i = 0; i < 2000; i++) {
      b.hp = maxHp(b);
      refill(bt);
      const ev = bt.turn(mv(0), mv(0));
      if (msgs(ev).includes("Alpha is paralyzed! It can't move!")) para++;
      if (ev.some((e) => e.t === 'move' && e.side === 0)) moved++;
    }
    check(near(para / 2000, 0.25, 0.04) && para + moved === 2000, 'full paralysis ~25%', { para, moved });
  }
  // sleep counter: sc=2 -> two skipped turns, wakes on the third and acts
  {
    const a = tmon(sp, 50, ['body_bump'], 'Alpha');
    const bt = duel(a, tmon(sp, 50, [ZZ_WAIT]), 3);
    a.st = 'slp';
    a.sc = 2;
    const acted: boolean[] = [];
    for (let i = 0; i < 3; i++) acted.push(bt.turn(mv(0), mv(0)).some((e) => e.t === 'move' && e.side === 0));
    check(JSON.stringify(acted) === '[false,false,true]' && stOf(a) === '', 'sleep 2 turns then wake', acted);
  }
  // inflicted sleep lasts 1-3 turns
  {
    const lengths = new Map<number, number>();
    for (let trial = 0; trial < 300; trial++) {
      const a = tmon(sp, 50, ['body_bump'], 'Alpha');
      const b = tmon(fast, 50, [ZZ_SLEEP, ZZ_WAIT], 'Beta');
      const bt = duel(a, b, 100 + trial);
      let asleepTurns = 0;
      let ev = bt.turn(mv(0), mv(0));
      for (let i = 0; i < 6; i++) {
        asleepTurns += count(ev, (e) => e.t === 'msg' && e.text === 'Alpha is fast asleep.');
        if (msgs(ev).includes('Alpha woke up!')) break;
        b.hp = maxHp(b);
        ev = bt.turn(mv(0), mv(1));
      }
      lengths.set(asleepTurns, (lengths.get(asleepTurns) ?? 0) + 1);
    }
    check([...lengths.keys()].every((k) => k >= 1 && k <= 3) && lengths.size === 3, 'sleep 1..3 turns', [...lengths]);
  }
  // freeze: ~20% thaw per turn, flame moves always thaw
  {
    const a = tmon(sp, 50, ['body_bump', 'cinder_snap'], 'Alpha');
    const b = tmon(sp, 100, [ZZ_WAIT]);
    const bt = duel(a, b, 4);
    let thaw = 0;
    for (let i = 0; i < 2000; i++) {
      a.st = 'frz';
      b.hp = maxHp(b);
      refill(bt);
      if (msgs(bt.turn(mv(0), mv(0))).includes('Alpha thawed out!')) thaw++;
    }
    check(near(thaw / 2000, 0.2, 0.035), 'freeze thaw ~20%', thaw / 2000);
    let always = true;
    for (let i = 0; i < 50; i++) {
      a.st = 'frz';
      refill(bt);
      b.hp = maxHp(b);
      always = always && msgs(bt.turn(mv(1), mv(0))).includes('Alpha thawed out!');
    }
    check(always, 'flame move thaws user');
  }
  // confusion: 2-4 confused turns, ~1/3 self hits
  {
    let selfHits = 0, attempts = 0;
    const lens = new Set<number>();
    for (let trial = 0; trial < 400; trial++) {
      const a = tmon(sp, 50, ['body_bump'], 'Alpha');
      const b = tmon(fast, 100, [ZZ_CONFUSE, ZZ_WAIT], 'Beta');
      const bt = duel(a, b, 500 + trial);
      let ev = bt.turn(mv(0), mv(0));
      let confusedTurns = 0;
      for (let i = 0; i < 8; i++) {
        const m = msgs(ev);
        if (m.includes('Alpha is confused!')) {
          confusedTurns++;
          attempts++;
          if (m.includes('It hurt itself in its confusion!')) selfHits++;
        }
        if (m.includes('Alpha snapped out of its confusion!')) break;
        a.hp = maxHp(a);
        ev = bt.turn(mv(0), mv(1));
      }
      lens.add(confusedTurns);
    }
    check([...lens].every((n) => n >= 2 && n <= 4) && lens.size === 3, 'confusion 2-4 turns', [...lens]);
    check(near(selfHits / attempts, 1 / 3, 0.05), 'confusion self-hit ~33%', selfHits / attempts);
  }
  // flinch only when moving first
  {
    const quick = duel(tmon(fast, 50, [ZZ_FLINCH]), tmon(sp, 50, ['body_bump']), 5);
    let fl = 0;
    for (let i = 0; i < 20; i++) {
      quick.activeMon(1).hp = maxHp(quick.activeMon(1));
      fl += count(quick.turn(mv(0), mv(0)), (e) => e.t === 'flinch' && e.side === 1);
    }
    check(fl === 20, 'faster flincher always flinches', fl);
    const slow = duel(tmon(sp, 50, [ZZ_FLINCH]), tmon(fast, 50, ['body_bump']), 5);
    let fl2 = 0;
    for (let i = 0; i < 20; i++) {
      slow.activeMon(0).hp = maxHp(slow.activeMon(0));
      fl2 += count(slow.turn(mv(0), mv(0)), (e) => e.t === 'flinch');
    }
    check(fl2 === 0, 'slower flincher never flinches', fl2);
  }
  // priority beats speed
  {
    const bt = duel(tmon(sp, 20, ['snap_lunge']), tmon(fast, 80, ['body_bump']), 6);
    const ev = bt.turn(mv(0), mv(0));
    const first = ev.find((e) => e.t === 'move');
    check(!!first && first.t === 'move' && first.side === 0, 'priority move first');
  }
  // protect: first always works, chained ~1/3
  {
    let second = 0;
    let firstOk = 0;
    for (let trial = 0; trial < 600; trial++) {
      const bt = duel(tmon(sp, 50, ['hunker_down']), tmon(sp, 50, ['body_bump']), 900 + trial);
      const e1 = bt.turn(mv(0), mv(0));
      if (e1.some((e) => e.t === 'protect' && e.side === 0 && !e.blocked) && e1.some((e) => e.t === 'protect' && e.blocked) && !e1.some((e) => e.t === 'damage' && e.side === 0)) firstOk++;
      const e2 = bt.turn(mv(0), mv(0));
      if (e2.some((e) => e.t === 'protect' && e.side === 0 && !e.blocked)) second++;
    }
    check(firstOk === 600, 'protect blocks', firstOk);
    check(near(second / 600, 1 / 3, 0.06), 'chained protect ~1/3', second / 600);
  }
  // leech seed
  {
    const a = tmon(sp, 50, ['tendril_seed'], 'Alpha');
    const b = tmon(sp, 50, [ZZ_WAIT], 'Beta');
    const bt = duel(a, b, 8);
    for (let i = 0; i < 10 && !bt.isSeeded(1); i++) bt.turn(mv(0), mv(0));
    check(bt.isSeeded(1), 'seeded');
    a.hp = 50;
    const ev = bt.turn(mv(0), mv(0));
    const d = ev.find((e) => e.t === 'damage' && e.src === 'leech');
    const h = ev.find((e) => e.t === 'heal' && e.side === 0);
    check(!!d && d.t === 'damage' && d.side === 1 && d.amount === Math.floor(175 / 8) && !!h && h.t === 'heal' && h.amount === d.amount, 'leech 1/8 to user', ev);
    const leafy = duel(tmon(sp, 50, ['tendril_seed']), tmon(tsp('', ['leaf']), 50, [ZZ_WAIT]), 8);
    check(leafy.turn(mv(0), mv(0)).some((e) => e.t === 'immune'), 'leaf immune to seeds');
  }
  // rest
  {
    const a = tmon(sp, 50, ['den_doze'], 'Alpha');
    const bt = duel(a, tmon(sp, 50, [ZZ_WAIT]), 9);
    a.hp = 10;
    a.st = 'psn';
    bt.turn(mv(0), mv(0));
    check(a.hp === maxHp(a) && stOf(a) === 'slp' && a.sc === 2, 'rest full heal + sleep 2', { hp: a.hp, st: a.st, sc: a.sc });
    const full = duel(tmon(sp, 50, ['den_doze'], 'Alpha'), tmon(sp, 50, [ZZ_WAIT]), 9);
    check(msgs(full.turn(mv(0), mv(0))).includes('But it failed!'), 'rest fails at full HP');
  }
  // stat stage limits
  {
    const bt = duel(tmon(sp, 50, ['snarl_down']), tmon(sp, 50, [ZZ_WAIT]), 10);
    let last: BattleEvent | undefined;
    for (let i = 0; i < 7; i++) last = bt.turn(mv(0), mv(0)).find((e) => e.t === 'stat');
    check(bt.stages(1).atk === -6 && !!last && last.t === 'stat' && last.delta === 0, 'stages clamp at -6', bt.stages(1));
  }
  // PP usage and Desperate Bash
  {
    const a = tmon(sp, 50, ['body_bump', 'snap_lunge'], 'Alpha');
    const bt = duel(a, tmon(sp, 100, [ZZ_WAIT]), 11);
    bt.turn(mv(0), mv(0));
    check(a.mv[0].pp === moveMaxPp('body_bump') - 1, 'PP decremented');
    a.mv[0].pp = 0;
    a.mv[1].pp = 0;
    const legal = bt.legalActions(0);
    check(legal.some((x) => x.kind === 'move' && x.slot === BASH_SLOT) && !legal.some((x) => x.kind === 'move' && x.slot >= 0), 'bash only legal move');
    const ev = bt.turn(mv(BASH_SLOT), mv(0));
    const rec = ev.find((e) => e.t === 'damage' && e.side === 0 && e.src === 'recoil');
    check(ev.some((e) => e.t === 'move' && e.move === 'desperate_bash') && !!rec && rec.t === 'damage' && rec.amount === Math.floor(maxHp(a) / 4), 'Desperate Bash with 1/4 recoil', ev);
    check(a.mv.every((x) => x.pp === 0), 'PP not negative');
  }
  // switching resets boosts & confusion, records participants
  {
    const a1 = tmon(sp, 50, ['pack_howl'], 'Alpha');
    const a2 = tmon(sp, 50, ['body_bump'], 'Gamma');
    const bt = duel([a1, a2], tmon(sp, 50, [ZZ_WAIT]), 12);
    bt.turn(mv(0), mv(0));
    check(bt.stages(0).atk === 1, 'boosted');
    const ev = bt.turn({ kind: 'switch', to: 1 }, mv(0));
    check(ev.some((e) => e.t === 'switch' && e.side === 0 && e.from === 0 && e.to === 1) && bt.active[0] === 1, 'switch event');
    bt.turn({ kind: 'switch', to: 0 }, mv(0));
    check(bt.stages(0).atk === 0, 'boosts reset on switch');
    check(bt.participants[0].has(0) && bt.participants[0].has(1), 'participants', [...bt.participants[0]]);
  }
}

function testAbilities(): void {
  const plain = tsp('');
  const W = [ZZ_WAIT];
  // menace / dread on entry, iron_will blocks
  {
    const bt = duel(tmon(tsp('menace'), 50, W), tmon(plain, 50, W), 1);
    check(bt.stages(1).atk === -1, 'menace lowers foe atk');
    const bt2 = duel(tmon(plain, 50, W), tmon(tsp('dread'), 50, W), 1);
    check(bt2.stages(0).sat === -1, 'dread lowers foe sat');
    const bt3 = duel(tmon(tsp('menace'), 50, W), tmon(tsp('iron_will'), 50, W), 1);
    check(bt3.stages(1).atk === 0, 'iron_will blocks menace');
    const bt4 = duel(tmon(plain, 50, ['snarl_down']), tmon(tsp('iron_will'), 50, W), 1);
    bt4.turn(mv(0), mv(0));
    check(bt4.stages(1).atk === 0, 'iron_will blocks move drops');
    const self = duel(tmon(tsp('iron_will'), 50, ['apex_rampage']), tmon(plain, 100, W), 1);
    self.turn(mv(0), mv(0));
    check(self.stages(0).def === -1, 'iron_will allows self drops');
  }
  // absorbs
  {
    const sponge = duel(tmon(plain, 50, ['tidal_lash']), tmon(tsp('sponge'), 50, W), 2);
    sponge.activeMon(1).hp = 100;
    const ev = sponge.turn(mv(0), mv(0));
    check(!ev.some((e) => e.t === 'damage' && e.side === 1) && sponge.activeMon(1).hp === 100 + Math.floor(175 / 4), 'sponge heals 1/4', sponge.activeMon(1).hp);
    const cond = duel(tmon(plain, 50, ['spark_flick']), tmon(tsp('conductor'), 50, W), 2);
    cond.activeMon(1).hp = 100;
    cond.turn(mv(0), mv(0));
    check(cond.activeMon(1).hp === 143, 'conductor heals 1/4');
    const hover = duel(tmon(plain, 50, ['pebble_pelt', 'quicksand']), tmon(tsp('hover'), 50, W), 2);
    check(hover.turn(mv(0), mv(0)).some((e) => e.t === 'immune') && hover.activeMon(1).hp === 175, 'hover immune terra');
    hover.turn(mv(1), mv(0));
    check(hover.stages(1).spd === 0, 'hover blocks terra status');
    const sap = duel(tmon(plain, 50, ['bramble_lash']), tmon(tsp('sap_eater'), 50, W), 2);
    sap.turn(mv(0), mv(0));
    check(sap.stages(1).atk === 1 && sap.activeMon(1).hp === 175, 'sap_eater +1 atk');
    const wind = duel(tmon(plain, 50, ['wing_clip']), tmon(tsp('wind_rider'), 50, W), 2);
    wind.turn(mv(0), mv(0));
    check(wind.stages(1).atk === 1, 'wind_rider +1 atk');
    const kindle = duel(tmon(plain, 50, ['cinder_snap']), tmon(tsp('kindle', ['flame']), 50, ['cinder_snap']), 2);
    const before = kindle.damageRange(1, 'cinder_snap').max;
    kindle.turn(mv(0), mv(0));
    check(kindle.activeMon(1).hp === maxHp(kindle.activeMon(1)), 'kindle immune to flame');
    const after = kindle.damageRange(1, 'cinder_snap').max;
    check(after > before && near(after / before, 1.25, 0.08), 'kindle boosts own flame 25%', { before, after });
  }
  // damage modifiers
  {
    check(duel(tmon(plain, 50, ['body_bump']), tmon(plain, 50, W), 3).damageRange(0, 'body_bump').max === 28, 'baseline');
    const tech = duel(tmon(tsp('technique'), 50, ['body_bump', 'savage_maul']), tmon(plain, 50, W), 3);
    check(tech.damageRange(0, 'body_bump').max === 42, 'technique 1.5x on <=60 power', tech.damageRange(0, 'body_bump'));
    check(tech.damageRange(0, 'savage_maul').max === duel(tmon(plain, 50, ['savage_maul']), tmon(plain, 50, W), 3).damageRange(0, 'savage_maul').max, 'technique ignores strong moves');
    const adapt = duel(tmon(tsp('adaptable'), 50, ['body_bump']), tmon(plain, 50, W), 3);
    check(adapt.damageRange(0, 'body_bump').max === 38, 'adaptable STAB 2x', adapt.damageRange(0, 'body_bump'));
    const hide = duel(tmon(plain, 50, ['body_bump', 'bellow_blast']), tmon(tsp('thick_hide'), 50, W), 3);
    check(hide.damageRange(0, 'body_bump').max === Math.floor(19 * 1.5 * 0.8), 'thick_hide -20% physical', hide.damageRange(0, 'body_bump'));
    check(hide.damageRange(0, 'bellow_blast').max === duel(tmon(plain, 50, ['bellow_blast']), tmon(plain, 50, W), 3).damageRange(0, 'bellow_blast').max, 'thick_hide ignores special');
    const gritMon = tmon(tsp('grit'), 50, ['body_bump']);
    const grit = duel(gritMon, tmon(plain, 50, W), 3);
    gritMon.st = 'brn';
    check(grit.damageRange(0, 'body_bump').max === 42, 'grit 1.5x atk and ignores burn', grit.damageRange(0, 'body_bump'));
    const heartMon = tmon(tsp('blaze_heart', ['flame']), 50, ['cinder_snap']);
    const heart = duel(heartMon, tmon(plain, 50, W), 3);
    const full = heart.damageRange(0, 'cinder_snap').max;
    heartMon.hp = Math.floor(maxHp(heartMon) / 3);
    check(near(heart.damageRange(0, 'cinder_snap').max / full, 1.5, 0.1), 'blaze_heart 1.5x at 1/3 hp', { full, low: heart.damageRange(0, 'cinder_snap').max });
    for (const [ab, t, mvKey] of [['tide_heart', 'aqua', 'tidal_lash'], ['verdant_heart', 'leaf', 'bramble_lash'], ['storm_heart', 'volt', 'bolt_skip'], ['hive_heart', 'swarm', 'chitter_bite'], ['frost_heart', 'frost', 'frostbite_nip']] as [string, TypeKey, string][]) {
      const hm = tmon(tsp(ab, [t]), 50, [mvKey]);
      const hb = duel(hm, tmon(plain, 50, W), 3);
      const f = hb.damageRange(0, mvKey).max;
      hm.hp = 1;
      check(hb.damageRange(0, mvKey).max > f * 1.35, `${ab} boosts at low hp`);
    }
    const magma = duel(tmon(plain, 50, ['frostbite_nip']), tmon(tsp('magma_core'), 50, W), 3);
    const norm = duel(tmon(plain, 50, ['frostbite_nip']), tmon(plain, 50, W), 3);
    check(magma.damageRange(0, 'frostbite_nip').max === Math.floor(norm.damageRange(0, 'frostbite_nip').max / 2) || near(magma.damageRange(0, 'frostbite_nip').max, norm.damageRange(0, 'frostbite_nip').max / 2, 1), 'magma_core halves frost');
    const rad = duel(tmon(tsp('radiant'), 50, ['glint_shot', 'murk_orb']), tmon(tsp('radiant'), 50, ['murk_orb']), 3);
    const radBase = duel(tmon(plain, 50, ['glint_shot', 'murk_orb']), tmon(plain, 50, ['murk_orb']), 3);
    check(rad.damageRange(0, 'glint_shot').max > radBase.damageRange(0, 'glint_shot').max, 'radiant boosts lumen');
    check(near(rad.damageRange(0, 'murk_orb').max, radBase.damageRange(0, 'murk_orb').max / 2, 1), 'radiant halves shade taken');
    const regal = duel(tmon(tsp('regal'), 50, W), tmon(plain, 50, W), 3);
    check(near(regal.effectiveSpeed(0), 132, 0.01), 'regal +10% stats', regal.effectiveSpeed(0));
    const swift = duel(tmon(tsp('swift'), 50, W), tmon(plain, 50, W), 3);
    check(near(swift.effectiveSpeed(0), 144, 0.01), 'swift +20% speed', swift.effectiveSpeed(0));
  }
}

function testAbilities2(): void {
  const plain = tsp('');
  const W = [ZZ_WAIT];
  // steadfast
  {
    const holder = tmon(tsp('steadfast'), 5, W, 'Holder');
    const bt = duel(tmon(plain, 100, [ZZ_NUKE]), holder, 1);
    bt.turn(mv(0), mv(0));
    check(holder.hp === 1, 'steadfast leaves 1 HP', holder.hp);
    bt.turn(mv(0), mv(0));
    check(holder.hp === 0, 'steadfast only from full HP');
  }
  // bond perks: a close partner sometimes hangs on at 1 HP (side 0 only, opts.bond)
  {
    let held = 0, heldOff = 0, heldLow = 0;
    for (let i = 0; i < 400; i++) {
      const mine = tmon(plain, 5, W, 'Pal'); mine.fr = 255;
      const bt = duel(mine, tmon(plain, 100, [ZZ_NUKE]), i + 1, { bond: true });
      bt.turn(mv(0), mv(0));
      if (mine.hp === 1) held++;
      const off = tmon(plain, 5, W, 'Pal'); off.fr = 255;
      const b2 = duel(off, tmon(plain, 100, [ZZ_NUKE]), i + 1);
      b2.turn(mv(0), mv(0));
      if (off.hp === 1) heldOff++;
      const low = tmon(plain, 5, W, 'Pal'); low.fr = 100;
      const b3 = duel(low, tmon(plain, 100, [ZZ_NUKE]), i + 1, { bond: true });
      b3.turn(mv(0), mv(0));
      if (low.hp === 1) heldLow++;
    }
    check(held > 40 && held < 120, 'bond: close partner hangs on ~18%', held);
    check(heldOff === 0, 'bond: off without opts.bond', heldOff);
    check(heldLow === 0, 'bond: needs high friendship', heldLow);
  }
  // contact coats ~30%
  for (const [ab, st] of [['static_coat', 'par'], ['ember_coat', 'brn'], ['venom_coat', 'psn']] as const) {
    let got = 0;
    for (let i = 0; i < 600; i++) {
      const att = tmon(plain, 50, [ZZ_TAP]);
      const bt = duel(att, tmon(tsp(ab), 100, W), 2000 + i);
      bt.turn(mv(0), mv(0));
      if (att.st === st) got++;
    }
    check(near(got / 600, 0.3, 0.06), `${ab} ~30% on contact`, got / 600);
  }
  {
    let slowed = 0;
    for (let i = 0; i < 400; i++) {
      const bt = duel(tmon(plain, 50, [ZZ_TAP]), tmon(tsp('chill_coat'), 100, W), 3000 + i);
      bt.turn(mv(0), mv(0));
      if (bt.stages(0).spd === -1) slowed++;
    }
    check(near(slowed / 400, 0.3, 0.07), 'chill_coat ~30%', slowed / 400);
    const noContact = duel(tmon(plain, 50, ['bellow_blast']), tmon(tsp('static_coat'), 100, W), 1);
    for (let i = 0; i < 30; i++) noContact.turn(mv(0), mv(0));
    check(noContact.activeMon(0).st === '', 'coats need contact');
  }
  // regrowth, aurora_veil
  {
    const r = tmon(tsp('regrowth'), 50, W);
    const bt = duel(r, tmon(plain, 50, W), 4);
    r.hp = 100;
    bt.turn(mv(0), mv(0));
    check(r.hp === 100 + Math.floor(175 / 16), 'regrowth 1/16 per turn', r.hp);
    let cured = 0;
    for (let i = 0; i < 500; i++) {
      const v = tmon(tsp('aurora_veil'), 50, W);
      v.st = 'par';
      const b2 = duel(v, tmon(plain, 50, W), 4000 + i);
      b2.turn(mv(0), mv(0));
      if (stOf(v) === '') cured++;
    }
    check(near(cured / 500, 0.3, 0.07), 'aurora_veil ~30% cure', cured / 500);
  }
  // status immunities
  {
    const pure = duel(tmon(plain, 50, ['venom_mist']), tmon(tsp('pure_body'), 50, W), 5);
    for (let i = 0; i < 10; i++) pure.turn(mv(0), mv(0));
    check(pure.activeMon(1).st === '', 'pure_body blocks poison');
    const ins = duel(tmon(plain, 50, [ZZ_SLEEP]), tmon(tsp('insomniac'), 50, W), 5);
    const evI = ins.turn(mv(0), mv(0));
    check(ins.activeMon(1).st === '' && evI.some((e) => e.t === 'ability' && e.side === 1), 'insomniac blocks sleep');
    const lim = duel(tmon(plain, 50, ['static_field']), tmon(tsp('limber'), 50, W), 5);
    for (let i = 0; i < 10; i++) lim.turn(mv(0), mv(0));
    check(lim.activeMon(1).st === '', 'limber blocks paralysis');
    const mag = tmon(tsp('magma_core'), 50, W);
    const magB = duel(tmon(plain, 50, [tmove('zz_freeze', 'frost', 'status', 0, [{ e: 'freeze', chance: 100 }])]), mag, 5);
    magB.turn(mv(0), mv(0));
    check(mag.st === '', 'magma_core blocks freeze');
    const typeImm = duel(tmon(plain, 50, ['smolder_haze']), tmon(tsp('', ['flame']), 50, W), 5);
    for (let i = 0; i < 10; i++) typeImm.turn(mv(0), mv(0));
    check(typeImm.activeMon(1).st === '', 'flame types cannot be burned');
    const er = tmon(tsp('early_riser'), 50, ['den_doze']);
    const erB = duel(er, tmon(plain, 50, W), 5);
    er.hp = 10;
    erB.turn(mv(0), mv(0));
    check(er.st === 'slp' && er.sc === 1, 'early_riser halves sleep', { st: er.st, sc: er.sc });
  }
  // crits: shell_guard never, lucky_star doubles
  {
    let critsLucky = 0, critsGuard = 0, n = 0;
    const lucky = duel(tmon(tsp('lucky_star'), 50, ['body_bump']), tmon(plain, 100, W), 6);
    const guard = duel(tmon(tsp('lucky_star'), 50, ['claw_flick']), tmon(tsp('shell_guard'), 100, W), 6);
    for (let i = 0; i < 3000; i++) {
      refill(lucky);
      refill(guard);
      lucky.activeMon(1).hp = 300;
      guard.activeMon(1).hp = 300;
      critsLucky += count(lucky.turn(mv(0), mv(0)), (e) => e.t === 'damage' && e.crit);
      critsGuard += count(guard.turn(mv(0), mv(0)), (e) => e.t === 'damage' && e.crit);
      n++;
    }
    check(near(critsLucky / n, 2 / 24, 0.02), 'lucky_star 2x crit rate', critsLucky / n);
    check(critsGuard === 0, 'shell_guard blocks crits');
  }
  // rock_head, serene, bloodlust, keen_eye
  {
    const rh = duel(tmon(tsp('rock_head'), 50, ['wildheart_crash']), tmon(plain, 100, W), 7);
    check(!rh.turn(mv(0), mv(0)).some((e) => e.t === 'damage' && e.src === 'recoil'), 'rock_head no recoil');
    let normal = 0, serene = 0;
    for (let i = 0; i < 1000; i++) {
      const a = duel(tmon(plain, 50, [ZZ_POISON10]), tmon(plain, 100, W), 5000 + i);
      a.turn(mv(0), mv(0));
      if (a.activeMon(1).st === 'psn') normal++;
      const b = duel(tmon(tsp('serene'), 50, [ZZ_POISON10]), tmon(plain, 100, W), 5000 + i);
      b.turn(mv(0), mv(0));
      if (b.activeMon(1).st === 'psn') serene++;
    }
    check(near(normal / 1000, 0.1, 0.03) && near(serene / 1000, 0.2, 0.04), 'serene doubles chances', { normal, serene });
    const bl = duel(tmon(tsp('bloodlust'), 100, [ZZ_NUKE]), [tmon(plain, 5, W), tmon(plain, 5, W)], 8);
    bl.turn(mv(0), mv(0));
    check(bl.stages(0).atk === 1, 'bloodlust +1 atk after KO');
    const ke = duel(tmon(plain, 50, ['silt_cloud']), tmon(tsp('keen_eye'), 50, W), 9);
    ke.turn(mv(0), mv(0));
    check(ke.stages(1).acc === 0, 'keen_eye: accuracy cannot be lowered');
    // keen eye accuracy boost: 75% move -> 82.5%
    let hitsK = 0, hitsN = 0;
    const acc75 = tmove('zz_acc75', 'brawl', 'physical', 1, [], { acc: 75 });
    const kk = duel(tmon(tsp('keen_eye'), 50, [acc75]), tmon(plain, 100, W), 10);
    const nn = duel(tmon(plain, 50, [acc75]), tmon(plain, 100, W), 10);
    for (let i = 0; i < 3000; i++) {
      refill(kk);
      refill(nn);
      kk.activeMon(1).hp = 300;
      nn.activeMon(1).hp = 300;
      if (kk.turn(mv(0), mv(0)).some((e) => e.t === 'damage')) hitsK++;
      if (nn.turn(mv(0), mv(0)).some((e) => e.t === 'damage')) hitsN++;
    }
    check(near(hitsN / 3000, 0.75, 0.03) && near(hitsK / 3000, 0.825, 0.03), 'keen_eye +10% accuracy', { hitsN, hitsK });
  }
  // every ability in the data is known to the engine tests
  const covered = [
    'blaze_heart', 'tide_heart', 'verdant_heart', 'storm_heart', 'hive_heart', 'thick_hide', 'iron_will', 'static_coat', 'ember_coat',
    'venom_coat', 'chill_coat', 'swift', 'menace', 'dread', 'regrowth', 'steadfast', 'hover', 'sponge', 'kindle', 'conductor',
    'sap_eater', 'wind_rider', 'keen_eye', 'lucky_star', 'technique', 'adaptable', 'grit', 'shell_guard', 'early_riser', 'pure_body',
    'magma_core', 'aurora_veil', 'radiant', 'rock_head', 'serene', 'regal', 'bloodlust', 'insomniac', 'limber', 'frost_heart',
  ];
  for (const k of Object.keys(ABILITIES)) check(covered.includes(k), `ability ${k} tested`);
}

function testCapture(): void {
  const wildSp = SPECIES.find((s) => !s.types.includes('aqua') && !s.types.includes('swarm') && s.catchRate < 200) ?? SPECIES[0];
  const target = makeMon(wildSp.key, 20, { rng: mulberry32(1) });
  const max = maxHp(target);
  const ctx = { turnNo: 3 };
  let prev = -1;
  for (let hp = max; hp >= 1; hp--) {
    target.hp = hp;
    const a = captureValue(target, 'capsule', ctx);
    check(a >= prev, 'capture value non-decreasing as HP drops');
    prev = a;
  }
  target.hp = max;
  const full = captureValue(target, 'capsule', ctx);
  target.hp = 1;
  check(captureValue(target, 'capsule', ctx) > full * 2.5, 'low HP ~3x easier');
  target.hp = Math.floor(max / 2);
  const c = captureValue(target, 'capsule', ctx);
  const p = captureValue(target, 'prime_capsule', ctx);
  const ap = captureValue(target, 'apex_capsule', ctx);
  check((c < p || p === 255) && (p < ap || ap === 255), 'capsule < prime < apex', { c, p, ap });
  check(captureValue(target, 'omni_capsule', ctx) === 255, 'omni = 255');
  check(captureValue(target, 'swift_capsule', { turnNo: 1 }) > captureValue(target, 'swift_capsule', { turnNo: 2 }) || captureValue(target, 'swift_capsule', { turnNo: 2 }) === 255, 'swift capsule first turn');
  check(captureValue(target, 'dusk_capsule', { turnNo: 2, night: true }) > captureValue(target, 'dusk_capsule', { turnNo: 2 }) || c * 3 >= 255, 'dusk capsule at night');
  check(captureValue(target, 'tide_capsule', ctx) === c, 'tide capsule needs aqua/swarm');
  check(captureValue(target, 'tonic', ctx) === 0, 'non-capsule = 0');
  target.st = 'slp';
  check(captureValue(target, 'capsule', ctx) > c || c * 2 >= 255, 'sleep bonus');
  target.st = 'par';
  const pp = captureValue(target, 'capsule', ctx);
  check(pp > c && pp < captureValue({ ...target, st: 'slp' }, 'capsule', ctx) + 1e-9, 'par bonus 1.5 < sleep 2');
  target.st = '';
  let lastP = -1;
  for (let a = 1; a <= 255; a++) {
    const pr = captureProbability(a);
    check(pr >= lastP && pr >= 0 && pr <= 1, 'probability monotonic');
    lastP = pr;
  }
  check(captureProbability(255) === 1, 'a=255 certain');
  // in-battle: statistical success vs formula, omni always works
  const aqua = SPECIES.find((s) => s.types.includes('aqua'));
  if (aqua) {
    const t = makeMon(aqua.key, 10, { rng: mulberry32(2) });
    check(captureValue(t, 'tide_capsule', ctx) > captureValue(t, 'capsule', ctx) || captureValue(t, 'capsule', ctx) * 3.5 >= 255, 'tide capsule vs aqua');
  }
  const sp = tsp('');
  SPECIES_BY_KEY[sp].catchRate = 45;
  let ok = 0;
  const trials = 1500;
  let expect = 0;
  for (let i = 0; i < trials; i++) {
    const wild = tmon(sp, 20, [ZZ_WAIT]);
    wild.hp = Math.floor(maxHp(wild) / 3);
    const bt = duel(tmon(sp, 20, [ZZ_WAIT]), wild, 7000 + i, {}, {}, { isWild: true });
    if (i === 0) expect = captureProbability(captureValue(wild, 'capsule', { turnNo: 1 }));
    const ev = bt.turn({ kind: 'capture', capsule: 'capsule' }, mv(0));
    const cap = ev.find((e) => e.t === 'capture');
    check(!!cap, 'capture event');
    if (cap && cap.t === 'capture' && cap.success) {
      ok++;
      check(bt.over && bt.endReason === 'capture' && bt.winner === 0 && bt.captured === wild && wild.cap === 'capsule', 'capture ends battle');
    }
  }
  SPECIES_BY_KEY[sp].catchRate = 120;
  check(near(ok / trials, expect, 0.04), 'capture success matches formula', { rate: ok / trials, expect });
  const omni = duel(tmon(sp, 20, W()), tmon(sp, 90, W()), 1, {}, {}, { isWild: true });
  const evo = omni.turn({ kind: 'capture', capsule: 'omni_capsule' }, mv(0));
  check(evo.some((e) => e.t === 'capture' && e.success && e.shakes === 3), 'omni always succeeds');
  const trainer = duel(tmon(sp, 20, W()), tmon(sp, 20, W()), 1);
  check(!trainer.canCapture(0) && !trainer.canRun(0), 'no capture/run vs trainers');
  const ev2 = trainer.turn({ kind: 'capture', capsule: 'omni_capsule' }, mv(0));
  check(!ev2.some((e) => e.t === 'capture') && !trainer.over, 'illegal capture ignored');
  // heal capsule
  const hurt = tmon(sp, 20, W());
  hurt.hp = 1;
  SPECIES_BY_KEY[sp].catchRate = 255;
  const hc = duel(tmon(sp, 20, W()), hurt, 3, {}, {}, { isWild: true });
  for (let i = 0; i < 30 && !hc.over; i++) hc.turn({ kind: 'capture', capsule: 'heal_capsule' }, mv(0));
  SPECIES_BY_KEY[sp].catchRate = 120;
  check(hc.endReason === 'capture' && hurt.hp === maxHp(hurt), 'heal capsule restores');
}
function W(): string[] {
  return [ZZ_WAIT];
}

function testRunItemsFlow(): void {
  const sp = tsp('');
  const fast = tsp('', ['beast'], 150);
  // run: guaranteed when faster
  const r1 = duel(tmon(fast, 50, W()), tmon(sp, 50, W()), 1, {}, {}, { isWild: true });
  const e1 = r1.turn({ kind: 'run' }, mv(0));
  check(e1.some((e) => e.t === 'run' && e.success) && r1.over && r1.endReason === 'run' && r1.winner === -1, 'run when faster');
  let fails = 0;
  for (let i = 0; i < 300; i++) {
    const r = duel(tmon(sp, 20, W()), tmon(fast, 60, W()), 100 + i, {}, {}, { isWild: true });
    if (r.turn({ kind: 'run' }, mv(0)).some((e) => e.t === 'run' && !e.success)) fails++;
  }
  check(fails > 0 && fails < 300, 'slower run can fail', fails);
  // items: tonic heals 20, bag decremented, canUseItem rules
  const a = tmon(sp, 50, W());
  const bag = { tonic: 1, revive_shard: 1 };
  const benchMon = tmon(sp, 50, W());
  benchMon.hp = 0;
  const it = duel([a, benchMon], tmon(sp, 50, W()), 2, {}, { items: bag });
  check(!it.canUseItem(0, 'tonic', 0), 'tonic not usable at full HP');
  a.hp = 100;
  check(it.canUseItem(0, 'tonic', 0) && !it.canUseItem(0, 'tonic', 1), 'tonic rules');
  const ev = it.turn({ kind: 'item', item: 'tonic', target: 0 }, mv(0));
  check(a.hp === 120 && bag.tonic === 0 && ev.some((e) => e.t === 'item') && ev.some((e) => e.t === 'heal' && e.amount === 20), 'tonic heals 20', a.hp);
  check(!it.canUseItem(0, 'tonic', 0), 'empty bag');
  it.turn({ kind: 'item', item: 'revive_shard', target: 1 }, mv(0));
  check(benchMon.hp === Math.floor(maxHp(benchMon) / 2), 'revive shard half HP', benchMon.hp);
  check(!it.canUseItem(0, 'level_candy', 0) && !it.canUseItem(0, 'honey_berry', 0), 'non-battle items');
  // forced switch after faint + xp awards
  const p1 = tmon(sp, 60, [ZZ_NUKE]);
  const f1 = tmon(sp, 5, W());
  const f2 = tmon(sp, 6, W());
  const fb = duel(p1, [f1, f2], 3, {}, {}, { ai: 2 });
  const evf = fb.turn(mv(0), mv(0));
  check(evf.some((e) => e.t === 'faint' && e.side === 1 && e.idx === 0), 'foe fainted');
  check(fb.needsSwitch(1) && !fb.needsSwitch(0), 'needs switch');
  const aw = fb.xpAwards(0);
  check(aw.length === 1 && aw[0].idx === 0 && aw[0].xp === xpForDefeat(f1, true, 1), 'xp awards', aw);
  const evs = fb.forceSwitch(1, fb.chooseReplacement(1));
  check(evs.some((e) => e.t === 'send' && e.side === 1 && e.idx === 1) && fb.active[1] === 1, 'forceSwitch sends');
  fb.turn(mv(0), mv(0));
  check(fb.over && fb.winner === 0 && fb.endReason === 'faint', 'battle ends when party is out');
  check(fb.turn(mv(0), mv(0)).length === 0, 'no events after end');
  // forfeit
  const ff = duel(tmon(sp, 5, W()), tmon(sp, 5, W()), 4);
  const evx = ff.forfeit(0);
  check(ff.over && ff.winner === 1 && ff.endReason === 'forfeit' && evx.some((e) => e.t === 'end'), 'forfeit');
  // AI picks: greedy picks the super-effective move
  const terra = tsp('', ['terra']);
  const g = duel(tmon(sp, 50, ['body_bump', 'flash_jab', 'tidal_lash', 'snarl_down']), tmon(terra, 50, W()), 5, {}, { ai: 1 });
  check(JSON.stringify(g.chooseAI(0)) === JSON.stringify({ kind: 'move', slot: 2 }) || JSON.stringify(g.chooseAI(0)) === JSON.stringify({ kind: 'move', slot: 1 }), 'greedy picks super effective');
  // smart AI heals with items at low HP
  const low = tmon(sp, 50, ['body_bump']);
  low.hp = 10;
  const sm = duel(tmon(sp, 50, ['body_bump']), low, 6, {}, {}, { ai: 3, items: { super_tonic: 2 } });
  const act = sm.chooseAI(1);
  check(act.kind === 'item' && act.item === 'super_tonic', 'AI 3 uses healing item at low HP', act);
  // determinism
  const run = (seed: number) => {
    const rng = mulberry32(seed);
    const mk = () => [0, 1, 2].map(() => makeMon(pick(rng, SPECIES).key, randInt(rng, 10, 40), { rng }));
    const b = new Battle({ name: 'A', party: mk(), ai: 2 }, { name: 'B', party: mk(), ai: 3 }, { rng });
    const log: BattleEvent[] = [...b.start()];
    for (let i = 0; i < 300 && !b.over; i++) {
      log.push(...b.turn(b.chooseAI(0), b.chooseAI(1)));
      for (const s of [0, 1] as Side[]) if (b.needsSwitch(s)) log.push(...b.forceSwitch(s, b.chooseReplacement(s)));
    }
    return JSON.stringify(log);
  };
  check(run(1234) === run(1234), 'deterministic given seed');
  check(run(1234) !== run(4321), 'different seeds differ');
}

/** Mirror matches (same teams, sides alternated): win rate of AI level `a` against level `b`. */
function mirror(a: number, b: number, n: number): number {
  let wins = 0;
  for (let i = 0; i < n; i++) {
    const rng = mulberry32(777 + i);
    const lv = randInt(rng, 10, 60);
    const specs = Array.from({ length: 4 }, () => pick(rng, SPECIES).key);
    const seed = randInt(rng, 1, 1e9);
    const team = () => {
      const r = mulberry32(seed);
      return specs.map((k) => makeMon(k, lv, { rng: r }));
    };
    const swap = i % 2 === 1;
    const lvA = (swap ? b : a) as 0 | 1 | 2 | 3, lvB = (swap ? a : b) as 0 | 1 | 2 | 3;
    const bt = new Battle({ name: 'A', party: team(), ai: lvA, items: { super_tonic: 1 } }, { name: 'B', party: team(), ai: lvB, items: { super_tonic: 1 } }, { rng });
    bt.start();
    for (let t = 0; t < 300 && !bt.over; t++) {
      bt.turn(bt.chooseAI(0), bt.chooseAI(1));
      for (const s of [0, 1] as Side[]) if (bt.needsSwitch(s)) bt.forceSwitch(s, bt.chooseReplacement(s));
    }
    check(bt.over, 'mirror battle terminates');
    if (bt.winner === (swap ? 1 : 0)) wins++;
  }
  return wins / n;
}

function testAiStrength(log: (s: string) => void): void {
  const n = 400;
  const r10 = mirror(1, 0, n), r21 = mirror(2, 1, n), r31 = mirror(3, 1, n), r32 = mirror(3, 2, n);
  log(`       AI win rates (mirror teams, n=${n}): 1v0 ${(r10 * 100).toFixed(0)}%  2v1 ${(r21 * 100).toFixed(0)}%  3v1 ${(r31 * 100).toFixed(0)}%  3v2 ${(r32 * 100).toFixed(0)}%`);
  check(r10 > 0.75, 'greedy beats random', r10);
  check(r21 > 0.55, 'smart beats greedy', r21);
  check(r31 > 0.55, 'champion beats greedy', r31);
  check(r32 > 0.42, 'champion holds up against smart', r32);
}

// ------------------------------------------------------------------------------------------------
// Fuzz
// ------------------------------------------------------------------------------------------------

interface FuzzStats {
  battles: number; turns: number; maxTurns: number; reasons: Record<string, number>; events: number; ms: number; errors: number;
  kinds: Record<string, number>; actions: Record<string, number>;
}

function validateEvents(ev: BattleEvent[], where: string): void {
  for (const e of ev) {
    for (const [k, v] of Object.entries(e)) {
      if (typeof v === 'number' && !Number.isFinite(v)) check(false, `${where}: non-finite ${e.t}.${k}`, e);
    }
    if (e.t === 'damage' || e.t === 'heal') {
      if (!(e.amount >= 0 && e.hp >= 0 && e.hp <= e.max && Number.isInteger(e.hp))) check(false, `${where}: bad ${e.t} event`, e);
    }
    if (e.t === 'move' && !MOVE_BY_KEY[e.move] && e.move !== 'desperate_bash') check(false, `${where}: unknown move ${e.move}`);
  }
}

function invariants(b: Battle, where: string): void {
  for (const side of b.sides) {
    for (const m of side.party) {
      const max = maxHp(m);
      if (!(Number.isInteger(m.hp) && m.hp >= 0 && m.hp <= max)) check(false, `${where}: hp out of range`, { sp: m.sp, hp: m.hp, max });
      for (const x of m.mv) if (!(Number.isInteger(x.pp) && x.pp >= 0 && x.pp <= moveMaxPp(x.k))) check(false, `${where}: bad pp`, x);
      if (!['', 'brn', 'psn', 'tox', 'par', 'slp', 'frz'].includes(m.st)) check(false, `${where}: bad status`, m.st);
    }
  }
  for (const s of [0, 1] as Side[]) {
    const st = b.stages(s);
    for (const v of Object.values(st)) if (v < -6 || v > 6) check(false, `${where}: stage out of range`, st);
  }
}

function fuzz(n: number): FuzzStats {
  const stats: FuzzStats = { battles: 0, turns: 0, maxTurns: 0, reasons: {}, events: 0, ms: 0, errors: 0, kinds: {}, actions: {} };
  const tally = (ev: BattleEvent[]) => {
    stats.events += ev.length;
    for (const e of ev) {
      stats.kinds[e.t] = (stats.kinds[e.t] ?? 0) + 1;
      if (e.t === 'move' && e.move === 'desperate_bash') stats.kinds.bash = (stats.kinds.bash ?? 0) + 1;
    }
  };
  const t0 = Date.now();
  const failBefore = failed;
  for (let i = 0; i < n; i++) {
    const where = `fuzz#${i}`;
    const rng: Rng = mulberry32(0xc0ffee + i * 7919);
    try {
      const wild = rng() < 0.35;
      // Half the battles are level-matched (longer fights, PP exhaustion), half fully random.
      const matched = rng() < 0.5;
      const baseLv = randInt(rng, 5, 60);
      const party = (size: number) => Array.from({ length: size }, () => {
        const lv = matched ? Math.max(5, Math.min(60, baseLv + randInt(rng, -3, 3))) : randInt(rng, 5, 60);
        const m = makeMon(pick(rng, SPECIES).key, lv, { rng });
        if (rng() < 0.1) m.st = pick(rng, ['brn', 'psn', 'tox', 'par', 'slp', 'frz'] as const);
        if (m.st === 'slp') m.sc = randInt(rng, 0, 3);
        if (rng() < 0.15) m.hp = randInt(rng, 1, m.hp);
        if (rng() < 0.1) for (const x of m.mv) x.pp = randInt(rng, 0, 2); // forces Desperate Bash
        return m;
      });
      const p0 = party(randInt(rng, 1, 6));
      const p1 = party(wild ? 1 : randInt(rng, 1, 6));
      const bag0 = rng() < 0.5 ? { tonic: 2, super_tonic: 1, full_restore: 1, revive_shard: 1, cure_spray: 1, capsule: 3, apex_capsule: 1, pp_drop: 1, rosy_berry: 1 } : undefined;
      const bag1 = wild ? undefined : { super_tonic: randInt(rng, 0, 2), max_tonic: randInt(rng, 0, 1), cure_spray: 1, mint_berry: 1 };
      const b = new Battle(
        { name: 'Player', party: p0, ai: randInt(rng, 0, 3) as 0 | 1 | 2 | 3, items: bag0 },
        { name: wild ? 'Wild' : 'Rival', party: p1, isWild: wild, ai: (wild ? randInt(rng, 0, 1) : randInt(rng, 0, 3)) as 0 | 1 | 2 | 3, items: bag1 },
        { rng, night: rng() < 0.5, underground: rng() < 0.2 },
      );
      let ev = b.start();
      validateEvents(ev, where);
      tally(ev);
      let turns = 0;
      while (!b.over && turns < 300) {
        let a0 = b.chooseAI(0);
        if (rng() < 0.08) {
          const legal = b.legalActions(0);
          if (legal.length) a0 = pick(rng, legal);
        }
        if (rng() < 0.01) a0 = { kind: 'switch', to: 99 }; // illegal on purpose
        const a1 = b.chooseAI(1);
        for (const a of [a0, a1]) stats.actions[a.kind] = (stats.actions[a.kind] ?? 0) + 1;
        ev = b.turn(a0, a1);
        turns++;
        validateEvents(ev, where);
        tally(ev);
        for (const e of ev) {
          if (e.t === 'faint' && e.side === 1) {
            for (const aw of b.xpAwards(e.idx)) if (!(aw.xp > 0)) check(false, `${where}: bad xp award`, aw);
          }
        }
        for (const s of [0, 1] as Side[]) {
          if (b.needsSwitch(s)) {
            const r = b.chooseReplacement(s);
            const fe = b.forceSwitch(s, r);
            validateEvents(fe, where);
            tally(fe);
          }
        }
        invariants(b, where);
      }
      if (!b.over) check(false, `${where}: did not terminate within 300 turns`);
      stats.battles++;
      stats.turns += turns;
      stats.maxTurns = Math.max(stats.maxTurns, turns);
      const key = b.endReason ?? 'none';
      stats.reasons[key] = (stats.reasons[key] ?? 0) + 1;
    } catch (e) {
      stats.errors++;
      const err = e as Error;
      check(false, `${where} threw`, err && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : String(e));
    }
    if (failed - failBefore > 20) break; // don't flood the output
  }
  stats.ms = Date.now() - t0;
  return stats;
}

// ================================================================================================
// Entry
// ================================================================================================

export interface RunOpts { fuzz?: number }

/** Runs every test; returns the number of failed checks. */
export function runAll(log: (s: string) => void, opts: RunOpts = {}): number {
  const usingFixture = installFixtureIfNeeded();
  log(`DBMon engine tests — species: ${SPECIES.length}${usingFixture ? ' (FIXTURE: data/species.json missing/empty)' : ' (data/species.json)'}, moves: ${MOVES.length}, items: ${ITEMS.length}`);
  const t0 = Date.now();
  const sections: [string, () => void][] = [
    ['type chart', testTypeChart],
    ['stats', testStats],
    ['makeMon', testMakeMon],
    ['xp & moves', testXp],
    ['learnsets', testLearnsets],
    ['evolution', testEvolutions],
    ['damage', testDamage],
    ['status mechanics', testStatus],
    ['abilities I', testAbilities],
    ['abilities II', testAbilities2],
    ['capture', testCapture],
    ['run/items/flow/AI', testRunItemsFlow],
    ['AI strength', () => testAiStrength(log)],
    ['mega evolution', testMega],
    ['ui records/forms', testUI],
  ];
  for (const [name, fn] of sections) {
    const before = failed, pBefore = passed, ts = Date.now();
    section(name, fn);
    log(`  ${failed === before ? 'ok  ' : 'FAIL'} ${name.padEnd(20)} ${String(passed - pBefore).padStart(6)} checks  ${Date.now() - ts} ms`);
  }
  const n = opts.fuzz ?? 2000;
  if (n > 0) {
    current = 'fuzz';
    const before = failed;
    const fs = fuzz(n);
    const reasons = Object.entries(fs.reasons).map(([k, v]) => `${k}=${v}`).join(' ');
    log(
      `  ${failed === before ? 'ok  ' : 'FAIL'} fuzz: ${fs.battles}/${n} battles, avg ${(fs.turns / Math.max(1, fs.battles)).toFixed(1)} turns, max ${fs.maxTurns}, ` +
        `${fs.events} events, end: ${reasons}, errors ${fs.errors}, ${fs.ms} ms`,
    );
    log(`       actions: ${Object.entries(fs.actions).map(([k, v]) => `${k}=${v}`).join(' ')}`);
    log(`       events:  ${Object.entries(fs.kinds).filter(([k]) => k !== 'msg').map(([k, v]) => `${k}=${v}`).join(' ')}`);
  }
  log(`\n${passed} checks passed, ${failed} failed (${Date.now() - t0} ms)`);
  for (const f of failures.slice(0, 40)) log('  - ' + f);
  if (failures.length > 40) log(`  ... and ${failures.length - 40} more`);
  return failed;
}
