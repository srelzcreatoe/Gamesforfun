import { Dimension, Entity, Player, system, Vector3 } from '@minecraft/server';
import { clamp, safe, V, valid } from './util';

/**
 * Solid 3D lines: web ropes, symbiote tendrils and electric zaps.
 *
 * A line is a spidey:web_line entity sitting at one end. Its properties hold the vector to the
 * other end, and the client turns and stretches a thin model along it, smoothing between ticks.
 * The entity itself never turns (rotation 0), so all the aiming happens in the model.
 *
 * Lines that start on a player (the swing web, tendrils) and the effects that surround one (the
 * web shield, drones) are ATTACHED: they ride an invisible anchor, spidey:aura, that rides the
 * player the way a parrot sits on a shoulder. Each game client places riders on their vehicle every
 * frame, so attached effects move exactly with the player instead of trailing behind like an
 * entity the server teleports 20 times a second.
 */
export const LINE_WEB = 0;
export const LINE_DARK = 1;
export const LINE_TENDRIL = 2;
export const LINE_ZAP = 3;

/** Where an attached line starts on the player's body (the model has one rope bone for each). */
export const FROM_FEET = 0;
export const FROM_RHAND_UP = 1;
export const FROM_LHAND_UP = 2;
export const FROM_RHAND = 3;
export const FROM_LHAND = 4;
export const FROM_BACK = 5;
export const FROM_CHEST = 6;
/** Right, up, forward from the player's feet, in blocks (mirrors the rope bones in build_packs.py). */
const FROM: [number, number, number][] = [
  [0, 0, 0], [0.42, 2.05, 0.2], [-0.42, 2.05, 0.2], [0.36, 1.32, 0.7], [-0.36, 1.32, 0.7], [0, 1.3, -0.25], [0, 1.2, 0.2],
];

const lastAt = new Map<string, Vector3>();
/** Attached lines: the player they start on and from where. */
const owners = new Map<string, { p: Player; from: number }>();

/** A point on the player's body, turned with their body. */
export function bodyPoint(p: Player, from: number): Vector3 {
  const [r, u, f] = FROM[from] ?? FROM[0];
  const yaw = playerYaw(p) * Math.PI / 180;
  const l = p.location;
  return {
    x: l.x - Math.cos(yaw) * r - Math.sin(yaw) * f,
    y: l.y + u,
    z: l.z - Math.sin(yaw) * r + Math.cos(yaw) * f,
  };
}

export function spawnLine(dim: Dimension, at: Vector3, to: Vector3, kind: number): Entity | undefined {
  const e = safe(() => dim.spawnEntity('spidey:web_line', at));
  if (!e) return undefined;
  safe(() => e.setProperty('spidey:kind', kind));
  safe(() => e.teleport(at, { rotation: { x: 0, y: 0 } }));
  lastAt.set(e.id, at);
  aimLine(e, at, to);
  return e;
}

/** A line from a point on the player's body to `to`, attached so it stays on them. */
export function playerLine(p: Player, to: Vector3, kind: number, from = FROM_CHEST): Entity | undefined {
  const start = bodyPoint(p, from);
  const e = spawnLine(p.dimension, start, to, kind);
  if (!e) return undefined;
  if (attach(p, e)) {
    safe(() => e.setProperty('spidey:from', from));
    owners.set(e.id, { p, from });
    aimLine(e, start, to);
  }
  return e;
}

/** Point the line at `to`. Free lines also move their start to `at`; attached ones start on the body. */
export function aimLine(e: Entity | undefined, at: Vector3, to: Vector3) {
  if (!valid(e)) return;
  const own = owners.get(e.id);
  if (own && valid(own.p)) {
    at = bodyPoint(own.p, own.from);
  } else {
    const prev = lastAt.get(e.id);
    if (!prev || V.dist(prev, at) > 0.02) {
      safe(() => e.teleport(at, { rotation: { x: 0, y: 0 } }));
      lastAt.set(e.id, at);
    }
  }
  const d = V.sub(to, at);
  const r = (n: number) => Math.round(clamp(n, -127.9, 127.9) * 100) / 100;
  safe(() => {
    e.setProperty('spidey:dx', r(d.x));
    e.setProperty('spidey:dy', r(d.y));
    e.setProperty('spidey:dz', r(d.z));
  });
}

/** Where an attached line starts right now (or the free line's own start). */
export function lineStart(e: Entity): Vector3 | undefined {
  const own = owners.get(e.id);
  if (own && valid(own.p)) return bodyPoint(own.p, own.from);
  return lastAt.get(e.id);
}

export function killLine(e: Entity | undefined) {
  if (!e) return;
  lastAt.delete(e.id);
  owners.delete(e.id);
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
  runFlash(spawnLine(dim, first.at, first.to, kind), ticks, ends, retract);
}

/** flashLine for a line that starts on the player's body and stays attached to them. */
export function flashPlayerLine(p: Player, ticks: number, kind: number, to: () => Vector3 | undefined,
  retract = 3, from = FROM_CHEST) {
  const first = safe(to);
  if (!first) return;
  runFlash(playerLine(p, first, kind, from), ticks, () => {
    if (!valid(p)) return undefined;
    const end = to();
    return end ? { at: bodyPoint(p, from), to: end } : undefined;
  }, retract);
}

function runFlash(e: Entity | undefined, ticks: number, ends: () => { at: Vector3; to: Vector3 } | undefined,
  retract: number) {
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

// ------------------------------------------------------------------ the player's effect anchor
// The anchor rides the player's left shoulder seat (0.4 left, 1.42 up, 0.1 back from the feet)
// and its riders sit right on it. Riders don't turn with the player, so every attached model has
// an align bone turned to the player's body yaw (spidey:pyaw) and draws itself at the feet.
const AURA = 'spidey:aura';
interface Anchor { aura?: Entity; riders: Set<Entity>; idle: number }
const anchors = new Map<string, Anchor>();
const sentYaw = new Map<string, number>();
/** arg(0.4 - 0.1i): the shoulder's direction in the body's own frame */
const SHOULDER_ARG = Math.atan2(-0.1, 0.4);

function vehicleOf(e: Entity): Entity | undefined {
  return safe(() => e.getComponent('minecraft:riding')?.entityRidingOn);
}

const wrap = (a: number) => a - 360 * Math.round(a / 360);

/**
 * The player's body yaw. The server places the shoulder anchor with the body's rotation, so its
 * offset from the feet gives the body yaw exactly; without an anchor, the head yaw is close enough.
 */
export function playerYaw(p: Player): number {
  const a = anchors.get(p.id)?.aura;
  const head = safe(() => p.getRotation().y, 0) ?? 0;
  if (!valid(a)) return head;
  const dx = a.location.x - p.location.x;
  const dz = a.location.z - p.location.z;
  if (Math.hypot(dx, dz) < 0.3 || Math.hypot(dx, dz) > 0.6) return head;
  return wrap((Math.atan2(dz, dx) - SHOULDER_ARG) * 180 / Math.PI);
}

/** True if the anchor took the left shoulder (the models are built for that one). */
function onLeftShoulder(p: Player, a: Entity): boolean {
  const yaw = (safe(() => p.getRotation().y, 0) ?? 0) * Math.PI / 180;
  const dx = a.location.x - p.location.x;
  const dz = a.location.z - p.location.z;
  // right = -(dx cos + dz sin); the left shoulder has right < 0
  return -(dx * Math.cos(yaw) + dz * Math.sin(yaw)) < 0;
}

function spawnAura(p: Player): Entity | undefined {
  const a = safe(() => p.dimension.spawnEntity(AURA, p.getHeadLocation()));
  if (!a) return undefined;
  KEEP.add(a.id);
  if (!safe(() => p.getComponent('minecraft:rideable')?.addRider(a), false) || !onLeftShoulder(p, a)) {
    // no free seat, or only the right shoulder was free (a parrot sits on the left): effects then stay free
    killAura(a);
    return undefined;
  }
  return a;
}

function killAura(a: Entity | undefined) {
  if (!a) return;
  KEEP.delete(a.id);
  if (valid(a)) safe(() => a.remove());
}

function auraFor(p: Player, an: Anchor): Entity | undefined {
  const a = an.aura;
  if (valid(a) && a.dimension.id === p.dimension.id &&
    (vehicleOf(a)?.id === p.id || safe(() => p.getComponent('minecraft:rideable')?.addRider(a), false))) {
    return a;
  }
  killAura(a);
  an.aura = spawnAura(p);
  return an.aura;
}

function sendYaw(e: Entity, yaw: number, force = false) {
  const last = sentYaw.get(e.id);
  if (!force && last !== undefined && Math.abs(wrap(yaw - last)) < 0.25) return;
  sentYaw.set(e.id, yaw);
  safe(() => e.setProperty('spidey:pyaw', Math.round(yaw * 10) / 10));
}

/** Put an effect entity on the player. False if it can't ride (it then stays a free entity). */
export function attach(p: Player, e: Entity): boolean {
  let an = anchors.get(p.id);
  if (!an) {
    an = { riders: new Set(), idle: 0 };
    anchors.set(p.id, an);
  }
  const a = auraFor(p, an);
  if (!a || !safe(() => a.getComponent('minecraft:rideable')?.addRider(e), false)) return false;
  an.riders.add(e);
  an.idle = 0;
  sendYaw(e, playerYaw(p), true);
  return true;
}

export function isAttached(e: Entity | undefined): boolean {
  if (!valid(e)) return false;
  return vehicleOf(e)?.typeId === AURA;
}

/**
 * Every tick: turn attached models with the player's body. Every 5 ticks: keep them mounted (a
 * teleport or a dimension change drops riders) and take the anchor away once nothing has used it
 * for 5 seconds.
 */
export function tickAttach(p: Player) {
  const an = anchors.get(p.id);
  if (!an) return;
  if (system.currentTick % 5 === 0) {
    for (const e of an.riders) {
      const id = safe(() => e.id);
      if (!valid(e)) {
        an.riders.delete(e);
        if (id) sentYaw.delete(id);
      }
    }
    if (!an.riders.size) {
      if (++an.idle > 20) dropAttach(p.id);
      return;
    }
    an.idle = 0;
    const a = auraFor(p, an);
    if (!a) return;
    for (const e of an.riders) {
      if (vehicleOf(e)?.id === a.id) continue;
      if (e.dimension.id !== p.dimension.id) safe(() => e.teleport(p.location, { dimension: p.dimension }));
      safe(() => a.getComponent('minecraft:rideable')?.addRider(e));
    }
  }
  if (!an.riders.size) return;
  const yaw = playerYaw(p);
  for (const e of an.riders) if (valid(e)) sendYaw(e, yaw);
}

export function dropAttach(id: string) {
  const an = anchors.get(id);
  if (!an) return;
  anchors.delete(id);
  for (const e of an.riders) sentYaw.delete(safe(() => e.id) ?? '');
  killAura(an.aura);
}

/** Remove stray lines, drones, shields and anchors (left in the world after a crash or a reload). */
export function sweepProps(dim: Dimension, at: Vector3) {
  for (const type of ['spidey:web_line', 'spidey:spider_drone', 'spidey:web_shield', 'spidey:sym_aura', AURA]) {
    const list = safe(() => dim.getEntities({ type, location: at, maxDistance: 160 }), []) ?? [];
    for (const e of list) if (!lastAt.has(e.id) && !KEEP.has(e.id)) safe(() => e.remove());
  }
}

/** Entities the kit is using right now (drones, shields, anchors): the sweep leaves them alone. */
export const KEEP = new Set<string>();
