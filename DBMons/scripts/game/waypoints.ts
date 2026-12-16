// Locator bar markers (the bar above the hotbar that shows other players): the next gym to challenge
// (or the League once all 8 badges are won) and the current story objective.
import { Player, LocationWaypoint, WaypointTexture, world, type Vector3, type WaypointTextureSelector } from '@minecraft/server';
import { getData } from './store';
import { GYMS } from './trainers';
import { gymLocation, leagueLocation } from './world';
import { errorLog } from './util';

interface Marks { gym?: LocationWaypoint; gymAt?: string; quest?: LocationWaypoint; questAt?: string; broken?: boolean }
const marks = new Map<string, Marks>();

let storyTarget: (p: Player) => Vector3 | undefined = () => undefined;
/** Set by story.ts (avoids an import cycle). */
export function setStoryTarget(f: (p: Player) => Vector3 | undefined) { storyTarget = f; }

const selector = (path: string, fallback: WaypointTexture): WaypointTextureSelector => ({
  // a custom icon at a distance, the vanilla marker shape when you are almost there
  textureBoundsList: [
    { lowerBound: 0, upperBound: 12, texture: fallback },
    { lowerBound: 12, texture: { path, iconWidth: 1, iconHeight: 1 } },
  ],
});
const hexRGB = (hex: string) => { const n = parseInt(hex.replace('#', ''), 16); return { red: ((n >> 16) & 255) / 255, green: ((n >> 8) & 255) / 255, blue: (n & 255) / 255 }; };
const keyOf = (v: Vector3) => `${Math.round(v.x)},${Math.round(v.y)},${Math.round(v.z)}`;

/** Index of the next gym without a badge, 8 = League, -1 = nothing left. */
function nextGoal(p: Player): number {
  const d = getData(p);
  if (!d.starter) return -1;
  for (let i = 0; i < GYMS.length; i++) if (!(d.badges & (1 << i))) return i;
  return d.champion > 0 ? -1 : GYMS.length;
}

function place(p: Player, m: Marks, slot: 'gym' | 'quest', at: Vector3 | undefined, sel: () => WaypointTextureSelector, color?: { red: number; green: number; blue: number }) {
  const wp = m[slot];
  const atKey = slot === 'gym' ? 'gymAt' : 'questAt';
  if (!at) {
    if (wp) { try { p.locatorBar.removeWaypoint(wp); } catch { /* */ } m[slot] = undefined; m[atKey] = undefined; }
    return;
  }
  const k = keyOf(at) + (color ? `|${color.red.toFixed(2)}${color.green.toFixed(2)}` : '');
  if (wp && m[atKey] === k && wp.isValid) return;
  const loc = { dimension: world.getDimension('overworld'), x: at.x, y: at.y + 1, z: at.z };
  if (wp && wp.isValid) {
    wp.setDimensionLocation(loc);
    if (color) wp.color = color;
  } else {
    const n = new LocationWaypoint(loc, sel(), color);
    p.locatorBar.addWaypoint(n);
    m[slot] = n;
  }
  m[atKey] = k;
}

/** Every couple of seconds per player. */
export function waypointTick(p: Player) {
  if (!p.isValid) return;
  const m = marks.get(p.id) ?? {};
  marks.set(p.id, m);
  if (m.broken) return;
  try {
    const g = nextGoal(p);
    const gymAt = g < 0 ? undefined : g < GYMS.length ? gymLocation(g) : leagueLocation();
    const col = g >= 0 && g < GYMS.length ? hexRGB(GYMS[g].badgeColor) : g === GYMS.length ? { red: 1, green: 0.85, blue: 0.3 } : undefined;
    place(p, m, 'gym', gymAt, () => selector('textures/dbm/wp_gym', WaypointTexture.Square), col);
    let q: Vector3 | undefined;
    try { q = storyTarget(p); } catch { q = undefined; }
    // no second marker on top of the gym marker
    if (q && gymAt && Math.hypot(q.x - gymAt.x, q.z - gymAt.z) < 24) q = undefined;
    place(p, m, 'quest', q, () => selector('textures/dbm/wp_quest', WaypointTexture.SmallStar), { red: 1, green: 0.9, blue: 0.45 });
  } catch (e) {
    // locator bar unavailable (older game, or waypoint limit reached): stop trying for this player
    m.broken = true;
    errorLog('waypoints', e);
  }
}

export function waypointForget(id: string) { marks.delete(id); }
