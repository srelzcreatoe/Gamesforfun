// VORTHANAX'S EFFECTS: forked lightning, the void-beam entity, rift portals, the Throne's ambience.
// Everything is drawn with the vx_* particles (textures/particle/vorthanax_vfx.png, see build/gen_vx.py)
// and the vorthanax:void_beam entity (real geometry: an emissive core inside additive glow sleeves).
import { world, system, MolangVariableMap } from "@minecraft/server";
import {
  NS, RIFT, V, add, sub, mul, len, norm, dist, lerpV, clamp, rand, randInt, rotY, yawTo, safe, valid, particle, sound,
  groundBelow,
} from "./lib.js";
import { THRONE } from "./vx_data.js";

export { THRONE };
export const THRONE_C = V(THRONE.center[0] + 0.5, THRONE.floor_y + 1, THRONE.center[2] + 0.5);
/** is this spot at the Throne of Vorthanax (the Rift's boss arena)? */
export function atThrone(dim, loc, r = 90) {
  return !!dim && dim.id === RIFT && dist(loc, THRONE_C) < r;
}

/** a Molang map carrying a direction (v.dir) for the cone / gust particles */
export function dirVars(dir) {
  const m = new MolangVariableMap();
  m.setVector3("variable.dir", dir);
  return m;
}

// ---------------------------------------------------------------- stretched pieces
/** one stretched particle from a to b (v.dir / v.len / v.width); pieces overlap a touch so joints stay closed */
export function piece(dim, id, a, b, w = 1) {
  const d = sub(b, a);
  const L = len(d);
  if (L < 0.05) return;
  const m = new MolangVariableMap();
  m.setVector3("variable.dir", mul(d, 1 / L));
  m.setFloat("variable.len", L + Math.min(0.6, w * 0.3));
  m.setFloat("variable.width", w);
  particle(dim, id, lerpV(a, b, 0.5), m);
}

/** midpoint-displacement path: big kinks first, finer and finer ones after (how real bolts look) */
export function boltPath(a, b, rough = 0.2, minSeg = 1.2) {
  let pts = [a, b];
  let disp = dist(a, b) * rough;
  minSeg = Math.max(minSeg, dist(a, b) / 28);
  for (let pass = 0; pass < 6; pass++) {
    const next = [pts[0]];
    let split = false;
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      if (dist(p, q) > minSeg * 2) {
        const d = norm(sub(q, p));
        let r = V(rand(-1, 1), rand(-1, 1), rand(-1, 1));
        r = sub(r, mul(d, r.x * d.x + r.y * d.y + r.z * d.z));   // sideways only
        next.push(add(lerpV(p, q, rand(0.4, 0.6)), mul(r, disp)));
        split = true;
      }
      next.push(q);
    }
    pts = next;
    disp *= 0.5;
    if (!split) break;
  }
  return pts;
}

/** draw a path as a lightning bolt: a wide violet glow under a thin white-hot core, bright knots at the kinks */
export function drawBolt(dim, pts, w = 1, nodes = true) {
  for (let i = 0; i < pts.length - 1; i++) {
    piece(dim, `${NS}:vx_bolt_glow`, pts[i], pts[i + 1], w * 1.9);
    piece(dim, `${NS}:vx_bolt_core`, pts[i], pts[i + 1], w * 0.55);
    if (nodes && i % 3 === 1) particle(dim, `${NS}:vx_node`, pts[i]);
  }
}

/** a forked bolt from a to b; `re` re-strikes flicker along a fresh path over the next ticks */
export function bolt(dim, a, b, w = 1, branches = 2, rough = 0.2, re = 1) {
  const pts = boltPath(a, b, rough, Math.max(0.9, w * 1.1));
  drawBolt(dim, pts, w);
  const dir = norm(sub(b, a));
  const L = dist(a, b);
  for (let k = 0; k < branches && pts.length > 4; k++) {
    const p = pts[randInt(1, Math.floor(pts.length * 0.7))];
    const side = norm(V(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)));
    const end = add(p, mul(norm(add(mul(dir, 0.9), side)), L * rand(0.14, 0.3)));
    drawBolt(dim, boltPath(p, end, 0.26, 0.9), w * 0.5, false);
  }
  for (let k = 1; k <= re; k++) {
    system.runTimeout(() => drawBolt(dim, boltPath(a, b, rough * 0.8, Math.max(0.9, w * 1.1)), w * 0.75, false), k * 2);
  }
  return pts;
}

/** a crackling arc (head to head, crystal to hydra) - thinner, no branches */
export function arc(dim, a, b, w = 0.6) {
  const pts = boltPath(a, b, 0.18, 0.8);
  for (let i = 0; i < pts.length - 1; i++) {
    piece(dim, `${NS}:vx_arc`, pts[i], pts[i + 1], w * 1.6);
    piece(dim, `${NS}:vx_bolt_core`, pts[i], pts[i + 1], w * 0.35);
  }
}

/** small arcs that skitter over the ground out of a strike */
export function groundArcs(dim, at, n = 3, r = 4) {
  for (let i = 0; i < n; i++) {
    const end = add(at, rotY(V(0, 0, rand(r * 0.5, r)), rand(0, 360)));
    const g = groundBelow(dim, add(end, V(0, 2, 0)), 5);
    const pts = boltPath(add(at, V(0, 0.2, 0)), V(end.x, (g ? g.y : at.y) + 0.15, end.z), 0.25, 0.7);
    for (let k = 0; k < pts.length - 1; k++) piece(dim, `${NS}:vx_arc`, pts[k], pts[k + 1], 0.55);
  }
}

/** the layered hit: flash, glow, shock ring on the ground, sparks, pixel bits, debris, smoke, scorch */
export function impact(dim, at, big = false) {
  const up = add(at, V(0, 0.5, 0));
  particle(dim, `${NS}:${big ? "vx_flash_big" : "vx_flash"}`, add(at, V(0, 1.2, 0)));
  particle(dim, `${NS}:vx_glow_big`, add(at, V(0, 1, 0)));
  particle(dim, `${NS}:${big ? "vx_shock_big" : "vx_shock"}`, at);
  particle(dim, `${NS}:vx_sparks`, up);
  particle(dim, `${NS}:vx_pixels`, up);
  particle(dim, `${NS}:vx_debris_fall`, up);
  particle(dim, `${NS}:vx_smoke`, up);
  particle(dim, `${NS}:vx_scorch`, at);
  particle(dim, `${NS}:vx_embers`, up);
  if (big) particle(dim, `${NS}:vx_smoke_big`, up);
}

/** a full lightning strike out of the sky onto the ground at `at` (block top) */
export function skyStrike(dim, at, opts = {}) {
  const big = !!opts.big;
  const top = add(at, V(rand(-5, 5), rand(30, 38), rand(-5, 5)));
  bolt(dim, top, add(at, V(0, 0.1, 0)), big ? 1.5 : 1.15, big ? 4 : 3, 0.16, big ? 2 : 1);
  impact(dim, at, big);
  groundArcs(dim, at, big ? 5 : 3, big ? 6 : 4);
  system.runTimeout(() => particle(dim, `${NS}:vx_flash`, add(at, V(0, 0.8, 0))), 2);
  sound(dim, "vorthanax.vx_bolt", at, opts.vol ?? 6, rand(0.9, 1.1));
}

/** a void-crystal shard in flight (stretched along its velocity) */
export function shardFx(dim, pos, vel) {
  piece(dim, `${NS}:vx_shard`, sub(pos, mul(vel, 1.2)), pos, 0.6);
}
export function shatter(dim, at) {
  particle(dim, `${NS}:vx_shatter`, at);
  particle(dim, `${NS}:vx_beam_hit`, at);
  particle(dim, `${NS}:vx_pixels`, at);
  sound(dim, "vorthanax.vx_shatter", at, 4, rand(0.9, 1.2));
}

/** a rift portal hanging in the air; `t` = its age in ticks (keep calling it) */
export function portalFx(dim, at, t) {
  if (t % 5 === 0) {
    particle(dim, `${NS}:vx_portal_core`, at);
    particle(dim, `${NS}:vx_portal_ring`, at);
    particle(dim, `${NS}:vx_portal_swirl`, at);
  }
  if (t % 4 === 2) particle(dim, `${NS}:vx_embers`, at);
  if (t % 9 === 0) arc(dim, add(at, V(rand(-1.5, 1.5), rand(-2, 2), rand(-1.5, 1.5))),
    add(at, V(rand(-3, 3), rand(-3, 3), rand(-3, 3))), 0.35);
}

// ---------------------------------------------------------------- the void beam entity
const BEAM = `${NS}:void_beam`;
/** every beam alive, by entity id (anything else of that type is an orphan) */
const liveBeams = new Map();

export class VoidBeam {
  constructor(dim, ownerId) {
    this.dim = dim;
    this.owner = ownerId;
    this.e = undefined;
    this.yaw = 0;
    this.last = {};
    this.touched = system.currentTick;
  }
  ensure(at) {
    if (valid(this.e)) return this.e;
    this.e = safe(() => this.dim.spawnEntity(BEAM, at));
    this.last = {};
    if (this.e) {
      safe(() => this.e.addTag(`vtxo:${this.owner}`));
      liveBeams.set(this.e.id, this);
    }
    return this.e;
  }
  prop(k, v) {
    if (this.last[k] !== undefined && Math.abs(this.last[k] - v) < 0.02) return;
    this.last[k] = v;
    safe(() => this.e.setProperty(`${NS}:${k}`, v));
  }
  /** aim the beam from `from` to `to`; width scales the cross-section, charge the orb at the maw */
  set(from, to, width = 1, charge = 0) {
    const e = this.ensure(from);
    if (!e) return;
    this.touched = system.currentTick;
    const d = sub(to, from);
    const L = clamp(len(d), 0, 96);
    if (L > 0.05) this.yaw = yawTo(from, to);
    const pitch = L > 0.05 ? clamp((-Math.asin(clamp(d.y / L, -1, 1)) * 180) / Math.PI, -90, 90) : 0;
    safe(() => e.teleport(from, { rotation: { x: 0, y: this.yaw }, keepVelocity: false, checkForBlocks: false }));
    this.prop("len", L);
    this.prop("pitch", pitch);
    this.prop("width", clamp(width, 0, 4));
    this.prop("charge", clamp(charge, 0, 3));
  }
  remove() {
    if (this.e) liveBeams.delete(this.e.id);
    if (valid(this.e)) safe(() => this.e.remove());
    this.e = undefined;
  }
}

/** remove every beam a hydra owns (death, despawn) */
export function clearBeams(ownerId) {
  for (const b of [...liveBeams.values()]) if (b.owner === ownerId) b.remove();
}

/** beams nobody steers any more, and beam entities left over from before a reload */
function reapBeams() {
  const now = system.currentTick;
  for (const b of [...liveBeams.values()]) if (now - b.touched > 10) b.remove();
  for (const d of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end", RIFT]) {
    const dim = safe(() => world.getDimension(d));
    if (!dim) continue;
    for (const e of safe(() => dim.getEntities({ type: BEAM })) ?? []) if (!liveBeams.has(e.id)) safe(() => e.remove());
  }
}
export function beamCount() { return liveBeams.size; }

// ---------------------------------------------------------------- the Throne's ambience (void-fire braziers)
function throneAmbience() {
  const dim = safe(() => world.getDimension(RIFT));
  if (!dim) return;
  const near = safe(() => dim.getPlayers({ location: THRONE_C, maxDistance: 140 })) ?? [];
  if (near.length === 0) return;
  for (const b of THRONE.braziers) {
    const at = V(b[0], b[1], b[2]);
    particle(dim, `${NS}:vx_brazier`, at);
    particle(dim, `${NS}:vx_brazier_motes`, at);
  }
  for (const p of THRONE.pillars) particle(dim, `${NS}:vx_embers`, V(p[0] + 0.5, p[1] + 1.2, p[2] + 0.5));
}

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(() => { try { throneAmbience(); } catch (_) { } }, 20);
  system.runInterval(() => { try { reapBeams(); } catch (_) { } }, 10);
});
