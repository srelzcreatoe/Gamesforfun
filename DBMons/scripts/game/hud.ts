// Custom HUD: the resource pack's JSON UI (ui/hud_screen.json) renders two panels that are fed
// through the title channel:  title "dbp:<party panel text>"  and  subtitle "dbb:<battle panel text>".
// The vanilla title display is hidden whenever the title starts with our prefix.
import { Player, system, HudElement, HudVisibility } from '@minecraft/server';
import { SPECIES_BY_KEY } from '../core/data';
import { maxHp, displayName, xpForLevel } from '../core/mon';
import { speciesGlyph, hpBar, statusGlyph, icon, xpBar } from '../core/glyphs';
import { getData, badgeCount } from './store';
import type { MonData } from '../core/types';

interface HudState { party: string; battle: string; sent: string; at: number; hidden: boolean }
const state = new Map<string, HudState>();

function st(p: Player): HudState {
  let s = state.get(p.id);
  if (!s) { s = { party: '', battle: '', sent: '', at: 0, hidden: false }; state.set(p.id, s); }
  return s;
}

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
  return [header, ...lines].join('\n');
}

/** Battle panel text (set by the battle controller). Empty string hides it. */
export function setBattleHud(p: Player, text: string) {
  const s = st(p);
  s.battle = text;
  push(p, true);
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

function push(p: Player, force = false) {
  const s = st(p);
  const party = partyText(p);
  const now = system.currentTick;
  const key = party + '|' + s.battle;
  if (!force && key === s.sent && now - s.at < 100) return;
  s.party = party;
  s.sent = key;
  s.at = now;
  try {
    p.onScreenDisplay.setTitle('dbp:' + party, { subtitle: 'dbb:' + s.battle, fadeInDuration: 0, stayDuration: 400, fadeOutDuration: 0 });
  } catch { /* player gone */ }
}

export function hudTick(p: Player) { push(p); }
export function hudRefresh(p: Player) { push(p, true); }
export function hudForget(id: string) { state.delete(id); }

/** Hide vanilla hunger/armor/etc. during battles for a clean battle view. */
export function battleHudMode(p: Player, on: boolean) {
  try {
    if (on) p.onScreenDisplay.setHudVisibility(HudVisibility.Hide, [HudElement.Hunger, HudElement.Armor, HudElement.Health, HudElement.ProgressBar, HudElement.AirBubbles, HudElement.StatusEffects, HudElement.ItemText]);
    else p.onScreenDisplay.setHudVisibility(HudVisibility.Reset);
  } catch { /* ignore */ }
}
