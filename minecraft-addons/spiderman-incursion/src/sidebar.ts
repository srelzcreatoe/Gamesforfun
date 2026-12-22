import { DisplaySlotId, Entity, ObjectiveSortOrder, Player, ScoreboardObjective, system, world } from '@minecraft/server';
import { inCinematic } from './cinema';
import { activeCrime } from './crimes';
import { data } from './data';
import { ammo } from './kit';
import { direction, foeName, hostilesNear, moveInfo, state, webLength } from './powers';
import { xpToNext } from './stats';
import { currentObjective } from './story';
import { battleTarget } from './battleworld';
import { doomTarget, heartLines } from './doomsday';
import { navTarget } from './landmarks';
import { worn } from './suits';
import { players, safe, V, valid } from './util';

/**
 * SPIDER-OS sidebar: a scoreboard on the right side of the screen with the numbers that used to crowd
 * the middle (swing speed, enemies and how far they are, crime, boss, mission). Every line is a
 * scoreboard "fake player" whose name is the coloured text; the score only sets the order and the
 * resource pack hides it (RP/ui/scoreboards.json).
 *
 * The sidebar is one per world, so with several players online each gets a short block of lines.
 */

const OBJ = 'spidey_os';
const TITLE = '§c§l\u2726 §fSPIDER§c-§fOS §c\u2726';
/** Visible text is kept short: the sidebar is ~26 characters wide on a phone at normal GUI scale. */
const WIDTH = 24;

let shown: string[] = [];
let claimed = false;

function objective(): ScoreboardObjective | undefined {
  return safe(() => world.scoreboard.getObjective(OBJ) ?? world.scoreboard.addObjective(OBJ, TITLE));
}

/** Text cut to the sidebar width (colour codes don't count). */
function fit(t: string, max = WIDTH): string {
  let out = '';
  let n = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '\u00a7' && i + 1 < t.length) {
      out += c + t[i + 1];
      i++;
      continue;
    }
    if (n >= max) return out + '.';
    out += c;
    n++;
  }
  return out;
}

/** Splits plain text into at most two lines of the sidebar width, on word breaks. */
function wrap2(t: string, max = WIDTH - 2): string[] {
  const words = t.split(' ');
  const lines: string[] = [''];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    if (!cur.length) lines[lines.length - 1] = w;
    else if (cur.length + 1 + w.length <= max) lines[lines.length - 1] = cur + ' ' + w;
    else if (lines.length < 2) lines.push(w);
    else {
      lines[1] = fit(lines[1] + ' ' + w, max);
      break;
    }
  }
  return lines.map((l) => fit(l, max));
}

function arrow(dir: string): string {
  return dir.startsWith('▲') ? '§a▲' : dir.startsWith('▼') ? '§6▼' : dir.startsWith('▶') ? '§e▶' : '§e◀';
}

function bossNear(p: Player): Entity | undefined {
  const list = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 64, families: ['spidey_boss'] }), []) ?? [];
  const venom = safe(() => p.dimension.getEntities({ location: p.location, maxDistance: 64, type: 'spidey:venom' }), []) ?? [];
  let best: Entity | undefined;
  let bd = 1e9;
  for (const e of [...list, ...venom]) {
    if (e.typeId === 'spidey:incursion_core' && safe(() => e.getProperty('spidey:shield')) !== false) continue;
    const dd = V.dist(e.location, p.location);
    if (dd < bd) {
      bd = dd;
      best = e;
    }
  }
  return best;
}

function hpPct(e: Entity): number {
  const h = safe(() => e.getComponent('minecraft:health'));
  if (!h || h.effectiveMax <= 0) return 0;
  return Math.max(0, Math.round((h.currentValue / h.effectiveMax) * 100));
}

function enemyLines(p: Player, max: number): { count: number; lines: string[] } {
  const s = state(p);
  const now = system.currentTick;
  // right after a spider-sense pulse: what it found (it reaches further than the live scan)
  if (s.threatUntil > now && s.threats.length) {
    return {
      count: s.threats.length,
      lines: s.threats.slice(0, max).map((t) => fit(` §c\u00bb §f${t.name} §7${t.dist}m ${arrow(t.dir)}`)),
    };
  }
  const foes = (safe(() => hostilesNear(p, p.location, 28), []) ?? [])
    .filter((e) => e.typeId !== 'spidey:incursion_core')
    .map((e) => ({ e, d: V.dist(e.location, p.location) }))
    .sort((a, b) => a.d - b.d);
  return {
    count: foes.length,
    lines: foes.slice(0, max).map(({ e, d }) => fit(` §c\u00bb §f${foeName(e)} §7${Math.round(d)}m ${arrow(direction(p, e.location))}`)),
  };
}

function swingLine(p: Player): string {
  const s = state(p);
  const mi = moveInfo(p);
  const len = webLength(p);
  const chain = mi.chain >= 2 ? ` §6x${mi.chain}` : '';
  if (s.swing && len !== undefined) return `§b§lSWING §r§f${mi.speed} §7m/s §a${len}m${chain}`;
  if (s.zip) return `§b§lZIP §r§f${mi.speed} §7m/s${chain}`;
  if (s.glide) return `§b§lGLIDE §r§f${mi.speed} §7m/s${chain}`;
  return `§b§lSPEED §r§f${mi.speed} §7m/s${chain}`;
}

/** The full sidebar for one player (single player). */
function soloLines(p: Player): string[] {
  const d = data(p);
  const out: string[] = [];
  const h = d.hero;
  const pct = Math.floor((h.xp / xpToNext(h.level)) * 100);
  out.push(`§6§lHERO §r§eLv.${h.level} §7XP §f${pct}%${h.points ? ` §a+${h.points}` : ''}`);
  if (d.powers) {
    out.push(swingLine(p));
    const a = ammo(p);
    out.push(`§a§lWEBS §r§f${a.cur}§7/${a.max}`);
  }
  const boss = bossNear(p);
  if (boss) {
    out.push('');
    out.push(fit(`§5§lBOSS §r§f${foeName(boss)} §c${hpPct(boss)}%`));
  }
  const en = enemyLines(p, boss ? 2 : 3);
  out.push('');
  out.push(en.count ? `§c§lENEMIES §r§f${en.count}` : '§c§lENEMIES §r§7none near');
  out.push(...en.lines);
  const crime = activeCrime(p);
  if (crime) {
    out.push('');
    out.push(fit(`§4§lCRIME §r§f${crime.kind}`));
    out.push(fit(` §e${crime.dist}m ${crime.dir} §7${crime.left}/${crime.total} left`));
  }
  const o = currentObjective(d);
  if (o) {
    out.push('');
    out.push('§e§lMISSION');
    for (const l of wrap2(o.text)) out.push(` §f${l}`);
    if (o.goal > 1) out.push(` §7Progress §f${Math.min(d.prog, o.goal)}§7/${o.goal}`);
    out.push(...heartLines(p));
    const nav = navTarget(p, o.kind) ?? doomTarget(p, o.kind) ?? battleTarget(p, o.kind);
    if (nav) {
      const dist = Math.round(V.dist(p.location, nav.at));
      out.push(fit(` §b➤ ${nav.name} §f${dist}m ${arrow(direction(p, nav.at))}`));
    }
  }
  if (worn(p).full === 'black' && d.corruption < 100) out.push(`§d§lBOND §r§f${Math.floor(d.corruption)}%`);
  return out;
}

/** A short block per player when several are online. */
function multiLines(list: Player[]): string[] {
  const out: string[] = [];
  for (const p of list.slice(0, 4)) {
    const d = data(p);
    const en = enemyLines(p, 1);
    out.push(fit(`§b§l${p.name} §r§eLv.${d.hero.level}`));
    out.push(fit(` §f${moveInfo(p).speed} §7m/s §c${en.count} foe${en.count === 1 ? '' : 's'}`));
    if (en.lines[0]) out.push(en.lines[0]);
    const crime = activeCrime(p);
    if (crime) out.push(fit(` §4CRIME §e${crime.dist}m ${crime.dir}`));
  }
  return out;
}

/** Each line must be a unique name: an invisible colour-code suffix per row keeps equal texts apart. */
function unique(lines: string[]): string[] {
  const hex = '0123456789abcdef';
  return lines.map((l, i) => `${l}§r${'\u00a7' + hex[i % 16]}${i >= 16 ? '\u00a7' + hex[(i >> 4) % 16] : ''}`);
}

function wanted(list: Player[]): boolean {
  return list.some((p) => data(p).settings.sidebar !== false);
}

export function clearSidebar() {
  const obj = safe(() => world.scoreboard.getObjective(OBJ));
  if (!obj) return;
  for (const n of shown) safe(() => obj.removeParticipant(n));
  shown = [];
  const cur = safe(() => world.scoreboard.getObjectiveAtDisplaySlot(DisplaySlotId.Sidebar));
  if (cur?.objective?.id === OBJ) safe(() => world.scoreboard.clearObjectiveAtDisplaySlot(DisplaySlotId.Sidebar));
  claimed = false;
}

/** Show it on the right, unless another add-on uses the sidebar (then it is taken only when asked). */
export function claimSidebar(force = false) {
  const obj = objective();
  if (!obj) return;
  const cur = safe(() => world.scoreboard.getObjectiveAtDisplaySlot(DisplaySlotId.Sidebar));
  if (!force && cur && cur.objective && cur.objective.id !== OBJ) return;
  if (cur?.objective?.id === OBJ && claimed) return;
  safe(() => world.scoreboard.setObjectiveAtDisplaySlot(DisplaySlotId.Sidebar, { objective: obj, sortOrder: ObjectiveSortOrder.Descending }));
  claimed = true;
}

let forced = false;
let swept = false;

export function tickSidebar() {
  const list = players().filter(valid);
  if (!list.length) return;
  // lines left in the world from the last session would never be removed: start clean
  if (!swept) {
    swept = true;
    const obj = objective();
    for (const part of safe(() => obj?.getParticipants(), []) ?? []) safe(() => obj?.removeParticipant(part));
  }
  if (!wanted(list)) {
    if (shown.length || claimed) clearSidebar();
    return;
  }
  // during cutscenes the screen belongs to the film
  if (list.length === 1 && inCinematic(list[0])) {
    if (shown.length) clearSidebar();
    return;
  }
  claimSidebar(!forced);
  forced = true;
  const obj = objective();
  if (!obj) return;
  const rows = unique(list.length === 1 ? soloLines(list[0]) : multiLines(list));
  // drop the lines that changed, then (re)write every line with its order as the score
  const keep = new Set(rows);
  for (const n of shown) if (!keep.has(n)) safe(() => obj.removeParticipant(n));
  rows.forEach((r, i) => safe(() => obj.setScore(r, rows.length - i)));
  shown = rows;
}

/** Turning the sidebar back on in the settings takes the right side of the screen even from another add-on. */
export function resetSidebarClaim() {
  forced = false;
  claimed = false;
}
