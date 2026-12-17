import { Dimension, Entity, Player, system, Vector3 } from '@minecraft/server';
import { data, save } from './data';
import { inCity } from './incursion';
import { addFocus } from './powers';
import { addXp } from './stats';
import { spawnNear } from './story';
import { particle, psound, rand, randInt, safe, sound, tell, title, V, valid } from './util';

/**
 * Street crimes: every few minutes, when you have powers and are out in the overworld, a crime
 * breaks out nearby. Stop the crooks for Hero XP. Off switch: Spider Wheel > Settings.
 */
interface Crime {
  kind: string;
  dim: Dimension;
  pos: Vector3;
  crooks: Entity[];
  until: number;
  total: number;
}

const KINDS = ['Armed robbery', 'Car theft', 'Store hold-up', 'Street fight', 'Mugging', 'Smash and grab'];
const crimes = new Map<string, Crime>();
const nextAt = new Map<string, number>();

export function activeCrime(p: Player): { kind: string; dist: number; dir: string; left: number; total: number } | undefined {
  const c = crimes.get(p.id);
  if (!c) return undefined;
  const left = c.crooks.filter(valid).length;
  return { kind: c.kind, dist: Math.round(V.dist(p.location, c.pos)), dir: compass(p.location, c.pos), left, total: c.total };
}

function compass(from: Vector3, to: Vector3): string {
  const a = (Math.atan2(to.x - from.x, -(to.z - from.z)) * 180) / Math.PI;
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[(Math.round(((a + 360) % 360) / 45)) % 8];
}

export function startCrime(p: Player): boolean {
  if (crimes.has(p.id)) return false;
  const n = randInt(3, 5);
  const crooks: Entity[] = [];
  const first = spawnNear(p, 'spidey:thug', 26, 40);
  if (!first) return false;
  crooks.push(first);
  for (let i = 1; i < n; i++) {
    const at = V.add(first.location, { x: rand(-2.5, 2.5), y: 0, z: rand(-2.5, 2.5) });
    const e = safe(() => p.dimension.spawnEntity('spidey:thug', at));
    if (e) crooks.push(e);
  }
  for (const e of crooks) safe(() => e.addTag('spidey_crime'));
  const kind = KINDS[Math.floor(Math.random() * KINDS.length)];
  const c: Crime = { kind, dim: p.dimension, pos: first.location, crooks, until: system.currentTick + 3600, total: crooks.length };
  crimes.set(p.id, c);
  psound(p, 'spidey.sense', 1, 0.8);
  title(p, '\uE629 §c§lCRIME IN PROGRESS', `§f${kind} §7· ${Math.round(V.dist(p.location, c.pos))}m ${compass(p.location, c.pos)}`, 50);
  tell(p, `§c\uE624 Crime in progress: §f${kind}§7, ${Math.round(V.dist(p.location, c.pos))} blocks ${compass(p.location, c.pos)}. Stop them!`);
  return true;
}

function endCrime(p: Player, c: Crime, won: boolean) {
  crimes.delete(p.id);
  nextAt.set(p.id, system.currentTick + randInt(2400, 4800));
  if (won) {
    const d = data(p);
    d.stats.crimes = (d.stats.crimes ?? 0) + 1;
    save(p);
    sound(p.dimension, 'spidey.chapter', p.location, 0.8, 1.2);
    title(p, '\uE623 §a§lCRIME STOPPED', `§e+60 Hero XP §7· crimes stopped: ${d.stats.crimes}`, 50);
    addXp(p, 60);
    addFocus(p, 20);
    return;
  }
  for (const e of c.crooks) if (valid(e)) safe(() => e.remove());
  tell(p, '§7The crooks got away. Another crime will turn up.');
}

export function tickCrimes(p: Player) {
  const d = data(p);
  const c = crimes.get(p.id);
  if (c) {
    const left = c.crooks.filter(valid);
    if (!left.length) {
      endCrime(p, c, true);
      return;
    }
    const far = p.dimension.id !== c.dim.id || V.dist(p.location, c.pos) > 140;
    if (far || system.currentTick > c.until || !d.settings.crimes) {
      endCrime(p, c, false);
      return;
    }
    // a red flare over the crooks so you can find them
    const lead = left[0];
    for (let y = 2; y <= 8; y += 2) particle(c.dim, 'spidey:sense_mark', V.add(lead.location, { x: 0, y, z: 0 }));
    c.pos = lead.location;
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
