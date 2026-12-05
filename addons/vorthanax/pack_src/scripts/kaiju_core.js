// KAIJU CORE - the shared engine of the script-driven kaiju bosses (Cinderwake, Skarnox).
// One boss module describes a kaiju with a definition object (its data table, attacks, intro, death,
// loot) and calls registerKaiju(def); this module runs the rest: movement over land and water,
// targeting (players, foreign kaiju and - with Kaiju Rivalry on - our other bosses), stage changes,
// per-body-part hitboxes, hazards, cinematics, the death scene and adoption after a reload.
// Stable Script API only (@minecraft/server 2.11.0).
import { world, system, EntityDamageCause, EasingType, InputPermissionCategory, HudVisibility, ItemStack } from "@minecraft/server";
import {
  NS, DIMS, OURS, SKIP_TYPES, V, add, sub, mul, len, hlen, norm, dist, hdist, lerpV, clamp, rand, randInt, wrapDeg,
  yawTo, dirFromYaw, localToWorld, rotY, safe, valid, particle, sound, groundBelow, difficultyMult, isTargetablePlayer,
  isKaiju, victims, centerOf, shake, wearingFullSet, titleAll, registerBosses, setActing, rivalTargets, rivalHurt,
  isOurBoss, rivalryOn,
} from "./lib.js";
import { inCinematic } from "./main.js";
import { inTitanCinematic } from "./titan.js";

export const P_MODE = `${NS}:mode`;
export const P_ACT = `${NS}:action`;
export const P_PHASE = `${NS}:phase`;
export const P_CHARGE = `${NS}:charge`;

/** @type {Map<string, any>} typeId -> definition */
const defs = new Map();
/** @type {Map<string, Kaiju>} */
export const kaijus = new Map();
export const hazards = [];
const cine = new Map();               // playerId -> owner of the scene that holds them
const activeDeaths = new Set();

export function registerKaiju(def) {
  def.NP = def.data.parts.length;
  def.AX = Object.fromEntries(def.data.anchors.map((n, i) => [n, def.NP + i]));
  def.PX = Object.fromEntries(def.data.parts.map((p, i) => [p.name, i]));
  def.MODE = def.data.modes;
  def.ACT = def.data.actions;
  defs.set(def.id, def);
}

// ---------------------------------------------------------------- terrain probes
/** top of the first solid (non-liquid) block below p, searching from p.y + up down to p.y - down */
export function solidAt(dim, p, up = 6, down = 40) {
  const hit = safe(() => dim.getBlockFromRay(V(p.x, p.y + up, p.z), V(0, -1, 0),
    { maxDistance: up + down, includeLiquidBlocks: false, includePassableBlocks: false }));
  return hit ? hit.block.location.y + 1 : undefined;
}
/** surface of the water column at p (undefined when there is no liquid above the solid ground) */
export function waterAt(dim, p, up = 6, down = 40) {
  const g = groundBelow(dim, V(p.x, p.y + up, p.z), up + down);
  return g && g.liquid ? g.y : undefined;
}
export function groundAt(dim, p, up = 6, down = 40) {
  const g = groundBelow(dim, V(p.x, p.y + up, p.z), up + down);
  return g ? g.y : undefined;
}
export function segDist(p, a, b) {
  const ab = sub(b, a);
  const L2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
  const t = L2 > 1e-6 ? clamp(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / L2, 0, 1) : 0;
  return dist(p, add(a, mul(ab, t)));
}

// ---------------------------------------------------------------- damage
function phaseMult(phase) { return phase >= 3 ? 1.3 : phase === 2 ? 1.15 : 1.0; }
/** damage from a kaiju (players in a cutscene are safe; our other bosses take rival damage) */
export function hurt(K, target, amount, cause = EntityDamageCause.entityAttack, fireSecs = 0) {
  if (!valid(target)) return false;
  if (K && valid(K.e) && target.id === K.e.id) return false;
  const player = target.typeId === "minecraft:player";
  if (player && inAnyCinematic(target)) return false;
  let dmg = amount * difficultyMult() * phaseMult(K ? K.phase : 1);
  if (!player && isOurBoss(target)) return rivalHurt(target, amount * phaseMult(K ? K.phase : 1), K ? K.e : undefined);
  if (!player) dmg *= isKaiju(target) ? 3.0 : 1.5;
  if (player && wearingFullSet(target)) dmg *= 0.85;
  const src = K && valid(K.e) ? { cause, damagingEntity: K.e } : { cause };
  const ok = !!safe(() => target.applyDamage(dmg, src));
  if (fireSecs > 0) safe(() => target.setOnFire(fireSecs, true));
  return ok;
}
export function knock(target, from, h = 1.2, v = 0.5) {
  if (isOurBoss(target)) return;
  const d = norm(V(target.location.x - from.x, 0, target.location.z - from.z));
  if (target.typeId === "minecraft:player") safe(() => target.applyKnockback({ x: d.x * h, z: d.z * h }, v));
  else safe(() => target.applyImpulse(V(d.x * h * 0.6, v * 0.6, d.z * h * 0.6)));
}

// ---------------------------------------------------------------- the kaiju
export class Kaiju {
  constructor(e, D) {
    this.e = e;
    this.D = D;
    this.id = e.id;
    this.dim = e.dimension;
    this.t = 0;
    this.state = "fight";
    this.mode = 0;
    this.action = 0;
    this.actT = 0;
    this.walkT = 0;
    this.yaw = safe(() => e.getRotation().y) ?? 0;
    this.vel = V(0, 0, 0);
    this.target = undefined;
    this.aggro = new Map();
    this.phase = clamp(safe(() => e.getProperty(P_PHASE)) ?? 1, 0, 3) || 1;
    const home = safe(() => e.getDynamicProperty("vtx:home"));
    this.home = home && typeof home === "object" ? home : e.location;
    this.parts = new Map();
    this.partLoc = new Map();
    this.anchors = null;
    this.attack = undefined;
    this.nextAttack = 60;
    this.recent = [];
    this.desired = { vel: V(0, 0, 0), face: undefined };
    this.lastPos = e.location;
    this.stuck = 0;
    this.detour = 0;
    this.detourDir = Math.random() < 0.5 ? 1 : -1;
    this.intro = undefined;
    this.transitionT = 0;
    this.nextPhase = 1;
    this.charge = 0;
    this.swimming = false;
    this.lastRoar = -9999;
    this.lastHurtSound = -99;
    this.mem = {};                       // free slot for the boss module
  }

  get pos() { return this.e.location; }
  get maxHp() { return this.D.maxHp; }
  get body() { return this.anchor(this.D.PX[this.D.bodyPart]); }

  setMode(m) {
    if (this.mode !== m) {
      this.mode = m;
      if (m === this.D.MODE.walk) this.walkT = 0;
      safe(() => this.e.setProperty(P_MODE, m));
    }
  }
  setAction(a) {
    this.action = a;
    this.actT = 0;
    safe(() => this.e.setProperty(P_ACT, a));
  }
  setPhase(p) {
    this.phase = p;
    safe(() => this.e.setProperty(P_PHASE, p));
    this.label();
  }
  setCharge(n) {
    n = clamp(Math.round(n), 0, 8);
    if (this.charge !== n && this.D.hasCharge) { this.charge = n; safe(() => this.e.setProperty(P_CHARGE, n)); }
  }
  label() {
    const D = this.D;
    const want = `${D.nameColor}§l${D.name}§r§7 - ${D.stageNames[clamp(this.phase, 1, 3)]}`;
    safe(() => { if (this.e.nameTag !== want) this.e.nameTag = want; });
    safe(() => { if (this.e.nameplateRenderDistance !== 0) this.e.nameplateRenderDistance = 0; });
  }
  hp() { return safe(() => this.e.getComponent("minecraft:health")?.currentValue) ?? this.D.maxHp; }

  /** world position of a baked anchor (hitbox centre or effect point) */
  anchor(idx) {
    const a = this.anchors;
    if (!a) return add(this.pos, V(0, 8, 0));
    return add(this.pos, localToWorld(a[idx], this.yaw));
  }
  at(name) { return this.anchor(this.D.AX[name]); }
  part(name) { return this.anchor(this.D.PX[name]); }
  /** every hitbox centre (rivals use these to find out whether an attack reaches this body) */
  points() {
    const out = [];
    for (let i = 0; i < this.D.NP; i++) out.push(this.anchor(i));
    return out;
  }
  /** horizontal facing of the head (follows the animated head sweep) */
  headDir() {
    const D = this.D;
    const h = this.anchor(D.PX[D.headPart]), s = this.anchor(D.PX[D.snoutPart]);
    const d = norm(V(s.x - h.x, 0, s.z - h.z));
    return len(d) > 0.1 ? d : dirFromYaw(this.yaw);
  }

  // ------------------------------------------------------------ main tick
  tick() {
    this.t++;
    this.actT++;
    this.dim = this.e.dimension;
    if (this.mode === this.D.MODE.walk || this.mode === this.D.MODE.swim) this.walkT++;
    this.updatePose();
    setActing(this.e);
    try {
      if (this.state === "intro") {
        this.D.tickIntro(this);
        this.updateParts();
        return;
      }
      if (this.state === "transition") {
        this.tickTransition();
        this.applyMotion();
        this.updateParts();
        return;
      }
      this.checkPhase();
      if (this.t % 10 === 0) this.pickTarget();
      this.think();
      this.applyMotion();
      this.footfalls();
      this.D.passive?.(this);
      this.updateParts();
      if (this.t % 20 === 0) this.label();
      if (this.pos.y < (safe(() => this.dim.heightRange.min) ?? -64) + 2) this.rescue();
    } finally {
      setActing(undefined);
    }
  }

  // ------------------------------------------------------------ targeting
  pickTarget() {
    const dim = this.dim;
    const here = this.body;
    let best, bestScore = -1;
    const cands = [];
    for (const p of safe(() => dim.getPlayers({ location: here, maxDistance: 120 })) ?? []) {
      if (isTargetablePlayer(p)) cands.push(p);
    }
    if (this.t % 40 === 0 || cands.length === 0) {
      for (const k of safe(() => dim.getEntities({ location: here, maxDistance: 100, excludeFamilies: OURS, excludeTypes: SKIP_TYPES })) ?? []) {
        if (k.typeId !== "minecraft:player" && (isKaiju(k) || (this.aggro.get(k.id) ?? 0) > 0)) cands.push(k);
      }
      for (const b of rivalTargets(this.e, 160)) cands.push(b.e);
    }
    for (const c of cands) {
      const d = dist(c.location, here);
      let s = 120 / (d + 12) + (this.aggro.get(c.id) ?? 0) * 0.6;
      if (this.target && c.id === this.target.id) s += 4;
      if (c.typeId !== "minecraft:player") s *= isKaiju(c) || isOurBoss(c) ? 1.1 : 0.4;
      if (s > bestScore) { bestScore = s; best = c; }
    }
    this.target = best;
    for (const [k, v] of this.aggro) {
      if (v < 0.5) this.aggro.delete(k);
      else this.aggro.set(k, v * 0.97);
    }
  }
  hasTarget() { return !!(this.target && valid(this.target)); }
  targetPos() { return this.hasTarget() ? this.target.location : this.home; }
  lead(ticks) {
    if (!this.hasTarget()) return this.home;
    const v = safe(() => this.target.getVelocity()) ?? V(0, 0, 0);
    return add(this.target.location, mul(V(v.x, 0, v.z), ticks));
  }
  angleTo(p) { return wrapDeg(yawTo(this.pos, p) - this.yaw); }
  /** target position in the kaiju's own frame: ahead (+ in front) and side (absolute) distances */
  frameOf(p) {
    const f = dirFromYaw(this.yaw);
    const rel = sub(p, this.pos);
    return { ahead: rel.x * f.x + rel.z * f.z, side: Math.abs(rel.x * f.z - rel.z * f.x) };
  }

  // ------------------------------------------------------------ stages
  checkPhase() {
    const f = this.hp() / this.D.maxHp;
    if (this.phase === 1 && f <= 0.66) this.beginTransition(2);
    else if (this.phase === 2 && f <= 0.33) this.beginTransition(3);
  }
  beginTransition(to) {
    this.endAttack(true);
    this.state = "transition";
    this.transitionT = 0;
    this.nextPhase = to;
    this.setMode(this.swimming ? this.D.MODE.swim ?? 0 : 0);
    this.setAction(this.D.ACT.roar);
    safe(() => this.e.triggerEvent(`${NS}:make_invulnerable`));
  }
  tickTransition() {
    const t = ++this.transitionT;
    this.desired = { vel: V(0, 0, 0), face: this.hasTarget() ? yawTo(this.pos, this.target.location) : undefined };
    if (t === 10) {
      this.setPhase(this.nextPhase);
      this.D.onStage?.(this, this.phase);
      const [title, subt] = this.D.stageTitles[this.phase];
      titleAll(this.dim, this.pos, 128, title, subt, 50);
      for (const v of victims(this.dim, this.pos, 20)) { knock(v, this.pos, 2.2, 0.7); hurt(this, v, 6, EntityDamageCause.magic); }
    }
    this.D.transitionTick?.(this, t);
    if (t >= 62) {
      this.state = "fight";
      this.setAction(0);
      this.nextAttack = 10;
      safe(() => this.e.triggerEvent(`${NS}:make_vulnerable`));
      const after = this.D.afterStage?.(this, this.phase);
      if (after) this.startAttack(after);
    }
  }

  // ------------------------------------------------------------ brain
  think() {
    if (this.attack) {
      const a = this.attack;
      a.t++;
      this.D.attacks[a.kind].tick(this, a);
      if (a.t >= a.len) this.endAttack();
      return;
    }
    const tp = this.targetPos();
    const d = hdist(this.pos, tp);
    const spd = this.D.speed[this.phase] * (this.swimming ? this.D.swimSpeedMult ?? 1 : 1);
    if (!this.hasTarget()) {
      this.desired = d > 14 ? { vel: this.steer(tp, spd * 0.8), face: undefined } : { vel: V(0, 0, 0), face: undefined };
      return;
    }
    if (--this.nextAttack <= 0) {
      const k = this.chooseAttack(d);
      if (k) { this.startAttack(k); return; }
      this.nextAttack = 10;
    }
    const want = d > this.D.closeIn ? this.steer(tp, spd) : V(0, 0, 0);
    this.desired = { vel: want, face: yawTo(this.pos, tp) };
  }
  chooseAttack(d) {
    const opts = [];
    const add_ = (k, w) => {
      if (w <= 0 || this.recent.slice(-1).includes(k)) return;
      if (this.swimming && !this.D.attacks[k].swimOk) return;
      opts.push([k, w]);
    };
    this.D.choose(this, d, add_);
    if (!opts.length) return this.D.fallback?.(this, d);
    let r = Math.random() * opts.reduce((s, o) => s + o[1], 0);
    for (const [k, w] of opts) { r -= w; if (r <= 0) return k; }
    return opts[0][0];
  }
  startAttack(kind) {
    const A = this.D.attacks[kind];
    this.attack = { kind, t: 0, len: A.len, hit: new Set() };
    this.setMode(this.swimming ? this.D.MODE.swim ?? 0 : 0);
    this.setAction(A.act);
    this.recent.push(kind);
    if (this.recent.length > 4) this.recent.shift();
    A.start?.(this, this.attack);
  }
  endAttack(silent = false) {
    if (this.attack) this.D.attacks[this.attack.kind].end?.(this, this.attack);
    this.attack = undefined;
    this.setCharge(0);
    if (!silent) this.setAction(0);
    const base = this.D.cooldown[this.phase] ?? [40, 64];
    this.nextAttack = randInt(base[0], base[1]);
  }

  // ------------------------------------------------------------ movement
  steer(to, speed) {
    const here = this.pos;
    let dir = norm(V(to.x - here.x, 0, to.z - here.z));
    if (len(dir) < 0.1) return V(0, 0, 0);
    if (this.detour > 0) { this.detour--; dir = norm(rotY(dir, 60 * this.detourDir)); }
    if (!this.canStep(dir)) {
      let found;
      for (const a of [35, -35, 70, -70, 110, -110]) {
        const d2 = norm(rotY(dir, a * this.detourDir));
        if (this.canStep(d2)) { found = d2; break; }
      }
      if (!found) return V(0, 0, 0);
      dir = found;
    }
    return mul(dir, speed);
  }
  /** is the ground ahead walkable (no cliff, no wall taller than its knees)? Deep water is fine for swimmers. */
  canStep(dir) {
    const here = this.pos;
    const D = this.D;
    // a swimmer floats swimDepth under the surface: it climbs out onto the shore from the waterline
    const baseY = this.swimming ? here.y + D.swimDepth : here.y;
    for (const k of D.probe ?? [4, 7]) {
      const p = add(here, mul(dir, k));
      const gy = solidAt(this.dim, p, 10 + (this.swimming ? D.swimDepth : 0), 40);
      const wy = waterAt(this.dim, p, 10 + (this.swimming ? D.swimDepth : 0), 40);
      // deep enough to swim there: fine (the body floats over whatever is down there)
      if (D.swims && wy !== undefined && (gy === undefined || wy - gy > D.swimDepth)) continue;
      // otherwise it walks there: the ground (or the seabed under shallow water) must be in reach
      if (gy === undefined) return false;
      if (gy - baseY > D.stepUp) return false;
      if (baseY - gy > D.stepDown) return false;
    }
    if (D.leash && hdist(add(here, mul(dir, 6)), this.home) > D.leash && hdist(here, this.home) < hdist(add(here, mul(dir, 6)), this.home)) return false;
    return true;
  }
  applyMotion() {
    const e = this.e;
    const dim = this.dim;
    const here = this.pos;
    const D = this.D;
    const want = this.desired;
    // an attack that moves the body itself (Pyrathrax burrowing through the ground) holds it in place here
    if (this.attack?.hold) { safe(() => e.clearVelocity()); this.vel = V(0, 0, 0); this.lastPos = here; return; }
    const h = V(want.vel.x, 0, want.vel.z);
    const moving = hlen(h) > 0.03;
    // terrain following: stand on the highest ground under the body; swimmers float in deep water
    // (with footprintSpread each footprint row is sampled on a 3x3 patch - left / centre / right, and a little
    //  behind / on / ahead of the row - and the middle value kept, so neither a lone post nor a thin wall or
    //  gate crossing its path can hoist the whole body up onto it)
    const fwd = dirFromYaw(this.yaw);
    const side = V(fwd.z, 0, -fwd.x);
    const spread = D.footprintSpread ?? 0;
    let gy, wy;
    for (const k of D.footprint ?? [0, 3.5, 7]) {
      const p = add(here, mul(fwd, k));
      let g;
      if (spread > 0) {
        const s9 = [];
        for (const f of [-1.5, 0, 1.5]) for (const s of [-spread, 0, spread]) {
          const v = solidAt(dim, add(p, add(mul(fwd, f), mul(side, s))), 7, 40);
          if (v !== undefined) s9.push(v);
        }
        s9.sort((a, b) => a - b);
        g = s9.length >= 5 ? s9[(s9.length - 1) >> 1] : s9.length ? s9[0] : undefined;
      } else g = solidAt(dim, p, 7, 40);
      if (g !== undefined && (gy === undefined || g > gy)) gy = g;
      if (D.swims) {
        const w = waterAt(dim, p, 7, 40);
        if (w !== undefined && (wy === undefined || w > wy)) wy = w;
      }
    }
    let goalY = gy;
    const wasSwimming = this.swimming;
    if (D.swims && wy !== undefined && (gy === undefined || wy - gy > D.swimDepth)) {
      this.swimming = true;
      goalY = wy - D.swimDepth;
    } else this.swimming = false;
    if (wasSwimming !== this.swimming) D.onSwim?.(this, this.swimming);
    let vy;
    if (goalY === undefined) vy = Math.max(-1.6, this.vel.y - 0.08);
    else vy = clamp((goalY - here.y) * 0.35, -0.9, 0.5);
    if (moving && hdist(here, this.lastPos) < 0.03) this.stuck++;
    else this.stuck = Math.max(0, this.stuck - 1);
    if (this.stuck > 30) { this.stuck = 0; this.detour = 40; this.detourDir *= -1; }
    const v = V(h.x, vy, h.z);
    this.vel = V(this.vel.x + (v.x - this.vel.x) * 0.2, vy, this.vel.z + (v.z - this.vel.z) * 0.2);
    safe(() => { e.clearVelocity(); e.applyImpulse(this.vel); });
    let face = want.face;
    if (face === undefined && hlen(this.vel) > 0.05) face = yawTo(V(0, 0, 0), this.vel);
    if (face !== undefined) {
      const maxTurn = this.attack ? (D.attacks[this.attack.kind].turn ?? 0.8) : moving ? D.turn ?? 2.4 : (D.turn ?? 2.4) * 0.8;
      this.yaw = wrapDeg(this.yaw + clamp(wrapDeg(face - this.yaw), -maxTurn, maxTurn));
    }
    safe(() => e.setRotation({ x: 0, y: this.yaw }));
    if (!this.attack && this.state === "fight") {
      const MODE = D.MODE;
      if (this.swimming && MODE.swim !== undefined) this.setMode(MODE.swim);
      else if (hlen(this.vel) > 0.06) this.setMode(MODE.walk);
      else if (hlen(this.vel) < 0.03) this.setMode(MODE.idle);
    }
    this.lastPos = here;
  }
  /** every foot that lands shakes the ground and crushes whatever is under it */
  footfalls() {
    const D = this.D;
    if (this.mode !== D.MODE.walk) return;
    const limb = D.footfalls[this.walkT % D.walkCycle];
    if (!limb) return;
    const p = this.at(limb);
    shake(this.dim, p, 30, 0.12 + this.phase * 0.04, 0.4);
    for (const v of victims(this.dim, p, D.stompRadius ?? 3.2)) {
      if (this.attack?.hit?.has(v.id)) continue;
      if (hurt(this, v, D.stompDamage ?? 8)) knock(v, p, 1.0, 0.45);
    }
    D.onFootfall?.(this, p, limb);
  }
  rescue() {
    const back = V(this.home.x, this.home.y + 2, this.home.z);
    safe(() => this.e.teleport(back, { dimension: this.dim, keepVelocity: false }));
    this.vel = V(0, 0, 0);
  }

  // ------------------------------------------------------------ pose & hitboxes
  updatePose() {
    const P = this.D.data.poses;
    const key = this.action ? `0:${this.action}` : `${this.mode}:0`;
    const tab = P[key] ?? P["0:0"];
    const frame = tab[Math.min(tab.length - 1, Math.floor(this.actT / 2))];
    if (!this.anchors) { this.anchors = frame.map((p) => p.slice()); return; }
    const k = this.action ? 0.5 : 0.25;
    for (let i = 0; i < frame.length; i++) {
      const a = this.anchors[i], b = frame[i];
      a[0] += (b[0] - a[0]) * k; a[1] += (b[1] - a[1]) * k; a[2] += (b[2] - a[2]) * k;
    }
  }
  updateParts() {
    if (this.state === "dead") return;
    const dim = this.dim;
    const D = this.D;
    const ownerTag = `vtxo:${this.id}`;
    for (let i = 0; i < D.NP; i++) {
      const def = D.data.parts[i];
      let part = this.parts.get(def.name);
      const c = this.anchor(i);
      const loc = V(c.x, c.y - def.h / 2, c.z);
      if (!valid(part)) {
        if (this.t % 20 !== i % 20) continue;
        part = safe(() => dim.spawnEntity(D.part, loc));
        if (!part) continue;
        safe(() => part.addTag(ownerTag));
        safe(() => part.addTag(`vtxn:${def.name}`));
        safe(() => part.triggerEvent(`${NS}:ksize_${def.cls}`));
        safe(() => part.addEffect("invisibility", 20000000, { amplifier: 0, showParticles: false }));
        this.parts.set(def.name, part);
        this.partLoc.delete(def.name);
      }
      const last = this.partLoc.get(def.name);
      if (last && Math.abs(last.x - loc.x) + Math.abs(last.y - loc.y) + Math.abs(last.z - loc.z) < 0.04) continue;
      safe(() => part.teleport(loc, { dimension: dim, keepVelocity: false, checkForBlocks: false }));
      this.partLoc.set(def.name, loc);
    }
  }
  removeParts() {
    for (const p of this.parts.values()) if (valid(p)) safe(() => p.remove());
    this.parts.clear();
    this.partLoc.clear();
    for (const d of DIMS) {
      for (const p of safe(() => world.getDimension(d).getEntities({ type: this.D.part, tags: [`vtxo:${this.id}`] })) ?? []) safe(() => p.remove());
    }
  }
}

// ---------------------------------------------------------------- hazards
/** add a hazard: { K, dim, t: 0, tick(h) -> true when finished } (kinds below build the common ones) */
export function addHazard(h) {
  h.t = 0;
  hazards.push(h);
  if (hazards.length > 200) hazards.splice(0, hazards.length - 200);
  return h;
}
/** a shockwave ring rolling out along the ground; jump it */
export function ringHazard(K, at, r0, max, dmg, fx, hit = new Set()) {
  return addHazard({ K, dim: K.dim, at, r: r0, max, hit, tick(h) {
    h.r += 1.0;
    if (h.t % 2 === 0) {
      for (let k = 0; k < 14; k++) {
        const p = add(h.at, rotY(V(0, 0, h.r), (k / 14) * 360 + h.t * 7));
        const gy = groundAt(h.dim, p, 4, 8);
        if (gy !== undefined) particle(h.dim, fx.dust, V(p.x, gy + 0.2, p.z));
      }
      particle(h.dim, fx.ring, V(h.at.x, h.at.y + 0.3, h.at.z));
    }
    for (const v of victims(h.dim, h.at, h.r + 2)) {
      if (h.hit.has(v.id)) continue;
      const d = hdist(v.location, h.at);
      if (Math.abs(d - h.r) > 1.4 || Math.abs(v.location.y - h.at.y) > 3) continue;
      if (v.typeId === "minecraft:player" && !safe(() => v.isOnGround)) continue;
      h.hit.add(v.id);
      hurt(h.K, v, dmg);
      knock(v, h.at, 1.4, 0.8);
    }
    return h.r >= h.max;
  } });
}
/** a telegraphed column (geyser) that erupts after `warn` ticks and blasts upward for `life` ticks */
export function geyserHazard(K, at, fx, dmg, warn = 16, life = 30, cause = EntityDamageCause.entityAttack) {
  return addHazard({ K, dim: K.dim, at, hit: new Map(), tick(h) {
    const dim = h.dim;
    if (h.t < warn) {
      if (h.t % 4 === 1) particle(dim, fx.warn, V(h.at.x, h.at.y + 0.1, h.at.z));
      if (h.t === 1 && fx.warnSound) sound(dim, fx.warnSound, h.at, 2, 0.8);
      return false;
    }
    if (h.t === warn) { if (fx.sound) sound(dim, fx.sound, h.at, 6, rand(0.85, 1.1)); if (fx.burst) particle(dim, fx.burst, add(h.at, V(0, 1, 0))); }
    if (h.t % 3 === 0) particle(dim, fx.column, V(h.at.x, h.at.y + 0.2, h.at.z));
    if (fx.core && h.t % 5 === 0) particle(dim, fx.core, V(h.at.x, h.at.y + 0.4, h.at.z));
    for (const v of victims(dim, add(h.at, V(0, 4, 0)), 6.5)) {
      if (hdist(v.location, h.at) > 2.4 || v.location.y < h.at.y - 1 || v.location.y > h.at.y + 11) continue;
      const last = h.hit.get(v.id) ?? -99;
      if (h.t - last < 10) continue;
      h.hit.set(v.id, h.t);
      hurt(h.K, v, dmg, cause);
      if (v.typeId === "minecraft:player") safe(() => v.applyKnockback({ x: rand(-0.3, 0.3), z: rand(-0.3, 0.3) }, 1.1));
      else if (!isOurBoss(v)) safe(() => v.applyImpulse(V(0, 0.9, 0)));
    }
    return h.t >= warn + life;
  } });
}
/** a lingering damage patch on the ground (purely a hazard - no blocks are placed) */
export function poolHazard(K, at, fx, dmg, life, cause = EntityDamageCause.entityAttack, effect) {
  return addHazard({ K, dim: K.dim, at, tick(h) {
    if (h.t % 6 === 1) particle(h.dim, fx, V(h.at.x, h.at.y + 0.1, h.at.z));
    if (h.t % 10 === 0) {
      for (const v of victims(h.dim, h.at, 3)) {
        if (Math.abs(v.location.y - h.at.y) >= 2) continue;
        hurt(h.K, v, dmg, cause);
        if (effect) safe(() => v.addEffect(effect[0], effect[1], { amplifier: effect[2] ?? 0 }));
      }
    }
    return h.t >= life;
  } });
}
function tickHazards() {
  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i];
    h.t++;
    let done = false;
    if (h.K && valid(h.K.e)) setActing(h.K.e);
    try { done = !!h.tick(h); } catch (_) { done = true; }
    setActing(undefined);
    if (done) hazards.splice(i, 1);
  }
}

// ---------------------------------------------------------------- cinematics
export function inAnyCinematic(p) {
  return cine.has(p.id) || !!safe(() => inCinematic(p)) || !!safe(() => inTitanCinematic(p));
}
export function inKaijuCinematic(p) { return cine.has(p.id); }
export function cinePlayers(dim, center, r = 90) {
  return (safe(() => dim.getPlayers({ location: center, maxDistance: r })) ?? []).filter((p) => valid(p) && !inAnyCinematic(p));
}
export function lockPlayer(p, owner) {
  cine.set(p.id, owner);
  safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, false));
  safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, false));
  safe(() => p.onScreenDisplay.setHudVisibility(HudVisibility.Hide));
}
export function releasePlayer(p, fade = true) {
  cine.delete(p.id);
  if (fade) safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.25, holdTime: 0.15, fadeOutTime: 0.6 }, fadeColor: { red: 0, green: 0, blue: 0 } }));
  system.runTimeout(() => {
    if (!valid(p)) return;
    safe(() => p.camera.clear());
    safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, true));
    safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, true));
    safe(() => p.onScreenDisplay.setHudVisibility(HudVisibility.Reset));
  }, fade ? 6 : 0);
}
export function releaseAll(players, owner) {
  for (const p of players) if (valid(p) && cine.get(p.id) === owner) releasePlayer(p);
}
export function cam(players, pos, look, ease = 0, type = EasingType.InOutSine) {
  for (const p of players) {
    if (!valid(p) || !cine.has(p.id)) continue;
    const opts = { location: pos, facingLocation: look };
    if (ease > 0) opts.easeOptions = { easeTime: ease, easeType: type };
    safe(() => p.camera.setCamera("minecraft:free", opts));
  }
}
export function skipCheck(players, owner, t, after = 10) {
  for (const p of players) {
    if (valid(p) && cine.get(p.id) === owner && t > after && p.isSneaking) releasePlayer(p);
  }
}
export const easeInOut = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

// ---------------------------------------------------------------- intro / death plumbing
/** put a kaiju into its entrance: the boss module's tickIntro(K) runs until it calls finishIntro(K) */
export function beginIntro(K, info) {
  K.state = "intro";
  K.intro = Object.assign({ t: 0 }, info);
  K.home = info.L;
  safe(() => K.e.setDynamicProperty("vtx:home", info.L));
  safe(() => K.e.triggerEvent(`${NS}:make_invulnerable`));
  K.setPhase(0);
  K.setMode(0);
  K.anchors = null;
}
export function finishIntro(K) {
  if (K.intro) releaseAll(K.intro.players, K.intro.owner);
  K.intro = undefined;
  K.state = "fight";
  K.setPhase(1);
  K.setAction(0);
  K.nextAttack = 30;
  K.vel = V(0, 0, 0);
  safe(() => K.e.setDynamicProperty("vtx:init", true));
  safe(() => K.e.triggerEvent(`${NS}:make_vulnerable`));
}
/** spawn egg / summon command / a reload in the middle of the entrance: the boss module decides where */
function introForExisting(K) {
  const e = K.e;
  const dim = e.dimension;
  const home = safe(() => e.getDynamicProperty("vtx:home"));
  let L;
  if (home && typeof home === "object" && safe(() => e.hasTag("vtx_rise"))) L = home;
  else {
    const gy = solidAt(dim, e.location, 3, 80);
    L = V(e.location.x, gy ?? e.location.y, e.location.z);
  }
  const all = cinePlayers(dim, L, 90);
  const near = all.slice().sort((a, b) => dist(a.location, L) - dist(b.location, L))[0];
  const F = near ? norm(V(near.location.x - L.x, 0, near.location.z - L.z)) : V(0, 0, 1);
  const fwd = len(F) > 0.1 ? F : V(0, 0, 1);
  const owner = `kaiju_intro:${e.id}`;
  for (const p of all) lockPlayer(p, owner);
  safe(() => e.addTag("vtx_rise"));
  K.D.startIntro(K, L, fwd, all, owner);
}

function onKaijuDeath(dead) {
  const K = kaijus.get(dead.id);
  const D = K ? K.D : defs.get(safe(() => dead.typeId));
  if (!D) return;
  const dim = safe(() => dead.dimension);
  const loc = safe(() => dead.location);
  const yaw = K ? K.yaw : safe(() => dead.getRotation().y) ?? 0;
  if (K) {
    if (K.intro) releaseAll(K.intro.players, K.intro.owner);
    K.state = "dead";
    K.removeParts();
    kaijus.delete(dead.id);
    for (let i = hazards.length - 1; i >= 0; i--) if (hazards[i].K === K) hazards.splice(i, 1);
    D.onDeath?.(K);
  }
  if (!loc || !dim) return;
  const corpse = safe(() => dim.spawnEntity(D.corpse, loc));
  if (!corpse) { D.dropLoot(dim, loc); return; }
  safe(() => corpse.setRotation({ x: 0, y: yaw }));
  runDeath(D, corpse, dim, yaw, 0);
}

/** the death scene: the boss module's deathTick(ctx) runs every tick on the corpse until it returns true */
function runDeath(D, corpse, dim, yaw, startT) {
  activeDeaths.add(corpse.id);
  const players = cinePlayers(dim, corpse.location, 90);
  const owner = `kaiju_death:${corpse.id}`;
  for (const p of players) lockPlayer(p, owner);
  const fwd = dirFromYaw(yaw);
  const ctx = { t: startT, corpse, dim, yaw, fwd, players, owner, vy: 0, mem: {} };
  const D2 = D.data.death;
  const id = system.runInterval(() => {
    ctx.t++;
    try {
      if (!valid(corpse)) { system.clearRun(id); activeDeaths.delete(corpse.id); releaseAll(players, owner); return; }
      const c = corpse.location;
      ctx.c = c;
      skipCheck(players, owner, ctx.t, 10);
      if (D.deathFalls !== false) {
        const g = solidAt(dim, add(c, V(0, 1, 0)), 0, 320);
        if (g !== undefined && c.y > g + 0.05) {
          ctx.vy = Math.min(ctx.vy + 0.08, 1.4);
          safe(() => corpse.teleport(V(c.x, Math.max(g, c.y - ctx.vy), c.z), { rotation: { x: 0, y: yaw } }));
        }
      }
      const frame = D2[Math.min(D2.length - 1, Math.floor(ctx.t / 10))];
      ctx.pt = (name) => add(c, localToWorld(frame[D.AX[name] ?? D.PX[name]], yaw));
      ctx.orbit = (deg, r, hgt) => add(add(c, rotY(mul(fwd, r), deg)), V(0, hgt, 0));
      if (D.deathTick(ctx)) {
        releaseAll(players, owner);
        activeDeaths.delete(corpse.id);
        system.clearRun(id);
      }
    } catch (err) {
      system.clearRun(id);
      activeDeaths.delete(corpse.id);
      releaseAll(players, owner);
    }
  }, 1);
}

/** a fountain of XP sprayed out over a few seconds in <= 12,000 XP chunks, plus item drops */
export function lootFountain(dim, at, items, xpTotal, fountainFx) {
  if (!groundBelow(dim, add(at, V(0, 3, 0)), 320)) {
    const near = (safe(() => dim.getPlayers({ location: at, maxDistance: 160 })) ?? []).sort((a, b) => dist(a.location, at) - dist(b.location, at))[0];
    if (near) at = near.location;
  }
  const loc = add(at, V(0, 2, 0));
  for (const it of items) if (it) safe(() => dim.spawnItem(it, add(loc, V(rand(-1.5, 1.5), 0, rand(-1.5, 1.5)))));
  for (let i = 0; i < 6; i++) particle(dim, `${NS}:summon_pillar`, at);
  const orbs = 50;
  const amt = Math.min(12000, Math.round(xpTotal / orbs));
  let n = 0;
  const id = system.runInterval(() => {
    try {
      for (let k = 0; k < 2 && n < orbs; k++, n++) {
        safe(() => dim.spawnXp(add(loc, V(rand(-4, 4), rand(0, 3), rand(-4, 4))), amt));
        if (n % 4 === 0) particle(dim, fountainFx ?? `${NS}:xp_fountain`, loc);
      }
      if (n >= orbs) system.clearRun(id);
    } catch (_) { system.clearRun(id); }
  }, 1);
}
/** an ItemStack with enchantments (silently skips ones the item can't take) */
export function enchanted(id, amount, enchants = [], name) {
  const it = safe(() => new ItemStack(id, amount));
  if (!it) return undefined;
  const ench = safe(() => it.getComponent("minecraft:enchantable"));
  for (const [type, level] of enchants) safe(() => ench?.addEnchantment({ type: /** @type {any} */ (type), level }));
  if (name) safe(() => { it.nameTag = name; });
  return it;
}

// ---------------------------------------------------------------- adoption / discovery
export function adopt(e) {
  if (!valid(e)) return undefined;
  let K = kaijus.get(e.id);
  if (K) return K;
  const D = defs.get(e.typeId);
  if (!D) return undefined;
  K = new Kaiju(e, D);
  kaijus.set(e.id, K);
  K.label();
  if (safe(() => e.getDynamicProperty("vtx:init"))) {
    if (K.phase < 1) K.setPhase(1);
    safe(() => e.triggerEvent(`${NS}:make_vulnerable`));
    K.setAction(0);
    K.setMode(0);
    K.setCharge(0);
  }
  return K;
}
function scan() {
  for (const d of DIMS) {
    const dim = safe(() => world.getDimension(d));
    if (!dim) continue;
    for (const D of defs.values()) {
      for (const e of safe(() => dim.getEntities({ type: D.id })) ?? []) {
        if (kaijus.has(e.id)) continue;
        const K = adopt(e);
        if (K && !safe(() => e.getDynamicProperty("vtx:init")) && K.state !== "intro") introForExisting(K);
      }
      for (const p of safe(() => dim.getEntities({ type: D.part })) ?? []) {
        const tags = safe(() => p.getTags()) ?? [];
        const tag = tags.find((x) => x.startsWith("vtxo:"));
        const nm = tags.find((x) => x.startsWith("vtxn:"));
        const owner = tag ? kaijus.get(tag.slice(5)) : undefined;
        if (!owner || !nm || owner.state === "dead") { safe(() => p.remove()); continue; }
        const name = nm.slice(5);
        const cur = owner.parts.get(name);
        if (!valid(cur)) owner.parts.set(name, p);
        else if (cur.id !== p.id) safe(() => p.remove());
      }
      for (const c of safe(() => dim.getEntities({ type: D.corpse })) ?? []) {
        if (!activeDeaths.has(c.id)) runDeath(D, c, dim, safe(() => c.getRotation().y) ?? 0, D.deathResumeAt ?? 140);
      }
    }
  }
}

// ---------------------------------------------------------------- shared with other modules
/** a living kaiju within r blocks (other bosses use this to avoid stacking fights) */
export function kaijuNear(dim, loc, r, exceptId) {
  for (const K of kaijus.values()) {
    if (K.id !== exceptId && valid(K.e) && K.state !== "dead" && K.dim.id === dim.id && dist(K.pos, loc) < r) return K;
  }
  return undefined;
}
/** may a new boss be summoned here? (always, while Kaiju Rivalry is on) */
export function summonBlocked(dim, loc, r, exceptId) {
  if (rivalryOn()) return undefined;
  return kaijuNear(dim, loc, r, exceptId);
}
registerBosses(() => [...kaijus.values()].filter((K) => K.state === "fight" || K.state === "transition").map((K) => ({
  e: K.e, name: K.D.name, points: () => K.points(),
  onRivalHit: (attacker, dmg) => {
    K.aggro.set(attacker.id, (K.aggro.get(attacker.id) ?? 0) + dmg * 2);
    if (!K.target || K.target.typeId === "minecraft:player" && dist(K.target.location, K.pos) > 40) K.target = attacker;
  },
})));

// ---------------------------------------------------------------- events
function subscribeEvents() {
  const bossIds = [...defs.keys()];
  const partIds = [...defs.values()].map((D) => D.part);
  world.afterEvents.entitySpawn.subscribe((ev) => {
    const e = ev.entity;
    if (!valid(e) || !defs.has(e.typeId)) return;
    system.runTimeout(() => {
      if (!valid(e) || kaijus.has(e.id)) return;
      const K = adopt(e);
      if (K && !safe(() => e.hasTag("vtx_rise")) && !safe(() => e.getDynamicProperty("vtx:init"))) introForExisting(K);
    }, 2);
  });
  world.afterEvents.entityHurt.subscribe((ev) => {
    const e = ev.hurtEntity;
    if (!valid(e)) return;
    const src = ev.damageSource;
    const by = src.damagingEntity && valid(src.damagingEntity) ? src.damagingEntity : undefined;
    if (partIds.includes(e.typeId)) {
      safe(() => e.getComponent("minecraft:health")?.resetToMaxValue());
      const tags = safe(() => e.getTags()) ?? [];
      const tag = tags.find((x) => x.startsWith("vtxo:"));
      const K = tag ? kaijus.get(tag.slice(5)) : undefined;
      if (!K || K.state !== "fight" || !valid(K.e)) return;
      if (by && by.id === K.e.id) return;
      const nm = tags.find((x) => x.startsWith("vtxn:"));
      const def = K.D.data.parts.find((p) => `vtxn:${p.name}` === nm);
      const mult = def ? def.mult : 1;
      safe(() => K.e.applyDamage(ev.damage * mult, by ? { cause: src.cause, damagingEntity: by } : { cause: src.cause }));
      K.D.onPartHit?.(K, def, e, by);
      return;
    }
    if (bossIds.includes(e.typeId)) {
      const K = kaijus.get(e.id);
      if (!K) return;
      if (K.t - K.lastHurtSound > 30) { K.lastHurtSound = K.t; sound(K.dim, K.D.sounds.hurt, K.at("mouth"), 6, rand(0.85, 1.05)); }
      if (!by) return;
      K.aggro.set(by.id, (K.aggro.get(by.id) ?? 0) + ev.damage);
      if (by.typeId !== "minecraft:player") {
        // kaiju-grade hide: shrugs off half of what other monsters deal
        const hc = safe(() => e.getComponent("minecraft:health"));
        if (hc && hc.currentValue > 0) safe(() => hc.setCurrentValue(Math.min(K.D.maxHp, hc.currentValue + ev.damage * 0.5)));
        if (!K.target || (K.target.typeId === "minecraft:player" && dist(K.target.location, K.pos) > 40)) K.target = by;
      }
    }
  }, { entityTypes: [...partIds, ...bossIds] });
  world.afterEvents.entityDie.subscribe((ev) => {
    if (defs.has(ev.deadEntity.typeId)) onKaijuDeath(ev.deadEntity);
  }, { entityTypes: bossIds });
  world.afterEvents.playerSpawn.subscribe((ev) => {
    if (!ev.initialSpawn) return;
    const p = ev.player;
    cine.delete(p.id);
    system.runTimeout(() => {
      if (!valid(p) || inAnyCinematic(p)) return;
      safe(() => p.camera.clear());
      safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, true));
      safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, true));
      safe(() => p.onScreenDisplay.setHudVisibility(HudVisibility.Reset));
    }, 26);
  });
}

function kaijuTick() {
  for (const [id, K] of kaijus) {
    if (!valid(K.e)) {
      if (K.intro) releaseAll(K.intro.players, K.intro.owner);
      K.removeParts();
      kaijus.delete(id);
      continue;
    }
    try { K.tick(); } catch (err) {
      if (system.currentTick % 200 === 0) console.warn(`[Vorthanax] kaiju tick error (${K.D.name}): ${err}`);
    }
  }
  for (const D of defs.values()) { try { D.globalTick?.(); } catch (_) { } }
  try { tickHazards(); } catch (_) { hazards.length = 0; }
}

world.afterEvents.worldLoad.subscribe(() => {
  subscribeEvents();
  system.runInterval(kaijuTick, 1);
  system.runInterval(() => { try { scan(); } catch (_) { } }, 40);
  system.runTimeout(() => { try { scan(); } catch (_) { } }, 9);
});
