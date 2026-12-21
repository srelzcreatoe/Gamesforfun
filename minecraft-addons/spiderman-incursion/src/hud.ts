import { Player, system } from '@minecraft/server';
import { abilityOf, TOGGLE_HIDE, TOGGLE_SHOW } from './abilities';
import { raging } from './buffs';
import { inCinematic } from './cinema';
import { comboCount } from './combat';
import { activeCrime } from './crimes';
import { data } from './data';
import {
  ammo, cooldown, gadgetLevel, selectedGadget, selectedSym, shieldState, SUIT_POWERS, suitPowerKey,
} from './kit';
import { moveInfo, state, swingPreview, swingRange, WEB_TOOLS, webLength } from './powers';
import { worn } from './suits';
import { clamp, hudBar, noteAge, safe } from './util';

/**
 * The HUD panel in the action bar: what the item in your hand is doing right now, with a bar.
 * Built from custom font glyphs (RP/font/glyph_E6.png): coloured bar segments and small icons.
 */
export const G = {
  green: '\uE600', red: '\uE601', gold: '\uE602', cyan: '\uE603', purple: '\uE604', white: '\uE605',
  empty: '\uE606', blue: '\uE607',
  swing: '\uE610', webs: '\uE611', strike: '\uE612', gadgets: '\uE613', sense: '\uE614', symbiote: '\uE615',
  power: '\uE616', organic: '\uE617', wheel: '\uE618',
  heart: '\uE620', shield: '\uE621', bolt: '\uE622', star: '\uE623', alert: '\uE624', dot: '\uE625',
  cross: '\uE626', arrow: '\uE627', fist: '\uE628', crime: '\uE629',
};

export function segBar(frac: number, on: string, n = 10): string {
  const k = Math.round(clamp(frac, 0, 1) * n);
  return '§f' + on.repeat(k) + G.empty.repeat(n - k);
}

const preview = new Map<string, { at: number; v: ReturnType<typeof swingPreview> }>();
const lastSlot = new Map<string, { slot: number; at: number }>();
/** Ticks the game shows the item name + "can't be moved" popup after a slot change: the panel waits. */
const POPUP_TICKS = 44;

function swingLine(p: Player): string {
  const s = state(p);
  const len = webLength(p);
  const sb = data(p).settings.sidebar !== false;
  const mi = moveInfo(p);
  // with the sidebar on, speed and chain live there; the panel only says what the web is doing
  const fast = sb ? '' : `§7· §b${mi.speed} m/s${mi.chain >= 2 ? ` §7· §6x${mi.chain}` : ''}`;
  if (s.swing && len !== undefined) return `§f${G.dot} §aWeb Connected §7· §f${len}m ${fast}\n§8jump at the top: §bPerfect Release`;
  if (s.zip && len !== undefined) return `§f${G.dot} §aWeb Zip §7· §f${len}m ${fast}`;
  let c = preview.get(p.id);
  if (!c || system.currentTick - c.at >= 8) {
    c = { at: system.currentTick, v: safe(() => swingPreview(p)) };
    preview.set(p.id, c);
  }
  const v = c.v;
  if (v && !v.sky) return `§f${G.arrow} §bSwing Point §f${v.dist} blocks`;
  if (v && v.sky) return `§f${G.arrow} §7Sky web §8(no building in reach)`;
  return `§f${G.cross} §cNo Swing Point: §7max. ${swingRange(p)} blocks`;
}

function focusLine(p: Player): string {
  const f = Math.round(state(p).focus);
  const combo = comboCount(p);
  return `§cFOCUS §f${f}/100 ${segBar(f / 100, G.red)}${combo >= 2 ? `  §6§l${combo}x` : ''}`;
}

function cdText(left: number) {
  return left <= 0 ? '§aReady' : `§f${left}s`;
}

function panel(p: Player, key: string | undefined): string | undefined {
  const d = data(p);
  switch (key) {
    case 'swing': {
      const s = state(p);
      return s.focus > 0 ? `${swingLine(p)}\n${focusLine(p)}` : swingLine(p);
    }
    case 'webs': {
      const a = ammo(p);
      const name = d.hormone >= 2 ? 'Organic Web' : 'Web Cartridge';
      return `§f${d.hormone >= 2 ? G.organic : G.webs} §a${name} §f${a.cur}/${a.max}\n${segBar(a.cur / a.max, G.green)}`;
    }
    case 'strike':
      return `§f${G.strike} ${focusLine(p)}`;
    case 'gadgets': {
      const g = selectedGadget(d);
      const c = cooldown(p, 'g:' + g.id);
      const sh = shieldState(p);
      const extra = sh ? `  §f${G.shield} §b${sh.hits}/${sh.max}` : '';
      return `§f${G.gadgets} §e${g.name} §7Lv.${gadgetLevel(d)} §r${cdText(c.left)}${extra}\n${segBar(c.frac, G.cyan)}`;
    }
    case 'sense': {
      const s = state(p);
      const left = Math.max(0, Math.ceil((s.pulseReady - system.currentTick) / 20));
      return `§f${G.sense} §6Spider-Sense §r${cdText(left)}  §7sneak: §fFocus Heal\n${focusLine(p)}`;
    }
    case 'symbiote': {
      const pw = selectedSym(d);
      const c = cooldown(p, 's:' + pw.id);
      const rage = raging(p) ? '  §4§lRAGE' : '';
      return `§f${G.symbiote} §5${pw.name} §r${cdText(c.left)}${rage}\n${segBar(c.frac, G.purple)}`;
    }
    case 'toggle_hide':
      return '§c\u2716 §fTap: §cput abilities away§7 (your items come back)\n§7Sneak + tap: §fSpider Wheel';
    case 'toggle_show':
      return '§e\u2726 §fTap: §ebring abilities back\n§7Sneak + tap: §fSpider Wheel';
    case 'power': {
      const k = suitPowerKey(p);
      const full = worn(p).full;
      if (!k || !full) return `§f${G.power} §6Suit Power §7· wear a complete suit`;
      const c = cooldown(p, k);
      return `§f${G.power} §6${SUIT_POWERS[full].name} §r${cdText(c.left)}\n${segBar(c.frac, G.gold)}`;
    }
  }
  return undefined;
}

export function tickHud(p: Player) {
  const d = data(p);
  if (!d.settings.hud || inCinematic(p)) return;
  if (noteAge(p) < 40) return;
  // after a hotbar switch the game shows the item name and its lock text right where this panel is
  const slot = p.selectedSlotIndex;
  const ls = lastSlot.get(p.id);
  if (!ls || ls.slot !== slot) {
    lastSlot.set(p.id, { slot, at: system.currentTick });
    if (ls) hudBar(p, '');
    return;
  }
  if (system.currentTick - ls.at < POPUP_TICKS) return;
  const held = safe(() => p.getComponent('minecraft:inventory')?.container?.getItem(p.selectedSlotIndex)?.typeId);
  const key = !held ? undefined : WEB_TOOLS.includes(held) ? 'swing' : held === TOGGLE_HIDE ? 'toggle_hide'
    : held === TOGGLE_SHOW ? 'toggle_show' : abilityOf(held)?.key;
  let text = d.powers ? panel(p, key) : undefined;
  const crime = d.settings.sidebar === false ? activeCrime(p) : undefined;
  if (crime) {
    const line = `§f${G.crime} §cCRIME §f${crime.kind} ${crime.threatName} §f${crime.dist}m ${crime.rel} §7(${crime.left}/${crime.total})`;
    text = text ? `${line}\n${text}` : line;
  }
  if (!text && d.powers && state(p).focus > 0 && comboCount(p) >= 2) text = focusLine(p);
  if (text) hudBar(p, text);
}

export function dropHud(id: string) {
  preview.delete(id);
  lastSlot.delete(id);
}
