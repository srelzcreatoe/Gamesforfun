import {
  EasingType, Entity, HudVisibility, InputPermissionCategory, Player, system, Vector3,
} from '@minecraft/server';
import { data, save } from './data';
import { sceneMusic } from './music';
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
  cmd(p, 'camera @s fov_clear');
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

/** The camera never ends up inside a wall: it stops just short of whatever is between it and its subject. */
function clearShot(p: Player, location: Vector3, facing: Vector3): Vector3 {
  const to = V.sub(location, facing);
  const d = V.len(to);
  if (d > 26 || d < 0.4) return location;
  const dir = V.norm(to);
  const hit = safe(() => p.dimension.getBlockFromRay(facing, dir, { maxDistance: d + 0.4, includePassableBlocks: false, includeLiquidBlocks: false }));
  if (!hit) return location;
  const at = V.add(hit.block.location, hit.faceLocation);
  return V.add(facing, V.mul(dir, Math.max(0.8, V.dist(facing, at) - 0.45)));
}

/** Zoom: a narrow lens (30-45) for faces and drama, a wide one (80+) for scale. */
export function lens(p: Player, fov: number, seconds = 0) {
  cmd(p, seconds > 0 ? `camera @s fov_set ${fov} ${seconds} in_out_sine` : `camera @s fov_set ${fov}`);
}

/** A hard cut with weight: a low hit and a small kick of the camera. */
function cut(p: Player, pitch = 1, vol = 0.8) {
  psound(p, 'spidey.cine_hit', vol, pitch);
}

export function camAt(p: Player, location: Vector3, facing: Vector3, ease = 0, type: EasingType = E.InOutSine) {
  location = clearShot(p, location, facing);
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
      lens(pl, 34);
      if (bite) {
        psound(pl, 'spidey.bite', 1, 1);
        holdSpider(pl, hand, 26);
      }
      psound(pl, 'spidey.heartbeat', 1, 1);
    } },
    { at: 4, run: (pl) => cap(pl, bite ? '§7It weighs nothing. You only notice it because it hurts.' : '§7It tastes like copper. Then it starts to burn.', 60) },
    { at: 36, run: (pl) => cap(pl, '§7Somewhere under your skin, two kinds of life are shaking hands.', 60) },
    { at: 72, run: (pl) => cap(pl, '§7You can hear a watch ticking. Across the street.', 50) },
    { at: 2, run: (pl) => camAt(pl, V.add(hand, V.add(V.mul(r, 0.9), { x: 0, y: 0.25, z: 0 })), hand, 1.2, E.OutCubic) },
    { at: 18, run: (pl) => {
      fade(pl, 0.6, 0, 0, 0.15, 0.05, 0.5);
      psound(pl, 'spidey.heartbeat', 1, 1.1);
      particle(pl.dimension, 'spidey:dna', hand);
    } },
    { at: 28, run: (pl) => {
      lens(pl, 50);
      camAt(pl, orbit(chest, yaw, 25, 2.4, 0.4), chest, 0.01);
      cut(pl, 1.2, 0.6);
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
      lens(pl, 84, 0.25);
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
      lens(pl, 58);
      psound(pl, 'spidey.cine_rise', 0.9, 0.7);
      psound(pl, 'spidey.rumble', 1, 0.6);
    } },
    { at: 6, run: (pl) => cap(pl, '§7That isn\'t a plane.', 60) },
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
  lens(p, 88);
  cut(p, 0.7, 1);
  fade(p, 1, 0.7, 0.4, 0.05, 0.15, 0.9);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    particle(p.dimension, 'spidey:fx_fireball', V.add(at, { x: Math.cos(a) * 2.4, y: 0.6, z: Math.sin(a) * 2.4 }));
  }
  const wide = V.add(at, V.add(V.mul(r, 11), { x: 0, y: 5, z: 0 }));
  camAt(p, wide, at);
  system.runTimeout(() => {
    if (!inCinematic(p)) return;
    camAt(p, V.add(at, V.add(V.mul(r, 5), { x: 0, y: 2.0, z: 0 })), V.add(at, { x: 0, y: 0.4, z: 0 }), 2.2, E.InOutSine);
    lens(p, 48, 2.2);
  }, 6);
  system.runTimeout(() => {
    if (!inCinematic(p)) return;
    particle(p.dimension, 'spidey:goo_spiral', at);
    psound(p, 'spidey.symbiote', 1, 0.8);
    title(p, ' ', '§8The rock is hollow. The hollow part is breathing.', 50);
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
      lens(pl, 40);
      act(pl, 'bond');
    } },
    { at: 1, run: (pl) => camAt(pl, orbit(chest, yaw, 60, 2.2, 0.1), chest, 2.6, E.InOutSine) },
    { at: 6, run: (pl) => cap(pl, '§8It is cold for one second. Then it is exactly your temperature.', 55) },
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
      lens(pl, 54);
      camAt(pl, orbit(chest, yaw, 180, 2.6, 0.6), V.add(chest, { x: 0, y: 0.3, z: 0 }), 0.01);
      cut(pl, 0.7, 0.8);
    } },
    { at: 42, run: (pl) => camAt(pl, orbit(chest, yaw, 250, 3.0, 0.1), chest, 2.0, E.InOutSine) },
    { at: 46, run: (pl) => cap(pl, '§8"You were alone," says something that uses your own voice.', 55) },
    { at: 78, run: (pl) => cap(pl, '§8"Now we aren\'t."', 40) },
    { at: 72, run: (pl) => {
      shake(pl, 0.35, 0.5);
      particle(pl.dimension, 'spidey:shockwave_dark', base);
      sound(pl.dimension, 'spidey.surge', base, 1, 0.8);
    } },
    { at: 74, run: (pl) => {
      lens(pl, 70);
      camAt(pl, orbit(chest, yaw, 0, 3.4, -1.0), V.add(chest, { x: 0, y: 0.5, z: 0 }), 0.01);
      particle(pl.dimension, 'spidey:fx_dark_flash', chest);
      cut(pl, 0.6, 1);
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
      lens(pl, 46);
      psound(pl, 'spidey.horn', 0.7, 0.7);
      psound(pl, 'spidey.rumble', 1.5, 0.5);
    } },
    { at: 1, run: (pl) => {
      camAt(pl, V.add(a.high, { x: -14, y: -10, z: 18 }), a.skyline, 4.0, E.InOutSine);
      lens(pl, 78, 4);
    } },
    { at: 10, key: true, run: (pl) => title(pl, '§c§lEARTH-96283', '§7A New York lost to the multiverse', 90) },
    { at: 10, run: (pl) => psound(pl, 'spidey.stinger', 1, 0.9) },
    { at: 82, run: (pl) => camAt(pl, a.mid, V.add(a.arrival, { x: 0, y: 1.6, z: 0 }), 2.4, E.InOutCubic) },
    { at: 84, run: (pl) => particle(pl.dimension, 'spidey:rift_debris', V.add(a.rift, { x: 0, y: 2, z: 0 })) },
    { at: 104, run: (pl) => cap(pl, '§7Same street names. Same skyline. Nobody left to say them.', 45) },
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
      lens(pl, 62);
      cut(pl, 0.6, 1);
      shake(pl, 0.6, 1.5);
    } },
    { at: 6, run: (pl) => cap(pl, '§7It doesn\'t explode. It gives up.', 45) },
    { at: 72, run: (pl) => cap(pl, '§7Two Earths let go of each other, slowly, like people do.', 60) },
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
 * A villain's entrance, shot like a film: a low wide frame with you small in the distance, their
 * boots, a slow tilt up to the face with the name card, their line, then the camera swings back
 * behind you as the fight starts.
 */
export function villainIntro(p: Player, villain: Entity, name: string, place: string, line: string, done: () => void) {
  const tall = Math.max(1.5, Math.min(3.4, safe(() => villain.getHeadLocation().y - villain.location.y) ?? 1.7));
  const foot = { ...villain.location };
  const head = () => (valid(villain) ? V.add(villain.location, { x: 0, y: tall, z: 0 }) : V.add(foot, { x: 0, y: tall, z: 0 }));
  const toP = V.norm({ x: p.location.x - foot.x, y: 0, z: p.location.z - foot.z });
  const sideV = { x: -toP.z, y: 0, z: toP.x };
  const from = (fwd: number, across: number, up: number) => V.add(foot, V.add(V.mul(toP, fwd), V.add(V.mul(sideV, across), { x: 0, y: up, z: 0 })));
  play(p, 'villain_' + villain.typeId, 130, [
    { at: 0, run: (pl) => {
      fade(pl, 0, 0, 0, 0.05, 0.15, 0.7);
      lens(pl, 82);
      camAt(pl, from(-4.5, 2.6, 0.7), from(2, 0, tall * 0.7));
      psound(pl, 'spidey.cine_rise', 0.8, 1);
      if (valid(villain)) safe(() => villain.teleport(villain.location, { facingLocation: V.add(pl.location, { x: 0, y: 1.6, z: 0 }) }));
    } },
    { at: 1, run: (pl) => camAt(pl, from(-3.2, 1.7, 1.1), from(2.6, 0, tall * 0.75), 1.9, E.InOutSine) },
    { at: 34, run: (pl) => {
      cut(pl, 1.15);
      lens(pl, 46);
      camAt(pl, from(2.7, 0.9, 0.35), V.add(foot, { x: 0, y: 0.35, z: 0 }));
      particle(pl.dimension, 'spidey:fx_dust_ring', V.add(foot, { x: 0, y: 0.1, z: 0 }));
    } },
    { at: 36, run: (pl) => camAt(pl, from(2.7, 0.7, tall * 0.55), head(), 1.35, E.InOutCubic) },
    { at: 62, key: true, run: (pl) => title(pl, `§c§l${name.toUpperCase()}`, `§7${place}`, 46) },
    { at: 62, run: (pl) => {
      cut(pl, 0.85, 1);
      psound(pl, 'spidey.stinger', 0.9, 1);
      shake(pl, 0.3, 0.35);
      lens(pl, 38);
      camAt(pl, from(3.0, -0.8, tall * 0.92), head());
    } },
    { at: 64, run: (pl) => {
      camAt(pl, from(2.5, -0.45, tall * 0.95), head(), 2.3, E.OutSine);
      lens(pl, 30, 2.3);
    } },
    { at: 82, run: (pl) => cap(pl, `§f"${line}"`, 40) },
    { at: 108, run: (pl) => {
      lens(pl, 66, 0.9);
      camAt(pl, V.add(pl.location, V.add(V.mul(toP, 3.4), V.add(V.mul(sideV, 0.7), { x: 0, y: 2.2, z: 0 }))), head(), 1.05, E.InOutCubic);
      psound(pl, 'spidey.cine_whoosh', 0.9, 0.9);
    } },
    finishStep(128, done),
  ]);
}

/**
 * Doomsday, the last minutes: Doom is on one knee and laughing, he takes the World Heart, both
 * skies fold into each other, and everything goes white.
 */
export function doomWinsScene(p: Player, doom: Entity | undefined, heart: Vector3, allies: Entity[], done: () => void) {
  const at = doom && valid(doom) ? { ...doom.location } : { ...heart };
  const toH = V.norm({ x: heart.x - at.x + 0.01, y: 0, z: heart.z - at.z });
  const sd = { x: -toH.z, y: 0, z: toH.x };
  const dHead = () => (doom && valid(doom) ? V.add(doom.location, { x: 0, y: 1.5, z: 0 }) : V.add(at, { x: 0, y: 1.5, z: 0 }));
  const pose = (n: number) => doom && valid(doom) && safe(() => doom.setProperty('spidey:anim', n));
  const dim = p.dimension;
  play(p, 'doom_wins', 330, [
    { at: 0, run: (pl) => {
      lens(pl, 50);
      camAt(pl, V.add(at, V.add(V.mul(toH, 3.2), V.add(V.mul(sd, 1.4), { x: 0, y: 0.5, z: 0 }))), V.add(at, { x: 0, y: 1, z: 0 }));
      pose(20);
      sceneMusic(pl, 'farewell', 420);
      psound(pl, 'spidey.doom_hit', 0.8, 0.8);
    } },
    { at: 2, run: (pl) => camAt(pl, V.add(at, V.add(V.mul(toH, 2.4), V.add(V.mul(sd, 0.8), { x: 0, y: 0.8, z: 0 }))), dHead(), 3.4, E.InOutSine) },
    { at: 10, run: (pl) => cap(pl, '§a"Look at you. Bleeding for a world that is already gone."', 54) },
    { at: 68, run: (pl) => {
      cut(pl);
      pose(17);
      lens(pl, 34);
      camAt(pl, V.add(at, V.add(V.mul(toH, 2.1), V.add(V.mul(sd, -0.7), { x: 0, y: 1.2, z: 0 }))), dHead());
      cap(pl, '§a"There were two universes left this morning. I did the arithmetic."', 58);
    } },
    { at: 128, run: (pl) => {
      // he is simply at the heart; nobody saw him move
      if (doom && valid(doom)) safe(() => doom.teleport(V.add(heart, V.mul(toH, -1.6)), { facingLocation: V.add(heart, { x: 0, y: 1.4, z: 0 }) }));
      pose(18);
      particle(dim, 'spidey:force_burst', V.add(heart, { x: 0, y: 1.4, z: 0 }));
      psound(pl, 'spidey.teleport', 1, 0.6);
      lens(pl, 70);
      camAt(pl, V.add(heart, V.add(V.mul(sd, 6), { x: 0, y: 1, z: 0 })), V.add(heart, { x: 0, y: 1.8, z: 0 }));
    } },
    { at: 130, run: (pl) => camAt(pl, V.add(heart, V.add(V.mul(sd, 9), { x: 0, y: 4.5, z: 0 })), V.add(heart, { x: 0, y: 2.2, z: 0 }), 4, E.InOutSine) },
    ...Array.from({ length: 14 }, (_, i) => ({ at: 132 + i * 6, run: (pl: Player) => {
      particle(dim, 'spidey:heart_glow', V.add(heart, { x: 0, y: 1.4, z: 0 }));
      particle(dim, i % 2 ? 'spidey:cosmic_gather' : 'spidey:force_ring', V.add(heart, { x: 0, y: 0.6 + i * 0.12, z: 0 }));
      if (i % 4 === 0) shake(pl, 0.12 + i * 0.03, 0.8);
      if (i === 2) psound(pl, 'spidey.rumble', 1.4, 0.5);
    } })),
    { at: 140, run: (pl) => cap(pl, '§f"Kid. Whatever happens next, you hold on to who you are." §7- Wolverine', 56) },
    { at: 200, run: (pl) => cap(pl, '§f"For the record, I hated this ending." §7- Deadpool', 46) },
    { at: 216, run: (pl) => {
      cut(pl, 0.7, 1);
      lens(pl, 92);
      const eye = V.add(pl.location, { x: 0, y: 1.6, z: 0 });
      camAt(pl, V.add(eye, { x: 0, y: 0.6, z: 0 }), V.add(eye, { x: toH.x * 6, y: 14, z: toH.z * 6 }));
      psound(pl, 'spidey.cine_rise', 1, 0.8);
      for (const a of allies) if (valid(a)) particle(dim, 'spidey:battle_mote', V.add(a.location, { x: 0, y: 1, z: 0 }));
    } },
    { at: 222, run: (pl) => cap(pl, '§7The two skies touch.', 40) },
    { at: 252, run: (pl) => {
      fade(pl, 0.85, 1, 0.92, 0.9, 1.6, 1.4);
      psound(pl, 'spidey.nova', 1, 0.8);
      shake(pl, 0.6, 1);
    } },
    { at: 276, run: (pl) => cap(pl, '§8Everything that ever was goes white.', 44) },
    { at: 296, key: true, run: () => doom && valid(doom) && safe(() => doom.remove()) },
    finishStep(300, done),
  ]);
}

/** First sight of Battleworld: the captive sun, the citadel and its owner, and the street you know. */
export function battleArrivalScene(p: Player, a: { arrival: Vector3; sun: Vector3; statue: Vector3; high: Vector3; low: Vector3 }, done: () => void) {
  play(p, 'battle_arrival', 236, [
    { at: 0, run: (pl) => {
      fade(pl, 1, 1, 1, 0, 0.2, 1.4);
      lens(pl, 60);
      camAt(pl, V.add(a.sun, { x: -16, y: -8, z: -12 }), a.sun);
      psound(pl, 'spidey.horn', 1, 1);
    } },
    { at: 1, run: (pl) => camAt(pl, a.high, a.statue, 4.6, E.InOutSine) },
    { at: 16, run: (pl) => cap(pl, '§7Every world that ended left a piece behind.', 56) },
    { at: 92, run: (pl) => {
      cut(pl, 0.8, 1);
      lens(pl, 40);
      const face = V.add(a.statue, { x: 0, y: 36, z: 0 });
      camAt(pl, V.add(face, { x: -26, y: -20, z: -9 }), face);
    } },
    { at: 94, run: (pl) => camAt(pl, V.add(a.statue, { x: -22, y: 28, z: 6 }), V.add(a.statue, { x: 0, y: 35, z: 0 }), 3.2, E.InOutSine) },
    { at: 96, key: true, run: (pl) => title(pl, '§a§lBATTLEWORLD', '§7One planet. One god. No exits.', 62) },
    { at: 160, run: (pl) => {
      cut(pl, 1.1);
      lens(pl, 72);
      camAt(pl, a.low, V.add(a.arrival, { x: 6, y: 2, z: 0 }));
    } },
    { at: 162, run: (pl) => camAt(pl, V.add(a.arrival, { x: -3.4, y: 2.3, z: 0.6 }), V.add(a.arrival, { x: 10, y: 3, z: 0 }), 2.9, E.InOutCubic) },
    { at: 168, run: (pl) => cap(pl, '§7One of the pieces is your street.', 46) },
    finishStep(222, done),
  ]);
}

/** The God Emperor falls; you hold everything for a second; the worlds get to start again. */
export function rebirthScene(p: Player, at: Vector3, sun: Vector3, done: () => void) {
  const yaw = p.getRotation().y;
  const me = { ...p.location };
  const chest = V.add(me, { x: 0, y: 1.3, z: 0 });
  const dim = p.dimension;
  play(p, 'rebirth', 340, [
    { at: 0, run: (pl) => {
      lens(pl, 48);
      camAt(pl, V.add(at, { x: 3.6, y: 0.7, z: 2.4 }), V.add(at, { x: 0, y: 1.2, z: 0 }));
      sceneMusic(pl, 'farewell', 400);
      psound(pl, 'spidey.shield_break', 1, 0.6);
      particle(dim, 'spidey:cosmic_nova', V.add(at, { x: 0, y: 1, z: 0 }));
      shake(pl, 0.5, 1);
    } },
    { at: 2, run: (pl) => camAt(pl, V.add(at, { x: 5.4, y: 2.6, z: 3.6 }), V.add(at, { x: 0, y: 1.6, z: 0 }), 3, E.OutSine) },
    { at: 8, run: (pl) => cap(pl, '§a"I kept something alive. When nobody else could. Remember that."', 60) },
    { at: 72, run: (pl) => {
      cut(pl, 1.1);
      lens(pl, 40);
      camAt(pl, orbit(chest, yaw, 20, 2.6, -0.3), chest);
      act(pl, 'surge');
      particle(dim, 'spidey:cosmic_gather', chest);
    } },
    { at: 74, run: (pl) => camAt(pl, orbit(chest, yaw, 150, 2.9, 0.3), chest, 4.4, E.InOutSine) },
    ...Array.from({ length: 10 }, (_, i) => ({ at: 76 + i * 9, run: () => {
      particle(dim, 'spidey:cosmic_gather', chest);
      particle(dim, 'spidey:battle_mote', V.add(me, { x: 0, y: 1 + i * 0.2, z: 0 }));
    } })),
    { at: 80, run: (pl) => cap(pl, '§e"It\'s yours for one breath. Anything you want. What do you want?" §7- the Source', 66) },
    { at: 150, run: (pl) => cap(pl, '§f"...I want everybody to go home."', 52) },
    { at: 172, run: (pl) => {
      lens(pl, 84);
      camAt(pl, V.add(me, { x: -9, y: 9, z: -9 }), V.lerp(chest, sun, 0.12), 2.6, E.InCubic);
      psound(pl, 'spidey.cine_rise', 1, 0.9);
    } },
    { at: 222, run: (pl) => {
      fade(pl, 1, 1, 1, 0.5, 1.9, 1.6);
      psound(pl, 'spidey.nova', 1, 1);
      particle(dim, 'spidey:cosmic_nova', chest);
    } },
    { at: 246, key: true, run: (pl) => title(pl, ' ', '§8And then there were worlds again.', 54) },
    finishStep(262, done),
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
      sceneMusic(pl, 'farewell', 260);
      psound(pl, 'spidey.chapter', 1, 1);
    } },
    { at: 1, run: (pl) => camAt(pl, orbit(chest, yaw, 18, 4.6, 0.2), chest, 3.0, E.InOutSine) },
    { at: 6, run: (pl) => cap(pl, '§7None of them says it first, so for a while nobody does.', 55) },
    { at: 50, run: (pl) => {
      camAt(pl, orbit(chest, yaw, -35, 3.2, -0.9), V.add(chest, { x: 0, y: 0.6, z: 0 }), 0.01);
      psound(pl, 'spidey.cine_whoosh', 0.8, 1);
    } },
    { at: 52, run: (pl) => camAt(pl, orbit(chest, yaw, -65, 3.8, -0.5), V.add(chest, { x: 0, y: 0.5, z: 0 }), 2.4, E.InOutSine) },
    { at: 56, run: (pl) => cap(pl, '§b"You ever get tired?" "Every day." "...Okay. Good. Me too."', 45) },
    { at: 92, run: (pl) => {
      for (const a of allies()) {
        particle(pl.dimension, 'spidey:portal_swirl', V.add(a.location, { x: 0, y: 1, z: 0 }));
        particle(pl.dimension, 'spidey:echo_arrive', V.add(a.location, { x: 0, y: 1, z: 0 }));
      }
      psound(pl, 'spidey.echo', 1, 0.9);
      cap(pl, '§7Two doors open. Two brothers you never had go home.', 45);
    } },
    finishStep(100, done),
    { at: 104, run: (pl) => camAt(pl, orbit(chest, yaw, 180, 6, 3), chest, 2.0, E.InOutSine) },
    { at: 130, run: (pl) => fade(pl, 0, 0, 0, 0.6, 0.2, 0.6) },
  ]);
}
