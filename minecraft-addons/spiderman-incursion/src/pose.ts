import { Player, system } from '@minecraft/server';
import { safe } from './util';

/**
 * Player body poses (tools/player_anims.py). Two animation controllers run on top of the vanilla
 * player animations: 'spidey.pose' for body states and 'spidey.act' for quick moves. Playing an
 * animation on a controller replaces whatever that controller was playing.
 */
const POSE = 'spidey.pose';
const ACT = 'spidey.act';

interface PoseState {
  name: string;
  since: number;
}

const current = new Map<string, PoseState>();
/** Test switch: logs every change of pose. */
export const poseLog = { on: false };

const AIR_STOP = 'q.is_on_ground || q.is_in_water || q.is_riding';

export function pose(p: Player, name: string, stop = AIR_STOP, blendOut = 0.25) {
  const cur = current.get(p.id);
  if (cur?.name === name) return;
  current.set(p.id, { name, since: system.currentTick });
  if (poseLog.on) console.warn(`[spidey] pose ${name} (${p.name})`);
  safe(() => p.playAnimation(`animation.spidey.player.${name}`, {
    controller: POSE, blendOutTime: blendOut, stopExpression: stop,
  }));
}

/** Walking, running and jumping: poses that never get in the way of another one. */
const MOVES = new Set(['walk', 'run', 'jump_r', 'jump_l', 'leap_r', 'leap_l']);

export function isMove(name: string | undefined): boolean {
  return !!name && MOVES.has(name);
}

/** Restart a pose even if it is already playing (e.g. a new flip). */
export function repose(p: Player, name: string, stop = AIR_STOP, blendOut = 0.25) {
  current.delete(p.id);
  pose(p, name, stop, blendOut);
}

export function clearPose(p: Player) {
  if (!current.has(p.id)) return;
  if (poseLog.on) console.warn(`[spidey] pose cleared (was ${current.get(p.id)?.name})`);
  current.delete(p.id);
  safe(() => p.playAnimation('animation.spidey.player.stop', { controller: POSE, blendOutTime: 0.2 }));
}

export function poseName(p: Player): string | undefined {
  return current.get(p.id)?.name;
}

export function poseAge(p: Player): number {
  const c = current.get(p.id);
  return c ? system.currentTick - c.since : 9999;
}

/** One-shot move on the action controller (punches, kicks, web shots...). */
export function act(p: Player, name: string, blendOut = 0.12) {
  safe(() => p.playAnimation(`animation.spidey.player.${name}`, { controller: ACT, blendOutTime: blendOut }));
}

/** The pose stopped by itself on the client when the player landed: forget it on the server too. */
export function landed(p: Player) {
  const c = current.get(p.id);
  if (!c) return;
  if (c.name.startsWith('land_')) {
    if (system.currentTick - c.since > 20) current.delete(p.id);
    return;
  }
  current.delete(p.id);
}

export function dropPose(id: string) {
  current.delete(id);
}
