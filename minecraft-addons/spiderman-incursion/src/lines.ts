import { Dimension, Entity, system, Vector3 } from '@minecraft/server';
import { clamp, safe, V, valid } from './util';

/**
 * Solid 3D lines: web ropes, symbiote tendrils and electric zaps.
 *
 * A line is a spidey:web_line entity sitting at one end. Its properties hold the vector to the
 * other end, and the client turns and stretches a thin model along it, smoothing between ticks.
 * The entity itself never turns (rotation 0), so all the aiming happens in the model.
 */
export const LINE_WEB = 0;
export const LINE_DARK = 1;
export const LINE_TENDRIL = 2;
export const LINE_ZAP = 3;

const lastAt = new Map<string, Vector3>();

export function spawnLine(dim: Dimension, at: Vector3, to: Vector3, kind: number): Entity | undefined {
  const e = safe(() => dim.spawnEntity('spidey:web_line', at));
  if (!e) return undefined;
  safe(() => e.setProperty('spidey:kind', kind));
  safe(() => e.teleport(at, { rotation: { x: 0, y: 0 } }));
  lastAt.set(e.id, at);
  aimLine(e, at, to);
  return e;
}

/** Move the line's start to `at` (only if it moved) and point it at `to`. */
export function aimLine(e: Entity | undefined, at: Vector3, to: Vector3) {
  if (!valid(e)) return;
  const prev = lastAt.get(e.id);
  if (!prev || V.dist(prev, at) > 0.02) {
    safe(() => e.teleport(at, { rotation: { x: 0, y: 0 } }));
    lastAt.set(e.id, at);
  }
  const d = V.sub(to, at);
  const r = (n: number) => Math.round(clamp(n, -127.9, 127.9) * 100) / 100;
  safe(() => {
    e.setProperty('spidey:dx', r(d.x));
    e.setProperty('spidey:dy', r(d.y));
    e.setProperty('spidey:dz', r(d.z));
  });
}

export function killLine(e: Entity | undefined) {
  if (!e) return;
  lastAt.delete(e.id);
  if (valid(e)) safe(() => e.remove());
}

/**
 * A line that lives for a few ticks. `ends` is asked every tick for the current start and end
 * (return undefined to end it early). In its last ticks it pulls back into its start, so tendrils
 * and webs retract instead of vanishing.
 */
export function flashLine(dim: Dimension, ticks: number, kind: number,
  ends: () => { at: Vector3; to: Vector3 } | undefined, retract = 3) {
  const first = ends();
  if (!first) return;
  const e = spawnLine(dim, first.at, first.to, kind);
  if (!e) return;
  let t = 0;
  const id = system.runInterval(() => {
    t++;
    const cur = t < ticks ? safe(() => ends()) : undefined;
    if (!cur || !valid(e) || t >= ticks + retract) {
      system.clearRun(id);
      killLine(e);
      return;
    }
    if (t >= ticks - retract) aimLine(e, cur.at, V.add(cur.at, V.mul(V.sub(cur.to, cur.at), 0.05)));
    else aimLine(e, cur.at, cur.to);
  }, 1);
}

/** Remove stray lines, drones and shields (left in the world after a crash or a reload). */
export function sweepProps(dim: Dimension, at: Vector3) {
  for (const type of ['spidey:web_line', 'spidey:spider_drone', 'spidey:web_shield']) {
    const list = safe(() => dim.getEntities({ type, location: at, maxDistance: 160 }), []) ?? [];
    for (const e of list) if (!lastAt.has(e.id) && !KEEP.has(e.id)) safe(() => e.remove());
  }
}

/** Entities the kit is using right now (drones, shields): the sweep leaves them alone. */
export const KEEP = new Set<string>();
