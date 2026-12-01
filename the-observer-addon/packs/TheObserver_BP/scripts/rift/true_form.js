// @ts-check
// Its true form, in the Rift (1.8.0). What it does that it does nowhere else:
//   * blink-steps: as it comes for you it blinks forward several blocks at a time — gone from where it stood and there,
//     nearer, at once — and where it stood the shape of itself is left behind for a moment, black, facing you;
//   * in your face: when it strikes you, it is right in front of you — its grin filling your sight (you are turned to
//     it), its scream in your ears, the world flashing red and shaking (the shaking and the flash on the Camera effects
//     setting); then it says something. At most once in twenty-five seconds.
// Its looks are its body's (observer/body.js puts the true form on in the Rift; tools/true_form.py draws it).
import { world, system } from "@minecraft/server";
import * as body from "../observer/body.js";
import * as talk from "../observer/talk.js";
import { OBSERVER_ID, SOUNDS, PARTICLES } from "../core/constants.js";
import { S } from "../core/settings.js";
import { V, safe, emit, rand, randInt } from "../core/util.js";
import { SHADOW_ID } from "../observer/illusions.js";
import { standNear } from "../world/space.js";
import { RIFT_ID } from "./dimension.js";

/** @typedef {import("@minecraft/server").Player} Player */
/** @typedef {{x:number,y:number,z:number}} Vec */

/**
 * How often it blinks forward by level (ticks between, [min, max]) and how far (blocks, [min, max]).
 * @type {({every: [number, number], far: [number, number]} | null)[]}
 */
const BLINK = [null, { every: [70, 110], far: [3, 4] }, { every: [55, 90], far: [3, 4.5] }, { every: [40, 70], far: [3.5, 5] },
  { every: [30, 55], far: [4, 5.5] }, { every: [22, 40], far: [4, 6] }];

/**
 * The shape of itself, left standing where it was: black, facing them, for half a second.
 * @param {import("@minecraft/server").Dimension} dim @param {Vec} at @param {Vec} face
 */
export function afterimage(dim, at, face) {
  const e = safe(() => dim.spawnEntity(SHADOW_ID, at, { initialPersistence: false }));
  if (!e) return false;
  safe(() => e.setRotation({ x: 0, y: V.yawTo(at, face) }));
  safe(() => dim.spawnParticle(PARTICLES.vanish, { x: at.x, y: at.y + 1.5, z: at.z }));
  system.runTimeout(() => safe(() => e.isValid && e.remove()), 10);
  return true;
}

/**
 * While it comes for them: now and then, a blink forward. Returns a handle to stop it.
 * @param {{p: Player, dim: import("@minecraft/server").Dimension}} enc @param {Player} p @param {number} level
 */
export function blinkSteps(enc, p, level) {
  const cfg = /** @type {{every: [number, number], far: [number, number]}} */ (BLINK[Math.max(1, Math.min(5, level))] ?? BLINK[2]);
  let next = system.currentTick + randInt(cfg.every[0], cfg.every[1]) / 2;
  const id = system.runInterval(() => {
    if (system.currentTick < next || !p.isValid || !body.isTrueForm()) return;
    next = system.currentTick + randInt(cfg.every[0], cfg.every[1]);
    blink(p, cfg.far);
  }, 2);
  return { stop: () => system.clearRun(id) };
}

/** One blink forward, toward them (never past them, never off the ground). @param {Player} p @param {[number, number]} far */
export function blink(p, far = [3.5, 5]) {
  const from = body.loc();
  const b = body.get();
  if (!from || !b) return false;
  const d = V.hdist(from, p.location);
  if (d < 7 || d > 48) return false;
  const dir = V.norm(V.flat(V.sub(p.location, from)));
  const step = Math.min(d - 3, rand(far[0], far[1]));
  const to = V.add(from, V.scale(dir, step));
  const st = standNear(b.e.dimension, to.x, to.z, from.y);
  if (!st || Math.abs(st.loc.y - from.y) > 3) return false;
  const was = { x: from.x, y: from.y, z: from.z };
  if (!body.moveTo(st.loc, p.getHeadLocation())) return false;
  afterimage(b.e.dimension, was, p.getHeadLocation());
  safe(() => b.e.dimension.playSound(SOUNDS.trueBlink, was, { volume: 1, pitch: rand(0.85, 1.05) }));
  emit("rift", { what: "blink", player: p.name, d: Math.round(d * 10) / 10, step: Math.round(step * 10) / 10 });
  return true;
}

/** When each player was last caught in its face (game ticks). @type {Map<string, number>} */
const scaredAt = new Map();

/**
 * In their face: it is right in front of them, they are turned to it, its scream, the world red and shaking.
 * @param {Player} p @param {boolean} [force] even within 25 s of the last (tests)
 */
export function jumpscare(p, force = false) {
  if (!p.isValid) return false;
  const t = system.currentTick;
  if (!force && t - (scaredAt.get(p.id) ?? -1e9) < 500) return false;
  scaredAt.set(p.id, t);
  const head = p.getHeadLocation();
  const look = V.norm(V.flat(p.getViewDirection()));
  const front = V.add(p.location, V.scale(look, 1.6));
  const st = standNear(p.dimension, front.x, front.z, p.location.y);
  // its face level with theirs: it stands so (it is a quarter taller in the Rift: its eyes at ~4.6 blocks, bent to them)
  if (st && body.get() && body.isTrueForm()) {
    body.moveTo(st.loc, head);
    body.setState("stare");
    safe(() => p.teleport(p.location, { facingLocation: { x: st.loc.x, y: st.loc.y + 3.4, z: st.loc.z } }));
  }
  safe(() => p.playSound(SOUNDS.trueJumpscare, { volume: 1, pitch: rand(0.95, 1.05) }));
  const cam = S().camera;
  if (cam >= 1) {
    safe(() => p.camera.fade({ fadeColor: { red: 0.55, green: 0.02, blue: 0.03 }, fadeTime: { fadeInTime: 0.02, holdTime: cam >= 2 ? 0.12 : 0.05, fadeOutTime: 0.5 } }));
    safe(() => p.runCommand(`camerashake add @s ${cam >= 2 ? "0.9" : "0.45"} 0.6 positional`));
  }
  safe(() => p.onScreenDisplay.setTitle("§4§k|||||||", { subtitle: "§4§k||||||||||||", fadeInDuration: 0, stayDuration: 6, fadeOutDuration: 6 }));
  system.runTimeout(() => talk.react(p, "rift_true", 1), 30);
  const at = body.loc();
  emit("rift", { what: "jumpscare", player: p.name, faced: !!st, d: at ? Math.round(V.hdist(at, p.location) * 10) / 10 : -1 });
  return true;
}

// struck by it, in the Rift: in their face (the first blow of a charge, as a rule: at most once in 25 s)
world.afterEvents.entityHurt.subscribe((ev) => {
  const p = ev.hurtEntity;
  if (p.typeId !== "minecraft:player" || ev.damageSource.damagingEntity?.typeId !== OBSERVER_ID) return;
  if (safe(() => p.dimension.id, "") !== RIFT_ID) return;
  system.run(() => jumpscare(/** @type {Player} */ (p)));
});

/** @param {string} pid */
export function forget(pid) {
  scaredAt.delete(pid);
}
