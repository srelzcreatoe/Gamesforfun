// @ts-check
// The Rift, made worse (1.8.0). On top of its rain, its lightning and its hunt, for each player in there:
//   * figures in the mist: dark shapes of it standing far off at the edge of what you can see (30-50 blocks), facing
//     you. Look straight at one and it is gone; walk toward it and it is gone; leave it and it is gone in half a minute;
//   * blood rain: now and then (every few minutes) the rain comes down red for the best part of a minute, and a choir
//     of its voices swells far off (the whole Rift at once, everyone in it);
//   * the world flickers: once in a while everything goes black for an instant, there is static, and something
//     whispers close by (the flicker on the Camera effects setting; the static and the whisper always);
//   * far off, a scream; or its laugh, somewhere out in the trees.
import { system } from "@minecraft/server";
import { SOUNDS } from "../core/constants.js";
import { S } from "../core/settings.js";
import { V, safe, emit, rand, randInt, chance } from "../core/util.js";
import { now } from "../core/state.js";
import { SHADOW_ID } from "../observer/illusions.js";
import { standNear } from "../world/space.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {import("@minecraft/server").Entity} Entity */

/** Each player's figures in the mist. @type {Map<string, {e: Entity, until: number, looked: number}[]>} */
const figures = new Map();
/** When each player's next figures, flicker and far-off sound may come (game seconds). @type {Map<string, {fig: number, flick: number, far: number}>} */
const next = new Map();
/** The blood rain: until when, and when the next. */
const blood = { until: 0, next: 0 };

/** Is it raining blood now? */
export const bloodRain = () => now() < blood.until;

/** Figures in the mist for this player, 1 to 3, ahead of them and to the sides. @param {Player} p */
export function figuresFor(p) {
  const l = p.location;
  const yaw = p.getRotation().y;
  const list = figures.get(p.id) ?? [];
  const want = randInt(1, 3);
  let made = 0;
  for (let k = 0; k < want * 4 && made < want; k++) {
    const dir = V.fromYaw(yaw + rand(-75, 75));
    const at = V.add(l, V.scale(dir, rand(30, 50)));
    const st = standNear(p.dimension, at.x, at.z, l.y);
    if (!st || Math.abs(st.loc.y - l.y) > 10) continue;
    const e = safe(() => p.dimension.spawnEntity(SHADOW_ID, st.loc, { initialPersistence: false }));
    if (!e) continue;
    const head = p.getHeadLocation();
    safe(() => e.setRotation({ x: 0, y: V.yawTo(st.loc, head) }));
    list.push({ e, until: now() + rand(25, 35), looked: 0 });
    made++;
  }
  figures.set(p.id, list);
  if (made) emit("rift", { what: "figures", player: p.name, n: made });
  return made;
}

/** Every 5 ticks: figures they look straight at, or walk toward, are gone. */
function watchFigures() {
  for (const [pid, list] of figures) {
    const keep = [];
    for (const f of list) {
      if (!f.e.isValid) continue;
      const p = safe(() => f.e.dimension.getPlayers().find((q) => q.id === pid));
      const t = now();
      let gone = !p || t >= f.until;
      if (p && !gone) {
        const at = f.e.location;
        const d = V.hdist(at, p.location);
        const eye = p.getHeadLocation();
        const ang = V.angle(p.getViewDirection(), V.sub({ x: at.x, y: at.y + 2.2, z: at.z }, eye));
        f.looked = ang < 7 ? f.looked + 5 : 0;
        if (d < 18 || f.looked >= 15) gone = true;
      }
      if (gone) {
        safe(() => f.e.remove());
        if (p) emit("rift", { what: "figure_gone", player: p.name });
      } else keep.push(f);
    }
    if (keep.length) figures.set(pid, keep);
    else figures.delete(pid);
  }
}
system.runInterval(() => safe(watchFigures), 5);

/** The world flickers for them: black for an instant, static, a whisper. @param {Player} p */
export function flicker(p) {
  if (S().camera >= 1) safe(() => p.camera.fade({ fadeColor: { red: 0, green: 0, blue: 0 }, fadeTime: { fadeInTime: 0, holdTime: 0.1, fadeOutTime: 0.08 } }));
  safe(() => p.playSound(SOUNDS.static, { volume: 0.9 }));
  const dir = V.fromYaw(p.getRotation().y + 180 + rand(-40, 40));
  const at = V.add(p.getHeadLocation(), V.scale(dir, 1.5));
  system.runTimeout(() => safe(() => p.playSound(SOUNDS.trueWhisper, { location: at, volume: 1 })), 6);
  emit("rift", { what: "flicker", player: p.name });
}

/** Far off, a scream, or its laugh. @param {Player} p */
function farOff(p) {
  const at = V.add(p.location, V.scale(V.fromYaw(rand(0, 360)), rand(28, 44)));
  safe(() => p.playSound(chance(0.5) ? SOUNDS.trueLaugh : SOUNDS.trueRoar, { location: { x: at.x, y: at.y + 3, z: at.z }, volume: 0.45, pitch: rand(0.7, 0.9) }));
  emit("rift", { what: "far_off", player: p.name });
}

/**
 * Every second, for the players in the Rift (atmosphere.js): figures, flickers and far-off sounds as they come due, and
 * the blood rain for all of them.
 * @param {Player[]} inside
 */
export function tick(inside) {
  const t = now();
  if (!inside.length) {
    blood.until = 0;
    return;
  }
  if (!blood.next) blood.next = t + rand(90, 180);
  if (t >= blood.next && !bloodRain()) {
    blood.until = t + rand(40, 70);
    blood.next = blood.until + rand(180, 360);
    for (const p of inside) {
      safe(() => p.playSound(SOUNDS.trueRoar, { location: V.add(p.location, { x: 0, y: 30, z: 0 }), volume: 0.35, pitch: 0.6 }));
      safe(() => p.onScreenDisplay.setActionBar("§4The rain is red."));
    }
    emit("rift", { what: "blood_rain", seconds: Math.round(blood.until - t) });
  }
  for (const p of inside) {
    let n = next.get(p.id);
    if (!n) {
      n = { fig: t + rand(15, 30), flick: t + rand(60, 120), far: t + rand(20, 40) };
      next.set(p.id, n);
    }
    if (t >= n.fig) {
      n.fig = t + (figuresFor(p) ? rand(30, 55) : 8);
    }
    if (t >= n.flick) {
      flicker(p);
      n.flick = t + rand(90, 200);
    }
    if (t >= n.far) {
      farOff(p);
      n.far = t + rand(35, 80);
    }
  }
}

/** For tests: their figures, flicker and far-off sound now. @param {Player} p */
export function hurry(p) {
  next.set(p.id, { fig: 0, flick: 0, far: 0 });
}
/** For tests: the blood rain now. */
export function hurryBlood() {
  blood.next = 1;
  blood.until = 0;
}

/** Out of the Rift (left, or gone): their figures go. @param {string} pid */
export function forget(pid) {
  for (const f of figures.get(pid) ?? []) safe(() => f.e.remove());
  figures.delete(pid);
  next.delete(pid);
}
