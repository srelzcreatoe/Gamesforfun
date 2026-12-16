// Pure encoders for the Cobblemon-style UI (no @minecraft imports: unit-tested and used by the previewer).
// HUD records: fixed-width ASCII fields (data/hud_layout.json) read by JSON UI with '%.Ns' slicing.
// Forms: arrays of buttons pinned to fixed indices; data buttons carry label text and image paths.
import L from '../../data/hud_layout.json';
import { SPECIES_BY_KEY, MOVE_BY_KEY, NATURES, ABILITIES, ITEM_BY_KEY, TYPES } from './data';
import { maxHp, displayName, calcStats, xpForLevel, abilityOf, abilityName, moveMaxPp, formName } from './mon';
import type { MonData, Status } from './types';

export const TX = 'textures/dbm/';
export type Theme = 'l' | 'd';
export interface Btn { text: string; icon?: string }
type Field = [string, number];

// ------------------------------------------------------------------------------------ primitives
/** printable ASCII without the record's own padding/delimiter characters */
export function ascii(s: string): string { return s.replace(/§./g, '').replace(/[^\x20-\x7d]/g, '').replace(/[~|]/g, ''); }
export const hpBucket = (hp: number, max: number) => (hp <= 0 || max <= 0 ? 0 : Math.max(1, Math.min(20, Math.ceil((hp / max) * 20))));
const b2 = (n: number) => String(n).padStart(2, '0');
export const barTex = (kind: 'hp' | 'xp' | 'sb', ratio: number) => `${TX}${kind}${b2(kind === 'hp' ? Math.round(ratio) : Math.max(0, Math.min(20, Math.round(ratio * 20))))}`;
export const hpTex = (hp: number, max: number) => `${TX}hp${b2(hpBucket(hp, max))}`;
export const portrait = (sp: string) => `${TX}p/${sp}`;
export const statusTex = (m: MonData) => (m.hp <= 0 ? `${TX}st_fnt` : m.st ? `${TX}st_${m.st}` : '');
const inkFor = (t: Theme) => (t === 'd' ? '§f' : '§0');
const subFor = (t: Theme) => (t === 'd' ? '§7' : '§8');
export const typeName = (t: string) => (TYPES as Record<string, { name: string }>)[t]?.name ?? t;

// ------------------------------------------------------------------------------------ HUD record
// One string in the HUD title channel: prefix + fixed-width text fields (data/hud_layout.json "hud") + a token
// list "|D|P|o0|p0=monklet|h0=17|...|". Text is sliced by the labels; every image is static and shown by its token.
export interface PartyHudOpts { mons: MonData[]; outUid: string; quest?: { title: string; goal: string } }
export interface BattleHudOpts { ally: SideView; foe: SideView; turn: number; trainer?: string; log: string[] }
export interface HudOpts { theme: Theme; banner?: string; party?: PartyHudOpts; battle?: BattleHudOpts }
/** banner colour code -> plate */
export function plateOf(col: string): string {
  if ('c4'.includes(col)) return 'red';
  if ('b391'.includes(col)) return 'blue';
  if ('d5'.includes(col)) return 'purple';
  if ('a2'.includes(col)) return 'green';
  if ('780'.includes(col)) return 'grey';
  return 'gold';
}
/** leading colour of a line ('f' when none) */
const lead = (s: string) => /^(?:§[lonmkr])*§([0-9a-g])/.exec(s)?.[1] ?? 'f';
function textFields(vals: Record<string, string>): string {
  let s = '';
  for (const [k, w] of L.hud.text as Field[]) {
    const v = ascii(vals[k] ?? '').slice(0, w);
    s += v + '~'.repeat(w - v.length);
  }
  return s;
}
const hb = (hp: number, max: number) => b2(hpBucket(hp, max));
const stTok = (m: MonData) => (m.hp <= 0 ? 'fnt' : m.st || '');
export function hudRecord(o: HudOpts): string {
  const v: Record<string, string> = {};
  const tok: string[] = [];
  if (o.theme === 'd') tok.push('D');
  if (o.banner) {
    const [t, ...rest] = o.banner.split('\n');
    v.bc = /§([0-9a-g])/.exec(t)?.[1] ?? 'f';
    v.bt = ascii(t).trim();
    v.bs = ascii(rest.join(' ')).trim();
    tok.push('N', `bp=${plateOf(v.bc)}`);
  }
  if (o.party && !o.battle) {
    tok.push('P');
    if (o.party.quest) { v.qt = o.party.quest.title; v.qg = o.party.quest.goal; tok.push('Q'); }
    for (let i = 0; i < L.hud.slots; i++) {
      const m = o.party.mons[i];
      if (!m) continue;
      v[`n${i}`] = m.nick ? m.nick : formName(m);
      v[`l${i}`] = `Lv.${m.lv}`;
      tok.push(`o${i}`, `p${i}=${m.sp}`, `f${i}=${m.hp <= 0 ? 'f' : m.uid === o.party.outUid ? 'a' : 'n'}`, `h${i}=${hb(m.hp, maxHp(m))}`);
      const st = stTok(m);
      if (st) tok.push(`s${i}=${st}`);
      if (m.shiny) tok.push(`x${i}`);
    }
  }
  if (o.battle) {
    const b = o.battle;
    tok.push('B');
    v.turn = b.turn > 0 ? `Turn ${b.turn}` : 'Battle!';
    v.trainer = b.trainer ?? '';
    for (const [s, side] of [['a', b.ally], ['f', b.foe]] as const) {
      const m = side.mon, mh = maxHp(m);
      v[`${s}n`] = side.foe ? formName(m) : (m.nick ? m.nick : formName(m));
      v[`${s}l`] = `Lv.${m.lv}`;
      v[`${s}hp`] = side.foe ? `${Math.max(0, Math.ceil((m.hp / mh) * 100))}%` : `${m.hp}/${mh}`;
      v[`${s}st`] = stageText(side.stages);
      tok.push(`${s}p=${m.sp}`, `${s}h=${hb(m.hp, mh)}`);
      const st = stTok(m);
      if (st) tok.push(`${s}s=${st}`);
      if (m.g === 0) tok.push(`${s}g=m`); else if (m.g === 1) tok.push(`${s}g=f`);
      if (m.shiny) tok.push(`${s}x`);
      if (m.fm) tok.push(`${s}m`);
      if (!side.wild) for (let i = 0; i < 6; i++) { const t = side.team[i]; tok.push(`${s}d${i}=${!t ? 'e' : t.hp <= 0 ? 'x' : t.st ? 's' : 'o'}`); }
    }
    const lines = b.log.slice(-5);
    lines.forEach((ln, i) => { v[`g${5 - lines.length + i}`] = lead(ln) + ascii(ln).trim(); });
    if (lines.length) tok.push('L');
  }
  return L.hud.prefix + textFields(v) + '|' + tok.join('|') + '|';
}

// ------------------------------------------------------------------------------------ battle cards
export type StageMap = Partial<Record<'atk' | 'def' | 'sat' | 'sdf' | 'spd' | 'acc' | 'eva', number>>;
const STAGE_ABBR: [keyof StageMap, string][] = [['atk', 'ATK'], ['def', 'DEF'], ['sat', 'ARC'], ['sdf', 'WRD'], ['spd', 'SPD'], ['acc', 'ACC'], ['eva', 'EVA']];
export function stageText(st: StageMap | undefined): string {
  if (!st) return '';
  return STAGE_ABBR.filter(([k]) => (st[k] ?? 0) !== 0).map(([k, a]) => `${a}${(st[k] ?? 0) > 0 ? '+' : ''}${st[k]}`).join(' ');
}
export interface SideView { mon: MonData; team: MonData[]; stages?: StageMap; foe: boolean; wild: boolean }
/** values of the battle card fields (data/hud_layout.json battle.side) */
export function sideValues(v: SideView, theme: Theme): Record<string, string> {
  const m = v.mon;
  const mh = maxHp(m);
  const name = v.foe ? formName(m) : (m.nick ? m.nick : formName(m));
  const vals: Record<string, string> = {
    frame: `${TX}bc_${v.foe ? 'f' : 'a'}_${theme}`, pic: portrait(m.sp), name, lv: `Lv.${m.lv}`,
    hp: hpTex(m.hp, mh), hptxt: v.foe ? `${Math.max(0, Math.ceil((m.hp / mh) * 100))}%` : `${m.hp}/${mh}`,
    st: statusTex(m), gender: m.g === 0 ? `${TX}g_m` : m.g === 1 ? `${TX}g_f` : '', shiny: m.shiny ? `${TX}shiny` : '',
    mega: m.fm ? `${TX}mega` : '', stages: stageText(v.stages),
  };
  for (let i = 0; i < 6; i++) {
    const t = v.team[i];
    vals[`d${i}`] = v.wild ? '' : !t ? `${TX}d_e` : t.hp <= 0 ? `${TX}d_x` : t.st ? `${TX}d_s` : `${TX}d_o`;
  }
  return vals;
}
// ------------------------------------------------------------------------------------ forms
const FB = L.forms.battle, FP = L.forms.party, FS = L.forms.summary, FT = L.forms.starter;
const FD = L.forms.dialog;
export const FORMS = L.forms;
function blank(n: number): Btn[] { return Array.from({ length: n }, () => ({ text: '' })); }
const IMAGE_FIELDS = new Set(['frame', 'pic', 'hp', 'st', 'gender', 'shiny', 'mega', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5']);
function putSide(b: Btn[], base: number, v: SideView, theme: Theme) {
  const vals = sideValues(v, theme);
  const ink = inkFor(theme), sub = subFor(theme);
  (L.battle.side as Field[]).forEach(([k], i) => {
    const val = vals[k] ?? '';
    if (IMAGE_FIELDS.has(k)) b[base + i] = { text: '', icon: val || undefined };
    else b[base + i] = { text: val ? (k === 'name' ? `${ink}${val}` : k === 'stages' ? `§6${val}` : `${sub}${val}`) : '' };
  });
}

export interface MoveView { key: string; pp: number; eff?: number; dmg?: [number, number] }
export interface BattleFormView {
  theme: Theme; ally: SideView; foe: SideView; turn: number; trainer?: string; log: string[]; prompt: string;
  phase: 'menu' | 'moves'; trainerBattle: boolean; moves?: MoveView[]; mega?: 'on' | 'off' | 'none';
}
export const BATTLE_FORM_TITLE = (phase: 'menu' | 'moves') => `dbm.battle.${phase}`;
export function battleForm(v: BattleFormView): { title: string; body: string; buttons: Btn[] } {
  const b = blank(FB.count);
  if (v.phase === 'menu') {
    b[0] = { text: '§lFIGHT', icon: `${TX}mn_fight` };
    b[1] = { text: '§lBAG', icon: `${TX}mn_bag` };
    b[2] = { text: '§lDBMON', icon: `${TX}mn_party` };
    b[3] = v.trainerBattle ? { text: '§lFORFEIT', icon: `${TX}mn_forfeit` } : { text: '§lRUN', icon: `${TX}mn_run` };
  } else {
    (v.moves ?? []).forEach((mv, i) => {
      const m = MOVE_BY_KEY[mv.key];
      if (!m || i > 3) return;
      const max = moveMaxPp(mv.key);
      b[i] = { text: `§l${m.name}§r\n${mv.pp <= 0 ? '§c' : '§f'}PP ${mv.pp}/${max}`, icon: `${TX}mv_${m.type}_${m.cat}` };
      b[FB.tips + i] = { text: moveTooltip(mv), icon: `${TX}tip_${m.type}` };
    });
    if (v.mega && v.mega !== 'none') b[FB.mega] = { text: '', icon: `${TX}mv_mega_${v.mega}` };
    b[FB.back] = { text: '', icon: `${TX}mv_back` };
  }
  putSide(b, FB.side0, v.ally, v.theme);
  putSide(b, FB.side1, v.foe, v.theme);
  b[FB.turn] = { text: `${inkFor(v.theme)}${v.turn > 0 ? 'Turn ' + v.turn : 'Battle!'}`, icon: `${TX}turn_${v.theme}` };
  b[FB.trainer] = { text: v.trainer ? `§e${v.trainer}` : '' };
  b[FB.log_bg] = { text: '', icon: `${TX}log_d` };
  b[FB.prompt] = { text: `§f${v.prompt}` };
  return { title: BATTLE_FORM_TITLE(v.phase), body: v.log.slice(-6).join('\n'), buttons: b };
}

export function effText(eff: number | undefined): string {
  if (eff === undefined) return '';
  if (eff === 0) return '§8No effect';
  if (eff >= 4) return '§a§lUltra effective! §r§a(x4)';
  if (eff >= 2) return '§aSuper effective (x2)';
  if (eff < 1) return `§cNot very effective (x${eff})`;
  return '§fNormal damage (x1)';
}
export function wrap(s: string, n: number): string[] {
  const out: string[] = []; let line = '';
  for (const w of s.split(/\s+/)) { if ((line + ' ' + w).trim().length > n) { if (line) out.push(line); line = w; } else line = (line + ' ' + w).trim(); }
  if (line) out.push(line);
  return out;
}
export function moveTooltip(mv: MoveView): string {
  const m = MOVE_BY_KEY[mv.key];
  if (!m) return '';
  const crit = m.effects.some((e) => e.e === 'crit') ? 13 : 4;
  const lines = [
    `§l§f${m.name}`,
    `§7Power §f${m.power || '-'}   §7Accuracy §f${m.acc ? m.acc + '%' : 'Sure hit'}`,
    `§7Category §f${m.cat[0].toUpperCase() + m.cat.slice(1)}   §7Crit §f${m.cat === 'status' ? '-' : crit + '%'}`,
    `§7PP §f${mv.pp}/${moveMaxPp(mv.key)}   §7Priority §f${m.prio > 0 ? '+' : ''}${m.prio}${m.sig ? '   §d✦ Signature' : ''}`,
  ];
  if (m.cat !== 'status') {
    const e = effText(mv.eff);
    lines.push(mv.dmg && mv.eff ? `${e} §7· §f${mv.dmg[0]}-${mv.dmg[1]}%` : e);
  }
  lines.push(...wrap(m.desc, 40).slice(0, 4).map((l) => `§7${l}`));
  return lines.join('\n');
}

// ------------------------------------------------------------------------------------ party picker
export interface PartyFormOpts { theme: Theme; header: string; activeUid?: string; back?: string }
export function partyForm(party: MonData[], o: PartyFormOpts): { title: string; buttons: Btn[] } {
  const b = blank(FP.count);
  const ink = inkFor(o.theme), sub = subFor(o.theme);
  party.slice(0, FP.slots).forEach((m, i) => {
    const mh = maxHp(m);
    const state = m.hp <= 0 ? 'f' : m.uid === o.activeUid ? 'a' : 'n';
    b[i] = { text: `${ink}${displayName(m)}${m.shiny ? ' §6★' : ''}\n${sub}Lv.${m.lv} ${m.g === 0 ? '§9♂' : m.g === 1 ? '§d♀' : ''}`, icon: portrait(m.sp) };
    b[FP.hp + i] = { text: `${sub}${m.hp}/${mh}`, icon: hpTex(m.hp, mh) };
    b[FP.st + i] = { text: '', icon: statusTex(m) || undefined };
    b[FP.frame + i] = { text: '', icon: `${TX}pc_${state}_${o.theme}` };
  });
  if (o.back !== '') b[FP.back] = { text: `${ink}${o.back ?? 'Back'}`, icon: `${TX}bt_${o.theme}` };
  b[FP.bg] = { text: '', icon: `${TX}pn_${o.theme}` };
  b[FP.header] = { text: `${ink}§l${o.header}` };
  return { title: 'dbm.party', buttons: b };
}

// ------------------------------------------------------------------------------------ summary
export type SummaryTab = 'info' | 'moves' | 'stats';
export interface SummaryOpts { theme: Theme; tab: SummaryTab; actions: string[]; canPrev: boolean; canNext: boolean }
const STAT_ROWS: [keyof ReturnType<typeof calcStats>, string][] = [['hp', 'HP'], ['atk', 'Attack'], ['def', 'Defense'], ['sat', 'Arcana'], ['sdf', 'Ward'], ['spd', 'Speed']];
export function summaryForm(m: MonData, o: SummaryOpts): { title: string; buttons: Btn[] } {
  const b = blank(FS.count);
  const sp = SPECIES_BY_KEY[m.sp];
  const ink = inkFor(o.theme), sub = subFor(o.theme);
  const tabs: SummaryTab[] = ['info', 'moves', 'stats'];
  tabs.forEach((t, i) => { b[FS.tabs + i] = { text: `${t === o.tab ? '§0§l' : ink}${t[0].toUpperCase() + t.slice(1)}`, icon: `${TX}${t === o.tab ? 'tabon' : 'tab'}_${o.theme}` }; });
  b[FS.close] = { text: `${ink}X`, icon: `${TX}bt_${o.theme}` };
  b[FS.prev] = o.canPrev ? { text: `${ink}< Prev`, icon: `${TX}bt_${o.theme}` } : { text: '' };
  b[FS.next] = o.canNext ? { text: `${ink}Next >`, icon: `${TX}bt_${o.theme}` } : { text: '' };
  o.actions.slice(0, FS.nactions).forEach((a, i) => { if (a) b[FS.actions + i] = { text: `${ink}${a}`, icon: `${TX}bt_${o.theme}` }; });
  const mh = maxHp(m);
  b[FS.name] = { text: `${ink}§l${displayName(m)}`, icon: portrait(m.sp) };
  b[FS.lvline] = { text: `${sub}Lv. §r${ink}${m.lv}  ${m.g === 0 ? '§9♂' : m.g === 1 ? '§d♀' : ''}${m.shiny ? '  §6★ Shiny' : ''}  ${sub}#${String(sp?.id ?? 0).padStart(3, '0')}` };
  b[FS.type1] = { text: '', icon: sp ? `${TX}tp_${sp.types[0]}` : undefined };
  b[FS.type2] = { text: '', icon: sp?.types[1] ? `${TX}tp_${sp.types[1]}` : undefined };
  b[FS.hp] = { text: `${sub}HP ${ink}${m.hp}/${mh}${m.st ? '  §6' + m.st.toUpperCase() : ''}`, icon: hpTex(m.hp, mh) };
  const lo = sp ? xpForLevel(sp.growth, m.lv) : 0, hi = sp ? xpForLevel(sp.growth, m.lv + 1) : 1;
  const r = m.lv >= 100 ? 1 : Math.max(0, Math.min(1, (m.xp - lo) / Math.max(1, hi - lo)));
  b[FS.xp] = { text: `${sub}EXP ${ink}${m.lv >= 100 ? 'MAX' : `${hi - m.xp} to Lv.${m.lv + 1}`}`, icon: barTex('xp', r) };
  const nat = NATURES[m.nat];
  const ab = abilityOf(m);
  const statName = (k: string | null) => STAT_ROWS.find(([s]) => s === k)?.[1] ?? '';
  b[FS.info] = { text: [
    `${sub}Species  ${ink}${sp?.name ?? m.sp}  ${sub}(${sp?.types.map(typeName).join(' / ')})`,
    `${sub}Trainer  ${ink}${m.ot || '?'}   ${sub}Capsule ${ink}${ITEM_BY_KEY[m.cap]?.name ?? 'Capsule'}`,
    `${sub}Nature  ${ink}${nat?.name ?? '?'}${nat?.up ? `  §a+${statName(nat.up)} §c-${statName(nat.down)}` : ''}`,
    `${sub}Ability  §d${abilityName(ab)}`,
    `${sub}${(ABILITIES[ab]?.desc ?? '').slice(0, 90)}`,
    `${sub}Friendship  ${ink}${m.fr}   ${sub}Held ${ink}${m.held ? ITEM_BY_KEY[m.held]?.name ?? m.held : 'None'}`,
    sp?.mega ? `§dCan Mega Evolve into ${sp.mega.name}` : '',
    '',
    `${sub}${sp?.dex ?? ''}`,
  ].filter((x, i) => x || i === 7).join('\n') };
  m.mv.slice(0, 4).forEach((x, i) => {
    const mv = MOVE_BY_KEY[x.k];
    if (!mv) return;
    b[FS.moves + i] = { text: `§l${mv.name}§r\n§fPP ${x.pp}/${moveMaxPp(x.k)}`, icon: `${TX}mv_${mv.type}_${mv.cat}` };
    b[FS.moveinfo + i] = { text: `${sub}Pow ${ink}${mv.power || '-'}\n${sub}Acc ${ink}${mv.acc ? mv.acc : '--'}\n${mv.sig ? '§d✦ Signature' : `${sub}${typeName(mv.type)}`}` };
  });
  const s = calcStats(m);
  STAT_ROWS.forEach(([k, n], i) => {
    const up = nat?.up === k ? ' §a▲' : nat?.down === k ? ' §c▼' : '';
    b[FS.stats + i] = { text: `${sub}${n}  ${ink}${s[k]}${up}`, icon: barTex('sb', Math.min(1, s[k] / (k === 'hp' ? 400 : 300))) };
  });
  const ivT = m.iv.reduce((a, c) => a + c, 0), evT = m.ev.reduce((a, c) => a + c, 0);
  b[FS.statfoot] = { text: `${sub}IVs ${ink}${m.iv.join(' / ')} ${sub}(${ivT}/186)\n${sub}EVs ${ink}${m.ev.join(' / ')} ${sub}(${evT}/510)\n${sub}Base total ${ink}${sp ? Object.values(sp.stats).reduce((a, c) => a + c, 0) : 0}` };
  b[FS.bg] = { text: '', icon: `${TX}pn_${o.theme}` };
  b[FS.pbg] = { text: '', icon: `${TX}pbg_${o.theme}` };
  b[FS.inner] = { text: '', icon: `${TX}pn2_${o.theme}` };
  return { title: `dbm.summary.${o.tab}`, buttons: b };
}

// ------------------------------------------------------------------------------------ starter select
export function starterForm(keys: string[], sel: number, theme: Theme): { title: string; buttons: Btn[] } {
  const b = blank(FT.count);
  const ink = inkFor(theme), sub = subFor(theme);
  keys.slice(0, FT.ntiles).forEach((k, i) => {
    b[FT.tiles + i] = { text: SPECIES_BY_KEY[k]?.name ?? k, icon: portrait(k) };
    b[FT.frames + i] = { text: '', icon: i === sel ? `${TX}tl_s` : `${TX}tl_${theme}` };
  });
  const sp = SPECIES_BY_KEY[keys[sel]];
  b[FT.close] = { text: `${ink}X`, icon: `${TX}bt_${theme}` };
  b[FT.title] = { text: `${ink}§lChoose your partner!` };
  if (sp) {
    const finalKey = finalForm(sp.key);
    const sig = SPECIES_BY_KEY[finalKey]?.signature ? MOVE_BY_KEY[SPECIES_BY_KEY[finalKey].signature as string] : undefined;
    b[FT.big] = { text: '', icon: portrait(sp.key) };
    b[FT.name] = { text: `${ink}§l${sp.name}` };
    b[FT.type1] = { text: '', icon: `${TX}tp_${sp.types[0]}` };
    b[FT.type2] = { text: '', icon: sp.types[1] ? `${TX}tp_${sp.types[1]}` : undefined };
    b[FT.dex] = { text: `${sub}${wrap(sp.dex, 46).slice(0, 3).join('\n')}` };
    b[FT.sig] = { text: sig ? `§d✦ ${SPECIES_BY_KEY[finalKey].name}: ${sig.name}` : '' };
    b[FT.go] = { text: '§f§lI CHOOSE YOU!', icon: `${TX}bt_go` };
  }
  b[FT.bg] = { text: '', icon: `${TX}pn_${theme}` };
  b[FT.pbg] = { text: '', icon: `${TX}pbg_${theme}` };
  b[FT.inner] = { text: '', icon: `${TX}pn2_${theme}` };
  return { title: 'dbm.starter', buttons: b };
}
function finalForm(k: string): string {
  let cur = SPECIES_BY_KEY[k];
  for (let i = 0; i < 4 && cur?.evolves?.length; i++) cur = SPECIES_BY_KEY[cur.evolves[0].to];
  return cur?.key ?? k;
}
export function statusOf(m: MonData): Status { return m.st; }

// ------------------------------------------------------------------------------------ story dialogue
export type Faction = 'hero' | 'rival' | 'hollow' | 'legend' | 'elder' | 'league' | 'ally' | 'folk';
export interface DialogView { name: string; pic: string; faction: Faction; tag?: string; choices?: string[] }
/** Story dialogue box: portrait, faction name plate, text in the form body, up to 4 choices (or a next arrow). */
export function dialogForm(v: DialogView): { title: string; buttons: Btn[] } {
  const b = blank(FD.count);
  const ch = (v.choices ?? []).slice(0, FD.nchoices);
  ch.forEach((c, i) => (b[FD.choices + i] = { text: `§f${c}`, icon: `${TX}dlg_ch` }));
  if (!ch.length) b[FD.next] = { text: '', icon: `${TX}dlg_next` };
  b[FD.name] = { text: `§f§l${v.name}`, icon: `${TX}np_${v.faction}` };
  b[FD.pic] = { text: '', icon: v.pic };
  b[FD.box] = { text: '', icon: `${TX}dlg_box` };
  b[FD.frame] = { text: '', icon: `${TX}dlg_pf` };
  b[FD.tag] = { text: v.tag ? `§7${v.tag}` : '' };
  return { title: 'dbm.dialog', buttons: b };
}

// ------------------------------------------------------------------------------------ DBMon Pad menus
/** Screens that already have their own layout (battle, party, summary, starter, dialogue and the Pad menus
 *  themselves): their title starts with "dbm.", and they must be shown exactly as built, never re-wrapped
 *  into a Pad menu page (that would scramble the layout and the button indices). */
export const isCustomScreen = (title: string) => title.startsWith('dbm.');
/** Slots per layout of the generic menu screen (tools/gen/uiscreens.mjs MENU_LAYOUTS). */
export const MENU_SLOTS = { a: 10, b: 6 } as const;
export type MenuLayout = keyof typeof MENU_SLOTS;
/** Picks a layout: a big text area when the body is long, else room for more tiles. */
export function menuLayout(body: string, buttons: number): MenuLayout {
  const lines = body.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.replace(/§./g, '').length / 64)), 0);
  return lines > 4 && buttons <= 6 ? 'b' : lines > 7 ? 'b' : 'a';
}
export interface MenuPage { title: string; buttons: { text: string; icon?: string }[]; map: number[] }
/**
 * One page of a menu: up to the layout's slot count; long lists get "Prev"/"Next" tiles in the last two
 * slots. map[i] = original button index for slot i, -2 = previous page, -3 = next page, -1 = empty.
 */
export function menuPage(layout: MenuLayout, title: string, buttons: { text: string; icon?: string }[], page: number): MenuPage & { pages: number } {
  const n = MENU_SLOTS[layout];
  const paged = buttons.length > n;
  const per = paged ? n - 2 : n;
  const pages = Math.max(1, Math.ceil(buttons.length / per));
  const pg = Math.min(Math.max(0, page), pages - 1);
  const out: { text: string; icon?: string }[] = [], map: number[] = [];
  for (let i = 0; i < per; i++) {
    const j = pg * per + i;
    if (j < buttons.length) { out.push(buttons[j]); map.push(j); } else if (paged) { out.push({ text: '' }); map.push(-1); }
  }
  if (paged) {
    out.push(pg > 0 ? { text: '§7< Prev page', icon: 'textures/ui/dbmon/btn_back' } : { text: '' }); map.push(pg > 0 ? -2 : -1);
    out.push(pg < pages - 1 ? { text: `§aNext page >  §7${pg + 1}/${pages}`, icon: 'textures/ui/dbmon/btn_next' } : { text: '' }); map.push(pg < pages - 1 ? -3 : -1);
  }
  const t = pages > 1 ? `${title} (${pg + 1}/${pages})` : title;
  return { title: `dbm.menu.${layout}|${t}`, buttons: out, map, pages };
}
