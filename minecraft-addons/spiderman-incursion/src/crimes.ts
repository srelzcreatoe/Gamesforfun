import { Dimension, Entity, Player, system, Vector3 } from '@minecraft/server';
import { data, save } from './data';
import { giveReward } from './suits';
import { HENCH, rollTier, setupHench, tierOf, TIERS, variantOf } from './enemies';
import { inCity } from './incursion';
import { addFocus } from './powers';
import { addXp } from './stats';
import { spawnNear } from './story';
import { clamp, particle, psound, rand, randInt, safe, sound, tell, title, V, valid } from './util';

/**
 * Street crimes: every few minutes, when you have powers and are out in the Overworld, a crime breaks
 * out nearby. Each kind is pulled off by its own crew, and each crime has a threat level that sets how
 * tough the crooks are. A phone alert tells you what and where; the Crime Radar (Spider Wheel > Radar)
 * and the HUD point the way. Off switch: Spider Wheel > More > Settings.
 */
interface Kind {
  name: string;
  pool: number[];
  n: [number, number];
  minLevel: number;
  blurb: string;
}

const KINDS: Kind[] = [
  { name: 'Mugging', pool: [0, 0], n: [2, 3], minLevel: 1, blurb: 'Street Crew thugs are robbing someone.' },
  { name: 'Armed Robbery', pool: [0, 0, 4], n: [3, 4], minLevel: 1, blurb: 'A Street Crew job with hired guns.' },
  { name: 'Gang Turf War', pool: [0, 1, 1], n: [3, 5], minLevel: 2, blurb: 'The Volt Gang is taking over a block.' },
  { name: 'Jack Crew Heist', pool: [2, 2, 0], n: [3, 4], minLevel: 3, blurb: 'Pumpkin-masked crooks with rocket launchers.' },
  { name: 'Redline Convoy', pool: [3, 3, 4, 4], n: [3, 5], minLevel: 5, blurb: 'Redline mercs guarding stolen tech.' },
  { name: 'Time-Rift Raid', pool: [5, 5, 6], n: [3, 4], minLevel: 7, blurb: 'Chrono Raiders came through a time rift to loot.' },
];

interface Crime {
  kind: Kind;
  threat: number;
  dim: Dimension;
  pos: Vector3;
  crooks: Entity[];
  until: number;
  total: number;
  remindAt: number;
}

const crimes = new Map<string, Crime>();

/** Still in the fight: not removed and not just killed (a dead mob lingers a moment before it goes). */
function alive(e: Entity): boolean {
  return valid(e) && (safe(() => e.getComponent('minecraft:health')?.currentValue, 1) ?? 1) > 0;
}
const nextAt = new Map<string, number>();

export interface CrimeInfo {
  kind: string;
  blurb: string;
  threat: number;
  threatName: string;
  dist: number;
  dir: string;
  rel: string;
  left: number;
  total: number;
  secs: number;
  pos: Vector3;
  crooks: Entity[];
}

export function activeCrime(p: Player): CrimeInfo | undefined {
  const c = crimes.get(p.id);
  if (!c) return undefined;
  const left = c.crooks.filter(alive);
  const t = TIERS[c.threat - 1];
  return {
    kind: c.kind.name, blurb: c.kind.blurb, threat: c.threat, threatName: `${t.col}${t.name}`,
    dist: Math.round(V.dist(p.location, c.pos)), dir: compass(p.location, c.pos), rel: relDir(p, c.pos),
    left: left.length, total: c.total, secs: Math.max(0, Math.ceil((c.until - system.currentTick) / 20)), pos: c.pos,
    crooks: left,
  };
}

function compass(from: Vector3, to: Vector3): string {
  const a = (Math.atan2(to.x - from.x, -(to.z - from.z)) * 180) / Math.PI;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[(Math.round(((a + 360) % 360) / 45)) % 8];
}

/** Where a spot is relative to where the player looks: ahead, right, behind, left (and the diagonals). */
export function relDir(p: Player, at: Vector3): string {
  const to = V.sub(at, p.location);
  const ang = (Math.atan2(-to.x, to.z) * 180 / Math.PI - p.getRotation().y + 540) % 360 - 180;
  const a = Math.abs(ang);
  const side = ang > 0 ? 'RIGHT' : 'LEFT';
  if (a < 22.5) return '§a▲ AHEAD';
  if (a < 67.5) return `§e▲ AHEAD ${side}`;
  if (a < 112.5) return ang > 0 ? '§e▶ RIGHT' : '§e◀ LEFT';
  if (a < 157.5) return `§6▼ BEHIND ${side}`;
  return '§6▼ BEHIND';
}

function pickKind(level: number, want?: string): Kind {
  if (want) {
    const k = KINDS.find((x) => x.name.toLowerCase().startsWith(want.toLowerCase()));
    if (k) return k;
  }
  const ok = KINDS.filter((k) => level >= k.minLevel);
  return ok[Math.floor(Math.random() * ok.length)] ?? KINDS[0];
}

export function crimeKinds(): string[] {
  return KINDS.map((k) => k.name);
}

export function startCrime(p: Player, want?: string): boolean {
  if (crimes.has(p.id)) return false;
  const d = data(p);
  const kind = pickKind(d.hero.level, want);
  const threat = rollTier(d.hero.level);
  const n = randInt(kind.n[0], kind.n[1]);
  const crooks: Entity[] = [];
  const first = spawnNear(p, 'spidey:thug', 22, 36);
  if (!first) return false;
  crooks.push(first);
  for (let i = 1; i < n; i++) {
    const at = V.add(first.location, { x: rand(-3, 3), y: 0, z: rand(-3, 3) });
    const e = safe(() => p.dimension.spawnEntity('spidey:thug', at));
    if (e) crooks.push(e);
  }
  crooks.forEach((e, i) => {
    // the crew is around the crime's threat level; one of them (the leader) is always at it
    const tier = i === 0 ? threat : clamp(threat + (Math.random() < 0.35 ? -1 : 0), 1, 4);
    setupHench(e, { pool: kind.pool, tier, tag: 'spidey_crime' });
  });
  if (kind.name === 'Time-Rift Raid') {
    sound(p.dimension, 'spidey.rift', first.location, 1.5, 1.3);
    for (let i = 0; i < 6; i++) particle(p.dimension, 'spidey:portal_swirl', V.add(first.location, { x: 0, y: 1 + i * 0.5, z: 0 }));
  }
  const now = system.currentTick;
  const c: Crime = { kind, threat, dim: p.dimension, pos: first.location, crooks, until: now + 3600, total: crooks.length,
    remindAt: now + 600 };
  crimes.set(p.id, c);
  alert(p, c);
  return true;
}

/** The phone buzzes: what, how dangerous and where. */
function alert(p: Player, c: Crime) {
  const info = activeCrime(p);
  if (!info) return;
  psound(p, 'spidey.sense', 1, 0.8);
  system.runTimeout(() => valid(p) && psound(p, 'spidey.ui_open', 0.9, 1.6), 4);
  system.runTimeout(() => valid(p) && psound(p, 'spidey.ui_open', 0.9, 1.6), 10);
  title(p, '§c§lCRIME!', `§f${c.kind.name} §7· ${info.threatName} §7· §f${info.dist}m`, 50);
  tell(p, `§c\uE629 §lCRIME ALERT§r §f${c.kind.name} §7(${info.threatName}§7 threat): ${c.kind.blurb} §f${info.dist}m ` +
    `${info.rel}§7. §8Spider Wheel > Radar shows where.`);
}

function endCrime(p: Player, c: Crime, won: boolean) {
  crimes.delete(p.id);
  nextAt.set(p.id, system.currentTick + randInt(2400, 4800));
  if (won) {
    const d = data(p);
    d.stats.crimes = (d.stats.crimes ?? 0) + 1;
    save(p);
    const xp = 30 + c.threat * 30;
    sound(p.dimension, 'spidey.chapter', p.location, 0.8, 1.2);
    const tokens = c.threat >= 3 ? 2 : 1;
    title(p, '§a§lSTOPPED!', `§e+${xp} XP §7· §6+${tokens} Suit Token${tokens > 1 ? 's' : ''}`, 50);
    addXp(p, xp);
    giveReward(p, 'spidey:suit_token', tokens);
    addFocus(p, 20 + c.threat * 10);
    return;
  }
  for (const e of c.crooks) if (valid(e)) safe(() => e.remove());
  tell(p, '§7The crooks got away. Another crime will turn up.');
}

/** Crooks of a crime nobody is on any more (the world was closed mid-crime) become ordinary strays. */
export function releaseStrays(dim: Dimension) {
  const active = new Set<string>();
  for (const c of crimes.values()) for (const e of c.crooks) if (valid(e)) active.add(e.id);
  for (const e of safe(() => dim.getEntities({ type: 'spidey:thug', tags: ['spidey_crime'] }), []) ?? []) {
    if (!active.has(e.id)) safe(() => e.removeTag('spidey_crime'));
  }
}

export function tickCrimes(p: Player) {
  const d = data(p);
  const c = crimes.get(p.id);
  if (c) {
    const left = c.crooks.filter(alive);
    if (!left.length) {
      endCrime(p, c, true);
      return;
    }
    const far = p.dimension.id !== c.dim.id || V.dist(p.location, c.pos) > 160;
    if (far || system.currentTick > c.until || !d.settings.crimes) {
      endCrime(p, c, false);
      return;
    }
    // a red flare over the crew so you can see it from far away
    const lead = left[0];
    for (let y = 3; y <= 13; y += 2) particle(c.dim, 'spidey:sense_mark', V.add(lead.location, { x: 0, y, z: 0 }));
    c.pos = lead.location;
    const dist = V.dist(p.location, c.pos);
    if (system.currentTick > c.remindAt && dist > 24) {
      c.remindAt = system.currentTick + 600;
      const info = activeCrime(p);
      if (info) tell(p, `§c\uE629 §fStill going: ${c.kind.name} §7· ${info.dist}m ${info.rel} §7· ${info.secs}s left`);
      psound(p, 'spidey.ui_open', 0.7, 1.6);
    }
    return;
  }
  if (!d.powers || !d.settings.crimes) return;
  if (p.dimension.id !== 'minecraft:overworld' || inCity(p)) return;
  const at = nextAt.get(p.id);
  if (at === undefined) {
    nextAt.set(p.id, system.currentTick + randInt(1800, 3600));
    return;
  }
  if (system.currentTick < at) return;
  if (!startCrime(p)) nextAt.set(p.id, system.currentTick + 600);
}

export function dropCrime(id: string) {
  const c = crimes.get(id);
  if (c) for (const e of c.crooks) if (valid(e)) safe(() => e.remove());
  crimes.delete(id);
  nextAt.delete(id);
}

// ------------------------------------------------------------------ radar
export interface Blip {
  e: Entity;
  crime: boolean;
  label: string;
  dist: number;
}

/** Every henchman near the player (crime crews first), with its tier and type. */
export function radarBlips(p: Player, range: number): Blip[] {
  const c = crimes.get(p.id);
  const crew = new Set((c?.crooks ?? []).filter(alive).map((e) => e.id));
  const list = safe(() => p.dimension.getEntities({ type: 'spidey:thug', location: p.location, maxDistance: range }), []) ?? [];
  const out: Blip[] = [];
  for (const e of list) {
    if (!alive(e)) continue;
    const t = TIERS[clamp(tierOf(e) || 1, 1, 4) - 1];
    out.push({ e, crime: crew.has(e.id), label: `${t.col}${t.name} §f${HENCH[variantOf(e)].name}`,
      dist: Math.round(V.dist(p.location, e.location)) });
  }
  // crew members outside the scan range still show up
  for (const e of c?.crooks ?? []) {
    if (!alive(e) || out.some((b) => b.e.id === e.id)) continue;
    const t = TIERS[clamp(tierOf(e) || 1, 1, 4) - 1];
    out.push({ e, crime: true, label: `${t.col}${t.name} §f${HENCH[variantOf(e)].name}`,
      dist: Math.round(V.dist(p.location, e.location)) });
  }
  out.sort((a, b) => (a.crime === b.crime ? a.dist - b.dist : a.crime ? -1 : 1));
  return out;
}

/**
 * A little radar for the phone screen: a grid of squares turned so up is where you look. You are the
 * green square in the middle; red squares are the crime's crew, orange ones other henchmen.
 */
export function radarGrid(p: Player, blips: Blip[], cols = 11, rows = 7): { lines: string[]; scale: number } {
  const c = crimes.get(p.id);
  let reach = 24;
  for (const b of blips) reach = Math.max(reach, Math.min(160, b.dist + 4));
  if (c) reach = Math.max(reach, Math.min(160, V.dist(p.location, c.pos) + 4));
  const half = Math.floor(cols / 2);
  const halfR = Math.floor(rows / 2);
  // a text row is taller than a square is wide: rows cover more ground so the map is not stretched
  const ROW = 1.45;
  const scale = Math.max(2, Math.ceil(Math.max(reach / half, reach / (halfR * ROW))));
  const yaw = p.getRotation().y * Math.PI / 180;
  // forward and right in the world for this facing
  const fx = -Math.sin(yaw), fz = Math.cos(yaw);
  const rx = -Math.cos(yaw), rz = -Math.sin(yaw);
  const grid: string[][] = [];
  for (let r = 0; r < rows; r++) {
    grid.push([]);
    for (let k = 0; k < cols; k++) {
      const ring = Math.round(Math.hypot(k - half, (r - halfR) * ROW));
      grid[r].push(ring > 0 && ring % 3 === 0 ? '§8' : '§0');
    }
  }
  const place = (at: Vector3, col: string) => {
    const dx = at.x - p.location.x, dz = at.z - p.location.z;
    const right = (dx * rx + dz * rz) / scale;
    const fwd = (dx * fx + dz * fz) / scale;
    const k = clamp(Math.round(half + right), 0, cols - 1);
    const r = clamp(Math.round(halfR - fwd / ROW), 0, rows - 1);
    if (grid[r][k] !== '§c') grid[r][k] = col;
  };
  for (const b of blips) if (!b.crime) place(b.e.location, '§6');
  if (c) place(c.pos, '§e');
  for (const b of blips) if (b.crime) place(b.e.location, '§c');
  grid[halfR][half] = '§a';
  return { lines: grid.map((row) => row.map((col) => `${col}■`).join('')), scale };
}
