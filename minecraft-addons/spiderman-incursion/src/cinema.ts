import {
  EasingType, Entity, HudVisibility, InputPermissionCategory, Player, system, Vector3,
} from '@minecraft/server';
import { data, save } from './data';
import { act } from './pose';
import { boxed, cmd, particle, psound, safe, sound, title, V, valid, yawDir } from './util';

/**
 * Cutscenes: a list of timed steps run against one player. While one plays, the HUD is hidden,
 * walking/jumping/looking are locked and the camera is driven by script. Sneak skips. Whatever
 * happens (skip, death, leaving, an error), the player always gets their camera, HUD and controls
 * back, and a player who left mid-scene is restored when they spawn again.
 */
export interface Step {
  at: number; // tick from the start
  run: (p: Player) => void;
  key?: boolean; // gameplay that must happen even when the scene is skipped or cutscenes are off
}

interface Running {
  id: string;
  pid: string;
  start: number;
  steps: Step[];
  next: number;
  length: number;
  onEnd?: (p: Player, skipped: boolean) => void;
  job: number;
  sneak: boolean; // sneaking last tick (a fresh sneak press skips)
}

const running = new Map<string, Running>();
const LOCKS = [InputPermissionCategory.Camera, InputPermissionCategory.LateralMovement, InputPermissionCategory.Jump];
const FLAG = 'spidey:cine';

export function inCinematic(p: Player) {
  return running.has(p.id);
}

function lock(p: Player, on: boolean) {
  for (const c of LOCKS) safe(() => p.inputPermissions.setPermissionCategory(c, !on));
  // letterbox bars (ui/hud_screen.json): every title during the scene carries the marker; a plain
  // blank title at the end takes the bars away
  if (on) boxed.add(p.id);
  else if (boxed.delete(p.id) || safe(() => p.getDynamicProperty(FLAG)) === true) {
    safe(() => p.onScreenDisplay.setTitle(' ', { fadeInDuration: 0, stayDuration: 1, fadeOutDuration: 0 }));
  }
  safe(() => p.onScreenDisplay.setHudVisibility(on ? HudVisibility.Hide : HudVisibility.Reset));
  safe(() => p.setDynamicProperty(FLAG, on ? true : undefined));
}

/** Put everything back. Safe to call any time. */
export function restore(p: Player) {
  lock(p, false);
  safe(() => p.camera.clear());
}

/** On spawn: undo a cutscene that was cut short by leaving the world. */
export function restoreIfStuck(p: Player) {
  if (safe(() => p.getDynamicProperty(FLAG)) === true && !running.has(p.id)) restore(p);
}

export function play(p: Player, id: string, length: number, steps: Step[], onEnd?: (p: Player, skipped: boolean) => void) {
  const d = data(p);
  if (!d.settings.cinematics) {
    // cutscenes off: only the gameplay steps run, straight away
    for (const s of steps) if (s.key) safe(() => s.run(p));
    onEnd?.(p, true);
    return;
  }
  // a newer scene wins: the one still playing ends as if skipped (its gameplay still happens)
  if (running.has(p.id)) finish(p, true);
  const r: Running = {
    id, pid: p.id, start: system.currentTick, steps: [...steps].sort((a, b) => a.at - b.at), next: 0, length, onEnd,
    job: 0, sneak: safe(() => p.isSneaking) === true,
  };
  running.set(p.id, r);
  lock(p, true);
  title(p, ' ', '§8(sneak to skip)', length + 20);
  r.job = system.runInterval(() => tick(p, r), 1);
}

function tick(p: Player, r: Running) {
  if (!valid(p)) {
    system.clearRun(r.job);
    running.delete(r.pid);
    return;
  }
  const t = system.currentTick - r.start;
  // a fresh sneak press skips (backup for the button event)
  const sneaking = safe(() => p.isSneaking) === true;
  const pressed = sneaking && !r.sneak;
  r.sneak = sneaking;
  if (pressed && t >= 10) {
    finish(p, true);
    return;
  }
  try {
    while (r.next < r.steps.length && r.steps[r.next].at <= t) {
      const s = r.steps[r.next++];
      try {
        s.run(p);
      } catch (e) {
        console.warn(`[spidey] cutscene ${r.id} step failed: ${e}`);
      }
    }
  } finally {
    // (a step may have started a newer scene: only end this one)
    if (t >= r.length && running.get(p.id) === r) finish(p, false);
  }
}

function finish(p: Player, skipped: boolean) {
  const r = running.get(p.id);
  if (!r) return;
  running.delete(p.id);
  system.clearRun(r.job);
  if (skipped) {
    // still apply the gameplay parts of the steps that didn't run yet
    for (let i = r.next; i < r.steps.length; i++) if (r.steps[i].key) safe(() => r.steps[i].run(p));
    safe(() => p.camera.fade({ fadeColor: { red: 0, green: 0, blue: 0 }, fadeTime: { fadeInTime: 0, holdTime: 0.1, fadeOutTime: 0.5 } }));
  }
  restore(p);
  const d = data(p);
  if (!d.seenCine.includes(r.id)) {
    d.seenCine.push(r.id);
    save(p);
  }
  safe(() => r.onEnd?.(p, skipped));
}

export function skip(p: Player) {
  const r = running.get(p.id);
  if (!r || system.currentTick - r.start < 10) return;
  finish(p, true);
}

export function abort(id: string) {
  const r = running.get(id);
  if (!r) return;
  system.clearRun(r.job);
  running.delete(id);
}

// ------------------------------------------------------------------ camera helpers
const E = EasingType;

export function camAt(p: Player, location: Vector3, facing: Vector3, ease = 0, type: EasingType = E.InOutSine) {
  safe(() => p.camera.setCamera('minecraft:free', {
    location, facingLocation: facing, ...(ease > 0 ? { easeOptions: { easeTime: ease, easeType: type } } : {}),
  }));
}

export function camFollow(p: Player, location: Vector3, target: Entity, ease = 0, type: EasingType = E.Linear) {
  safe(() => p.camera.setCamera('minecraft:free', {
    location, facingEntity: target, ...(ease > 0 ? { easeOptions: { easeTime: ease, easeType: type } } : {}),
  }));
}

export function fade(p: Player, r: number, g: number, b: number, inT: number, hold: number, out: number) {
  safe(() => p.camera.fade({ fadeColor: { red: r, green: g, blue: b }, fadeTime: { fadeInTime: inT, holdTime: hold, fadeOutTime: out } }));
}

export function shake(p: Player, intensity: number, seconds: number) {
  cmd(p, `camerashake add @s ${intensity} ${seconds} positional`);
}

function side(yaw: number): Vector3 {
  const r = yaw * Math.PI / 180;
  return { x: -Math.cos(r), y: 0, z: -Math.sin(r) };
}

/** A point on a circle around `c` at `deg` degrees (0 = in front of the player's facing). */
function orbit(c: Vector3, yaw: number, deg: number, radius: number, h: number): Vector3 {
  const f = yawDir(yaw + deg);
  return { x: c.x + f.x * radius, y: c.y + h, z: c.z + f.z * radius };
}

// ------------------------------------------------------------------ cutscenes
/** The altered spider's bite: close-up on the hand, the venom spreading, the DNA rewriting itself. */
export function biteScene(p: Player, finish: () => void, bite = true) {
  const yaw = p.getRotation().y;
  const base = { ...p.location };
  const chest = V.add(base, { x: 0, y: 1.25, z: 0 });
  const f = yawDir(yaw);
  const r = side(yaw);
  const hand = V.add(chest, V.add(V.mul(f, 0.5), V.mul(r, 0.25)));
  play(p, 'bite', 150, [
    { at: 0, run: (pl) => {
      camAt(pl, V.add(hand, V.add(V.mul(r, 1.3), { x: 0, y: 0.45, z: 0 })), hand);
      act(pl, 'bitten');
      if (bite) {
        psound(pl, 'spidey.bite', 1, 1);
        holdSpider(pl, hand, 26);
      }
      psound(pl, 'spidey.heartbeat', 1, 1);
    } },
    { at: 4, run: (pl) => cap(pl, bite ? '§7A sharp sting on the back of your hand...' : '§7Something burns through your veins...', 60) },
    { at: 36, run: (pl) => cap(pl, '§7Your heart is racing. The venom is rewriting you.', 60) },
    { at: 72, run: (pl) => cap(pl, '§7Every sound sharpens. Every wall feels like a handhold.', 50) },
    { at: 2, run: (pl) => camAt(pl, V.add(hand, V.add(V.mul(r, 0.9), { x: 0, y: 0.25, z: 0 })), hand, 1.2, E.OutCubic) },
    { at: 18, run: (pl) => {
      fade(pl, 0.6, 0, 0, 0.15, 0.05, 0.5);
      psound(pl, 'spidey.heartbeat', 1, 1.1);
      particle(pl.dimension, 'spidey:dna', hand);
    } },
    { at: 28, run: (pl) => {
      camAt(pl, orbit(chest, yaw, 25, 2.4, 0.4), chest, 0.01);
      psound(pl, 'spidey.cine_whoosh', 0.8, 1.1);
    } },
    { at: 30, run: (pl) => {
      camAt(pl, orbit(chest, yaw, 110, 2.6, 0.2), chest, 1.8, E.InOutSine);
      psound(pl, 'spidey.heartbeat', 1, 1.2);
    } },
    ...[34, 44, 54, 64, 74].map((at, i) => ({ at, run: (pl: Player) => {
      safe(() => pl.spawnParticle('spidey:dna', V.add(base, { x: 0, y: 0.2 + i * 0.35, z: 0 })));
      particle(pl.dimension, 'spidey:dna', V.add(base, { x: 0, y: 0.6 + i * 0.25, z: 0 }));
    } })),
    { at: 48, run: (pl) => {
      fade(pl, 0.7, 0, 0, 0.1, 0.05, 0.6);
      psound(pl, 'spidey.heartbeat', 1, 1.35);
      shake(pl, 0.2, 0.5);
    } },
    { at: 66, run: (pl) => camAt(pl, orbit(chest, yaw, 200, 3.2, -0.6), V.add(chest, { x: 0, y: 0.3, z: 0 }), 1.6, E.InOutCubic) },
    { at: 70, run: (pl) => psound(pl, 'spidey.heartbeat', 1, 1.5) },
    { at: 92, run: (pl) => {
      // the change completes: a pulse of spider-sense
      act(pl, 'surge');
      fade(pl, 1, 1, 1, 0.08, 0.1, 0.7);
      psound(pl, 'spidey.sense', 1, 0.8);
      particle(pl.dimension, 'spidey:sense_danger', V.add(base, { x: 0, y: 2.2, z: 0 }));
      particle(pl.dimension, 'spidey:shockwave', base);
      shake(pl, 0.3, 0.4);
    } },
    { at: 94, run: (pl) => {
      camAt(pl, orbit(chest, yaw, 0, 4.2, -0.9), V.add(chest, { x: 0, y: 0.4, z: 0 }), 0.01);
      psound(pl, 'spidey.stinger', 0.9, 1.1);
    } },
    { at: 96, run: (pl) => camAt(pl, orbit(chest, yaw, 15, 5.5, -0.4), V.add(chest, { x: 0, y: 0.4, z: 0 }), 2.2, E.OutSine) },
    finishStep(104, finish),
  ], () => undefined);
}

/** A film subtitle under the letterbox: a small line, no big title. */
function cap(p: Player, text: string, stay = 70) {
  title(p, ' ', text, stay);
}

/** Holds the spider that bit you on the back of your hand for the close-up. */
function holdSpider(p: Player, hand: Vector3, ticks: number) {
  const spider = safe(() => p.dimension.getEntities({ type: 'spidey:altered_spider', location: p.location, maxDistance: 6, closest: 1 })[0]);
  if (!spider) return;
  let left = ticks;
  const h = system.runInterval(() => {
    if (!valid(spider) || left-- <= 0) {
      system.clearRun(h);
      return;
    }
    safe(() => spider.teleport(V.add(hand, { x: 0, y: 0.08, z: 0 }), { facingLocation: V.add(hand, { x: 0, y: 0.08, z: 0.01 }), keepVelocity: false }));
  }, 1);
}

function finishStep(at: number, fn: () => void): Step {
  let done = false;
  return { at, key: true, run: () => {
    if (done) return;
    done = true;
    fn();
  } };
}

/** The meteor: watch it fall across the sky, the impact, the crater. */
export function meteorScene(p: Player, meteor: Entity, target: Vector3) {
  const yaw = p.getRotation().y;
  const eye = p.getHeadLocation();
  const r = side(yaw);
  const shoulder = V.add(eye, V.add(V.mul(yawDir(yaw), -2.2), V.add(V.mul(r, -0.9), { x: 0, y: 0.6, z: 0 })));
  const steps: Step[] = [
    { at: 0, run: (pl) => {
      camFollow(pl, shoulder, meteor);
      psound(pl, 'spidey.rumble', 1, 0.6);
    } },
    { at: 6, run: (pl) => cap(pl, '§7Something is burning across the sky...', 60) },
    { at: 1, run: (pl) => camFollow(pl, V.add(shoulder, { x: 0, y: 1.5, z: 0 }), meteor, 2.2, E.InOutSine) },
  ];
  for (let t = 4; t < 60; t += 4) {
    steps.push({ at: t, run: (pl) => {
      if (valid(meteor)) {
        const m = meteor.location;
        const towards = V.norm(V.sub(target, m));
        const chase = V.add(m, V.add(V.mul(towards, -9), { x: 0, y: 3, z: 0 }));
        // after a moment, swap to a chase angle behind the falling rock, then back to the ground
        if (t >= 20 && t < 40) camFollow(pl, chase, meteor, 0.2, E.Linear);
        else if (t >= 40) camFollow(pl, V.add(target, V.add(V.mul(r, 12), { x: 0, y: 6, z: 0 })), meteor, 0.4, E.OutSine);
        else camFollow(pl, V.add(shoulder, { x: 0, y: 1.5, z: 0 }), meteor, 0.2, E.Linear);
      }
    } });
  }
  play(p, 'meteor', 120, steps);
}

/** Called by the meteor when it hits the ground. */
export function meteorImpact(p: Player, at: Vector3) {
  if (!inCinematic(p)) {
    shake(p, 0.5, 0.8);
    return;
  }
  const yaw = p.getRotation().y;
  const r = side(yaw);
  shake(p, 0.8, 1.2);
  fade(p, 1, 0.7, 0.4, 0.05, 0.15, 0.9);
  const wide = V.add(at, V.add(V.mul(r, 11), { x: 0, y: 5, z: 0 }));
  camAt(p, wide, at);
  system.runTimeout(() => {
    if (!inCinematic(p)) return;
    camAt(p, V.add(at, V.add(V.mul(r, 6), { x: 0, y: 2.4, z: 0 })), V.add(at, { x: 0, y: 0.4, z: 0 }), 2.2, E.InOutSine);
  }, 6);
  system.runTimeout(() => {
    if (!inCinematic(p)) return;
    particle(p.dimension, 'spidey:goo_spiral', at);
    psound(p, 'spidey.symbiote', 1, 0.8);
    title(p, ' ', '§8Something moves inside the rock...', 50);
  }, 36);
  system.runTimeout(() => skipQuiet(p), 80);
}

function skipQuiet(p: Player) {
  const r = running.get(p.id);
  if (r?.id === 'meteor') finish(p, false);
}

/** The symbiote crawls up the body and becomes the black suit. */
export function bondScene(p: Player, applySuit: () => void, done: () => void) {
  const yaw = p.getRotation().y;
  const base = { ...p.location };
  const chest = V.add(base, { x: 0, y: 1.2, z: 0 });
  const steps: Step[] = [
    { at: 0, run: (pl) => {
      camAt(pl, orbit(chest, yaw, -40, 1.8, -0.9), V.add(base, { x: 0, y: 0.3, z: 0 }));
      psound(pl, 'spidey.bond', 1, 0.9);
      act(pl, 'bond');
    } },
    { at: 1, run: (pl) => camAt(pl, orbit(chest, yaw, 60, 2.2, 0.1), chest, 2.6, E.InOutSine) },
    { at: 6, run: (pl) => cap(pl, '§8It slides up your arm. Cold. Alive.', 55) },
  ];
  for (let i = 0; i < 8; i++) {
    steps.push({ at: 4 + i * 6, run: (pl) => {
      particle(pl.dimension, 'spidey:goo_spiral', V.add(base, { x: 0, y: i * 0.22, z: 0 }));
      particle(pl.dimension, 'spidey:goo', V.add(base, { x: 0, y: 0.2 + i * 0.25, z: 0 }));
    } });
  }
  steps.push(
    { at: 30, run: (pl) => {
      fade(pl, 0, 0, 0, 0.2, 0.25, 0.5);
      psound(pl, 'spidey.heartbeat', 1, 0.7);
      psound(pl, 'spidey.stinger', 0.8, 0.8);
    } },
    { at: 36, key: true, run: () => applySuit() },
    { at: 40, run: (pl) => {
      camAt(pl, orbit(chest, yaw, 180, 2.6, 0.6), V.add(chest, { x: 0, y: 0.3, z: 0 }), 0.01);
      psound(pl, 'spidey.cine_whoosh', 0.8, 0.8);
    } },
    { at: 42, run: (pl) => camAt(pl, orbit(chest, yaw, 250, 3.0, 0.1), chest, 2.0, E.InOutSine) },
    { at: 46, run: (pl) => cap(pl, '§8It doesn\'t want to let go. It wants to fight.', 55) },
    { at: 78, run: (pl) => cap(pl, '§7Stronger than any suit ever made.', 40) },
    { at: 72, run: (pl) => {
      shake(pl, 0.35, 0.5);
      particle(pl.dimension, 'spidey:shockwave_dark', base);
      sound(pl.dimension, 'spidey.surge', base, 1, 0.8);
    } },
    { at: 74, run: (pl) => {
      camAt(pl, orbit(chest, yaw, 0, 3.4, -1.0), V.add(chest, { x: 0, y: 0.5, z: 0 }), 0.01);
      psound(pl, 'spidey.cine_whoosh', 0.9, 0.9);
    } },
    { at: 76, run: (pl) => camAt(pl, orbit(chest, yaw, 10, 4.6, -0.6), V.add(chest, { x: 0, y: 0.5, z: 0 }), 1.6, E.OutSine) },
    finishStep(92, done),
  );
  play(p, 'bond', 112, steps);
}

/** Arriving in the ruined city: from the other Earth in the sky down to the bridge. */
export function arrivalScene(p: Player, a: { arrival: Vector3; planet: Vector3; rift: Vector3; skyline: Vector3; high: Vector3; mid: Vector3 }, done: () => void) {
  play(p, 'arrival', 170, [
    { at: 0, run: (pl) => {
      camAt(pl, a.high, a.planet);
      psound(pl, 'spidey.rumble', 1.5, 0.5);
    } },
    { at: 1, run: (pl) => camAt(pl, V.add(a.high, { x: -14, y: -10, z: 18 }), a.skyline, 4.0, E.InOutSine) },
    { at: 10, key: true, run: (pl) => title(pl, '§c§lEARTH-96283', '§7A New York lost to the multiverse', 90) },
    { at: 10, run: (pl) => psound(pl, 'spidey.stinger', 1, 0.9) },
    { at: 82, run: (pl) => camAt(pl, a.mid, V.add(a.arrival, { x: 0, y: 1.6, z: 0 }), 2.4, E.InOutCubic) },
    { at: 84, run: (pl) => particle(pl.dimension, 'spidey:rift_debris', V.add(a.rift, { x: 0, y: 2, z: 0 })) },
    { at: 104, run: (pl) => cap(pl, '§7The rift threw you across the multiverse. Find a way home.', 45) },
    { at: 132, run: (pl) => camAt(pl, V.add(a.arrival, { x: -4, y: 2.4, z: 0 }), V.add(a.arrival, { x: 8, y: 1.5, z: 0 }), 1.4, E.OutCubic) },
    finishStep(150, done),
  ]);
}

/** The core explodes and the two Earths drift apart. */
export function victoryScene(p: Player, core: Vector3, planet: Vector3, done: () => void) {
  const yaw = p.getRotation().y;
  play(p, 'victory', 150, [
    { at: 0, run: (pl) => {
      camAt(pl, orbit(core, yaw, 160, 14, 6), core);
      shake(pl, 0.6, 1.5);
    } },
    { at: 6, run: (pl) => cap(pl, '§7The core breaks apart...', 45) },
    { at: 72, run: (pl) => cap(pl, '§7Two Earths drift apart. The rift is closing.', 60) },
    { at: 1, run: (pl) => camAt(pl, orbit(core, yaw, 200, 18, 9), core, 2.5, E.OutSine) },
    { at: 55, run: (pl) => {
      fade(pl, 1, 1, 1, 0.3, 0.3, 1.2);
    } },
    { at: 66, run: (pl) => {
      camAt(pl, V.add(core, { x: 0, y: 30, z: -30 }), planet);
      psound(pl, 'spidey.cine_whoosh', 1, 0.7);
    } },
    { at: 68, run: (pl) => camAt(pl, V.add(core, { x: 0, y: 40, z: -50 }), V.add(planet, { x: 0, y: 30, z: 0 }), 3.5, E.InOutSine) },
    finishStep(140, done),
  ]);
}

/**
 * A villain's entrance: a wide shot from behind them, a slow push-in to their face with the
 * name card, a roar, then the camera swings back over your shoulder as the fight starts.
 */
export function villainIntro(p: Player, villain: Entity, name: string, place: string, line: string, done: () => void) {
  const head = () => (valid(villain) ? V.add(villain.location, { x: 0, y: 1.7, z: 0 }) : V.add(p.location, { x: 0, y: 1.6, z: 0 }));
  const toP = V.norm({ x: p.location.x - villain.location.x, y: 0, z: p.location.z - villain.location.z });
  const sideV = { x: -toP.z, y: 0, z: toP.x };
  const h0 = head();
  play(p, 'villain_' + villain.typeId, 118, [
    { at: 0, run: (pl) => {
      fade(pl, 0, 0, 0, 0.1, 0.15, 0.6);
      camAt(pl, V.add(h0, V.add(V.mul(toP, -7), V.add(V.mul(sideV, 5), { x: 0, y: 3.5, z: 0 }))), h0);
      psound(pl, 'spidey.stinger', 1, 1);
    } },
    { at: 3, run: (pl) => camAt(pl, V.add(h0, V.add(V.mul(toP, -4), V.add(V.mul(sideV, 3), { x: 0, y: 1.2, z: 0 }))), h0, 2.2, E.InOutSine) },
    { at: 48, run: (pl) => {
      camAt(pl, V.add(h0, V.add(V.mul(toP, 3.6), V.add(V.mul(sideV, 0.8), { x: 0, y: -0.2, z: 0 }))), head(), 0.01);
      psound(pl, 'spidey.cine_whoosh', 1, 1);
    } },
    { at: 50, run: (pl) => camAt(pl, V.add(h0, V.add(V.mul(toP, 2.6), V.add(V.mul(sideV, 0.5), { x: 0, y: -0.1, z: 0 }))), head(), 2.4, E.OutSine) },
    { at: 52, key: true, run: (pl) => title(pl, `§c§l${name.toUpperCase()}`, `§7${place}`, 60) },
    { at: 70, run: (pl) => {
      cap(pl, `§f"${line}"`, 40);
      shake(pl, 0.35, 0.5);
    } },
    { at: 94, run: (pl) => {
      const back = V.add(pl.location, V.add(V.mul(toP, 3.2), { x: 0, y: 2.3, z: 0 }));
      camAt(pl, back, head(), 1.1, E.InOutCubic);
    } },
    finishStep(116, done),
  ]);
}

/**
 * The end of Web of Echoes: the two visiting Spider-Men line up beside you, one last look at the
 * three of you together, then they fade back to their own universes.
 */
export function echoFarewell(p: Player, done: () => void) {
  const yaw = p.getRotation().y;
  const base = { ...p.location };
  const chest = V.add(base, { x: 0, y: 1.3, z: 0 });
  const r = side(yaw);
  const ahead = V.add(base, V.mul(yawDir(yaw), 6));
  const allies = () => safe(() => p.dimension.getEntities({ type: 'spidey:echo_spider', location: base, maxDistance: 48 }), []) ?? [];
  // stand them either side of you, all facing the same way
  allies().forEach((a, i) => {
    const spot = V.add(base, V.mul(r, i % 2 ? 1.8 : -1.8));
    safe(() => a.teleport(spot, { facingLocation: V.add(ahead, V.mul(r, i % 2 ? 1.8 : -1.8)), keepVelocity: false }));
  });
  play(p, 'echo_farewell', 150, [
    { at: 0, run: (pl) => {
      camAt(pl, orbit(chest, yaw, 0, 7.5, 0.6), chest);
      psound(pl, 'spidey.chapter', 1, 1);
    } },
    { at: 1, run: (pl) => camAt(pl, orbit(chest, yaw, 18, 4.6, 0.2), chest, 3.0, E.InOutSine) },
    { at: 6, run: (pl) => cap(pl, '§7Three Spider-Men. Three worlds. One city saved.', 55) },
    { at: 50, run: (pl) => {
      camAt(pl, orbit(chest, yaw, -35, 3.2, -0.9), V.add(chest, { x: 0, y: 0.6, z: 0 }), 0.01);
      psound(pl, 'spidey.cine_whoosh', 0.8, 1);
    } },
    { at: 52, run: (pl) => camAt(pl, orbit(chest, yaw, -65, 3.8, -0.5), V.add(chest, { x: 0, y: 0.5, z: 0 }), 2.4, E.InOutSine) },
    { at: 56, run: (pl) => cap(pl, '§b"Same mask. Different worlds. Same job."', 45) },
    { at: 92, run: (pl) => {
      for (const a of allies()) {
        particle(pl.dimension, 'spidey:portal_swirl', V.add(a.location, { x: 0, y: 1, z: 0 }));
        particle(pl.dimension, 'spidey:echo_arrive', V.add(a.location, { x: 0, y: 1, z: 0 }));
      }
      psound(pl, 'spidey.echo', 1, 0.9);
      cap(pl, '§7The echoes fade back home. The rift is quiet.', 45);
    } },
    finishStep(100, done),
    { at: 104, run: (pl) => camAt(pl, orbit(chest, yaw, 180, 6, 3), chest, 2.0, E.InOutSine) },
    { at: 130, run: (pl) => fade(pl, 0, 0, 0, 0.6, 0.2, 0.6) },
  ]);
}
