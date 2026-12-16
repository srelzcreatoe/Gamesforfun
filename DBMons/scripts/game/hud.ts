// HUD controller. The resource pack's ui/hud_screen.json reads two channels:
//   title    - party column record "dbq|..." (+ banner text after the record)   [Cobblemon-style]
//              or "dbp:<text>" for the classic text panel                         [Classic]
//   subtitle - battle card record "dbc|..." (+ battle log after the record)       [Cobblemon-style]
//              or "dbb:<text>"                                                    [Classic]
// Every title we send carries one of these prefixes, so the vanilla title display stays hidden for them.
import { Player, system, HudElement, HudVisibility } from '@minecraft/server';
import { SPECIES_BY_KEY } from '../core/data';
import { maxHp, displayName, xpForLevel } from '../core/mon';
import { speciesGlyph, hpBar, statusGlyph, icon, xpBar } from '../core/glyphs';
import { partyRecord, battleRecord, titleRecord, type SideView, type Theme } from '../core/uicodec';
import { getData, badgeCount } from './store';
import type { MonData } from '../core/types';

export interface BattleView { ally: SideView; foe: SideView; turn: number; trainer?: string; log: string[]; formOpen?: boolean; classic: string }
interface HudState { battle?: BattleView; banner: string; bannerUntil: number; sent: string; at: number; cleared: boolean }
const state = new Map<string, HudState>();

function st(p: Player): HudState {
  let s = state.get(p.id);
  if (!s) { s = { banner: '', bannerUntil: 0, sent: '', at: 0, cleared: true }; state.set(p.id, s); }
  return s;
}

export const cobbleUI = (p: Player) => getData(p).ui !== 'k';

/** Story quest tracker line (set by story.ts; kept as a hook so the HUD has no story dependency). */
export interface QuestLine { title: string; goal: string }
let questOf: (p: Player) => QuestLine | undefined = () => undefined;
export function setQuestProvider(f: (p: Player) => QuestLine | undefined) { questOf = f; }
function questSafe(p: Player): QuestLine | undefined { try { return questOf(p); } catch { return undefined; } }
export const themeOf = (p: Player): Theme => (getData(p).theme === 'd' ? 'd' : 'l');

// ------------------------------------------------------------------------------------ classic text
export function monLine(m: MonData, active: boolean): string {
  const sp = SPECIES_BY_KEY[m.sp];
  const mh = maxHp(m);
  const name = displayName(m);
  const nm = (active ? '§e' : '§f') + (name.length > 11 ? name.slice(0, 10) + '.' : name);
  const fainted = m.hp <= 0;
  const status = fainted ? icon('faint') : m.st ? statusGlyph(m.st) : '';
  return `${speciesGlyph(sp?.id ?? 1)} ${nm} §7${m.lv}${m.shiny ? ' §e' + icon('shiny') : ''}\n  ${hpBar(m.hp, mh)} ${status}`;
}
function partyText(p: Player): string {
  const d = getData(p);
  if (!d.hud || !d.party.length) return '';
  const lines = d.party.map((m) => monLine(m, m.uid === d.out));
  const header = `§l§6DB MONS§r  §7${icon('coin')}§e${d.coins}  §7${icon('badge_empty')}§f${badgeCount(d)}/8`;
  const q = questSafe(p);
  const quest = q ? [`§6${q.title}`, `§7${q.goal}`] : [];
  return [header, ...lines, ...quest].join('\n');
}
export function battleSideText(m: MonData, foe: boolean, trainerName?: string): string {
  const sp = SPECIES_BY_KEY[m.sp];
  const mh = maxHp(m);
  const name = foe ? (sp?.name ?? m.sp) : displayName(m);
  const status = m.hp <= 0 ? ' §c' + icon('faint') : m.st ? ' ' + statusGlyph(m.st) : '';
  const hp = foe ? `§7${Math.round((m.hp / mh) * 100)}%` : `§f${m.hp}§7/${mh}`;
  const head = `${speciesGlyph(sp?.id ?? 1)} ${foe ? '§c' : '§b'}${name}${m.shiny ? ' §e' + icon('shiny') : ''} §7Lv.${m.lv}${status}`;
  let s = `${head}\n${hpBar(m.hp, mh, 8)} ${hp}`;
  if (!foe) {
    const lo = xpForLevel(sp.growth, m.lv), hi = xpForLevel(sp.growth, m.lv + 1);
    s += `\n${xpBar(hi > lo ? (m.xp - lo) / (hi - lo) : 0, 8)}`;
  } else if (trainerName) s = `§7${trainerName}\n` + s;
  return s;
}

// ------------------------------------------------------------------------------------ battle + banner
/** Battle view (set by the battle controller every time something changes). undefined = battle over. */
export function setBattleView(p: Player, v: BattleView | undefined) {
  st(p).battle = v;
  push(p, true);
}
/** Big centred text (signature moves, Mega Evolution, badges). Does not disturb the HUD channels. */
export function hudBanner(p: Player, text: string, ticks = 50) {
  const s = st(p);
  if (!cobbleUI(p)) {
    const [t, sub] = text.split('\n');
    try { p.onScreenDisplay.setTitle(t, { subtitle: sub ?? '', fadeInDuration: 4, stayDuration: ticks, fadeOutDuration: 10 }); } catch { /* gone */ }
    s.bannerUntil = system.currentTick + ticks + 14;
    s.banner = '';
    return;
  }
  s.banner = text;
  s.bannerUntil = system.currentTick + ticks;
  push(p, true);
  system.runTimeout(() => { if (s.banner === text && system.currentTick >= s.bannerUntil) { s.banner = ''; push(p, true); } }, ticks + 1);
}

function push(p: Player, force = false) {
  const s = st(p);
  const d = getData(p);
  const now = system.currentTick;
  if (now < s.bannerUntil && !cobbleUI(p)) return; // a classic title banner is showing
  let title = '', subtitle = '';
  if (cobbleUI(p)) {
    const theme = themeOf(p);
    const show = d.hud && d.party.length > 0 && !s.battle;
    const banner = now < s.bannerUntil ? s.banner : '';
    // the title carries only the banner; party column + quest (or the battle cards) ride in the subtitle,
    // the channel whose texture fields are known to resolve reliably in game
    if (show || banner || s.battle) title = titleRecord(banner);
    if (s.battle) subtitle = battleRecord(s.battle.ally, s.battle.foe, { theme, show: !s.battle.formOpen, turn: s.battle.turn, trainer: s.battle.trainer, log: s.battle.log });
    else if (show) subtitle = partyRecord(d.party, d.out, { theme, show, quest: questSafe(p) });
  } else {
    const party = partyText(p);
    if (party || s.battle) { title = 'dbp:' + party; subtitle = 'dbb:' + (s.battle?.classic ?? ''); }
  }
  const key = title + '\u0001' + subtitle;
  if (!title) {
    if (!s.cleared) { s.cleared = true; s.sent = ''; try { p.runCommand('title @s clear'); } catch { /* gone */ } }
    return;
  }
  if (!force && key === s.sent && now - s.at < 100) return;
  s.sent = key;
  s.at = now;
  s.cleared = false;
  try {
    p.onScreenDisplay.setTitle(title, { subtitle, fadeInDuration: 0, stayDuration: 400, fadeOutDuration: 0 });
  } catch { /* player gone */ }
}

export function hudTick(p: Player) { push(p); }
export function hudRefresh(p: Player) { push(p, true); }
export function hudForget(id: string) { state.delete(id); }

/** Hide vanilla hunger/armor/hotbar during battles for a clean battle view. */
export function battleHudMode(p: Player, on: boolean) {
  try {
    if (on) p.onScreenDisplay.setHudVisibility(HudVisibility.Hide, [HudElement.Hunger, HudElement.Armor, HudElement.Health, HudElement.ProgressBar, HudElement.AirBubbles, HudElement.StatusEffects, HudElement.ItemText, HudElement.Hotbar]);
    else p.onScreenDisplay.setHudVisibility(HudVisibility.Reset);
  } catch { /* ignore */ }
}
