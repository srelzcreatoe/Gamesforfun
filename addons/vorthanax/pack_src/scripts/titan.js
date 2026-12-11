// GORGAUTH, THE CINDER COLOSSUS - the titan of the Ember Abyss.
// A knuckle-walking basalt colossus: AI, attacks, per-limb hitboxes, the rise-from-the-pit
// entrance and the core-detonation death scene. Stable Script API only (@minecraft/server 2.11.0).
import {
  world,
  system,
  ItemStack,
  EntityDamageCause,
  EasingType,
  InputPermissionCategory,
  HudVisibility,
  Difficulty,
} from "@minecraft/server";
import {
  NS, ABYSS, DIMS, SITES, OURS, SKIP_TYPES, V, add, sub, mul, len, hlen, norm, dist, hdist, lerpV, clamp, rand, randInt,
  wrapDeg, yawTo, dirFromYaw, localToWorld, rotY, safe, valid, particle, sound, beam, zigzag, groundBelow, rayDist,
  difficultyMult, isTargetablePlayer, isKaiju, victims, centerOf, shake, wearingFullSet, consumeHeld, titleAll,
  registerBosses, setActing, rivalTargets, rivalHurt, isOurBoss, rivalryOn,
} from "./lib.js";
import { TITAN_PARTS, TITAN_ANCHORS, TITAN_POSES, TITAN_DEATH } from "./titan_pose_data.js";
import { dropHatchEgg } from "./pet.js";
import { bossNear, inCinematic } from "./main.js";

// ---------------------------------------------------------------- constants
const TITAN = `${NS}:titan`;
const TPART = `${NS}:titan_part`;
const CORPSE = `${NS}:titan_corpse`;
const CORE_ITEM = `${NS}:titan_core`;
const HEART = `${NS}:ember_heart`;
const P_MODE = `${NS}:mode`;
const P_ACT = `${NS}:action`;
const P_PHASE = `${NS}:phase`;
const P_ROCK = `${NS}:rock`;
const MODE = { IDLE: 0, WALK: 1 };
const ACT = { NONE: 0, ROAR: 1, POUND: 2, BREATH: 3, THROW: 4, SWEEP: 5, ERUPTION: 6, RISE: 7 };
const MAX_HP = 3200;
const XP_TOTAL = 100000;          // ~8x the Ender Dragon
const NAME = "Gorgauth";
const STAGE_NAMES = ["", "§6The Cinder Colossus", "§6Stage II", "§cStage III"];
const SPEED = [0.17, 0.17, 0.2, 0.235];   // blocks / tick by stage (matches the knuckle-walk stride)
const WALK_CYCLE = 48;            // ticks per walk loop (2.4 s)
/** touchdown ticks of the walk loop -> anchor that lands (fore-left, hind-left, fore-right, hind-right) */
const FOOTFALLS = { 0: "fist_l", 12: "foot_l", 24: "fist_r", 36: "foot_r" };
const NP = TITAN_PARTS.length;
const AX = Object.fromEntries(TITAN_ANCHORS.map((n, i) => [n, NP + i]));   // effect anchors
const PX = Object.fromEntries(TITAN_PARTS.map((p, i) => [p.name, i]));     // hitbox anchors

// ---------------------------------------------------------------- registries
/** @type {Map<string, Titan>} */
const titans = new Map();
const projectiles = [];
const hazards = [];
const cine = new Map();             // playerId -> owner of the scene that holds them
const activeDeaths = new Set();

// ---------------------------------------------------------------- damage
function phaseMult(phase) { return phase >= 3 ? 1.3 : phase === 2 ? 1.15 : 1.0; }
function hurt(T, target, amount, cause = EntityDamageCause.entityAttack, fireSecs = 0) {
  if (!valid(target)) return false;
  const player = target.typeId === "minecraft:player";
  if (player && (cine.has(target.id) || safe(() => inCinematic(target)))) return false;
  if (!player && isOurBoss(target)) {   // Kaiju Rivalry: another of our bosses
    if (T && target.id === T.e?.id) return false;
    return rivalHurt(target, amount * phaseMult(T ? T.phase : 1), T && valid(T.e) ? T.e : undefined);
  }
  let dmg = amount * difficultyMult() * phaseMult(T ? T.phase : 1);
  if (!player) dmg *= isKaiju(target) ? 3.0 : 1.5;
  if (player && wearingFullSet(target)) dmg *= 0.85;
  const src = T && valid(T.e) ? { cause, damagingEntity: T.e } : { cause };
  const ok = !!safe(() => target.applyDamage(dmg, src));
  if (fireSecs > 0) safe(() => target.setOnFire(fireSecs, true));
  return ok;
}
function knock(target, from, h = 1.2, v = 0.5) {
  const d = norm(V(target.location.x - from.x, 0, target.location.z - from.z));
  if (target.typeId === "minecraft:player") safe(() => target.applyKnockback({ x: d.x * h, z: d.z * h }, v));
  else safe(() => target.applyImpulse(V(d.x * h * 0.6, v * 0.6, d.z * h * 0.6)));
}
/** distance from point p to the segment a-b */
function segDist(p, a, b) {
  const ab = sub(b, a);
  const L2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
  const t = L2 > 1e-6 ? clamp(((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / L2, 0, 1) : 0;
  return dist(p, add(a, mul(ab, t)));
}
function groundAt(dim, p, up = 6, down = 40) {
  const g = groundBelow(dim, V(p.x, p.y + up, p.z), up + down);
  return g ? g.y : undefined;
}

// ---------------------------------------------------------------- the titan
class Titan {
  constructor(e) {
    this.e = e;
    this.id = e.id;
    this.dim = e.dimension;
    this.t = 0;
    this.state = "fight";
    this.mode = MODE.IDLE;
    this.action = ACT.NONE;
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
    this.rock = false;
    this.lastRoar = -9999;
    this.lastHurtSound = -99;
  }

  get pos() { return this.e.location; }
  get body() { return this.anchor(PX.core); }

  setMode(m) {
    if (this.mode !== m) {
      this.mode = m;
      if (m === MODE.WALK) this.walkT = 0;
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
  setRock(on) {
    if (this.rock !== on) { this.rock = on; safe(() => this.e.setProperty(P_ROCK, on)); }
  }
  label() {
    const want = `§6§l${NAME}§r§7 - ${STAGE_NAMES[clamp(this.phase, 1, 3)]}`;
    safe(() => { if (this.e.nameTag !== want) this.e.nameTag = want; });
    safe(() => { if (this.e.nameplateRenderDistance !== 0) this.e.nameplateRenderDistance = 0; });
  }
  hp() { return safe(() => this.e.getComponent("minecraft:health")?.currentValue) ?? MAX_HP; }

  /** world position of a baked anchor (hitbox centre or effect point) */
  anchor(idx) {
    const a = this.anchors;
    if (!a) return add(this.pos, V(0, 14, 0));
    return add(this.pos, localToWorld(a[idx], this.yaw));
  }
  at(name) { return this.anchor(AX[name]); }
  /** horizontal facing of the head (follows the animated head sweep) */
  headDir() {
    const h = this.anchor(PX.head), s = this.anchor(PX.snout);
    const d = norm(V(s.x - h.x, 0, s.z - h.z));
    return len(d) > 0.1 ? d : dirFromYaw(this.yaw);
  }

  // ------------------------------------------------------------ main tick
  tick() {
    this.t++;
    this.actT++;
    this.dim = this.e.dimension;
    if (this.mode === MODE.WALK) this.walkT++;
    this.updatePose();
    if (this.state === "intro") {
      tickRise(this);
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
    this.updateParts();
    if (this.t % 20 === 0) this.label();
    if (this.pos.y < (safe(() => this.dim.heightRange.min) ?? -64) + 2) this.rescue();
  }

  // ------------------------------------------------------------ targeting
  pickTarget() {
    const dim = this.dim;
    const here = this.body;
    let best, bestScore = -1;
    const cands = [];
    for (const p of safe(() => dim.getPlayers({ location: here, maxDistance: 110 })) ?? []) {
      if (isTargetablePlayer(p)) cands.push(p);
    }
    if (this.t % 40 === 0 || cands.length === 0) {
      for (const k of safe(() => dim.getEntities({ location: here, maxDistance: 96, excludeFamilies: OURS, excludeTypes: SKIP_TYPES })) ?? []) {
        if (k.typeId !== "minecraft:player" && (isKaiju(k) || (this.aggro.get(k.id) ?? 0) > 0)) cands.push(k);
      }
    }
    const rivals = new Set();
    for (const b of rivalTargets(this.e, 160)) { cands.push(b.e); rivals.add(b.e.id); }   // Kaiju Rivalry
    for (const c of cands) {
      const d = dist(c.location, here);
      let s = 120 / (d + 12) + (this.aggro.get(c.id) ?? 0) * 0.6;
      if (this.target && c.id === this.target.id) s += 4;
      if (rivals.has(c.id)) s *= 1.3;
      else if (c.typeId !== "minecraft:player") s *= isKaiju(c) ? 1.1 : 0.4;
      if (s > bestScore) { bestScore = s; best = c; }
    }
    this.target = best;
    for (const [k, v] of this.aggro) {
      if (v < 0.5) this.aggro.delete(k);
      else this.aggro.set(k, v * 0.97);
    }
  }
  targetPos() { return this.target && valid(this.target) ? this.target.location : this.home; }
  lead(ticks) {
    if (!this.target || !valid(this.target)) return this.home;
    const v = safe(() => this.target.getVelocity()) ?? V(0, 0, 0);
    return add(this.target.location, mul(V(v.x, 0, v.z), ticks));
  }
  /** signed angle (deg) between the facing and the direction to a point */
  angleTo(p) { return wrapDeg(yawTo(this.pos, p) - this.yaw); }

  // ------------------------------------------------------------ stages
  checkPhase() {
    const f = this.hp() / MAX_HP;
    if (this.phase === 1 && f <= 0.66) this.beginTransition(2);
    else if (this.phase === 2 && f <= 0.33) this.beginTransition(3);
  }
  beginTransition(to) {
    this.endAttack(true);
    this.state = "transition";
    this.transitionT = 0;
    this.nextPhase = to;
    this.setMode(MODE.IDLE);
    this.setAction(ACT.ROAR);
    safe(() => this.e.triggerEvent(`${NS}:make_invulnerable`));
  }
  tickTransition() {
    const t = ++this.transitionT;
    const dim = this.dim;
    this.desired = { vel: V(0, 0, 0), face: this.target && valid(this.target) ? yawTo(this.pos, this.target.location) : undefined };
    if (t === 10) {
      roar(this, 0.8);
      shake(dim, this.pos, 90, 0.8, 2.4);
      this.setPhase(this.nextPhase);
      particle(dim, `${NS}:ember_phase_burst`, this.body);
      particle(dim, `${NS}:titan_quake`, this.pos);
      const [title, sub] = this.phase === 2 ? ["§6§lSTAGE II", "§cThe Colossus Awakens"] : ["§4§lSTAGE III", "§6The Core Goes Critical"];
      titleAll(dim, this.pos, 128, title, sub, 50);
      for (const v of victims(dim, this.pos, 18)) { knock(v, this.pos, 2.2, 0.7); hurt(this, v, 6, EntityDamageCause.magic); }
    }
    if (t > 10 && t < 50 && t % 3 === 0) {
      particle(dim, `${NS}:ember_burst`, add(this.body, V(rand(-5, 5), rand(-4, 6), rand(-5, 5))));
      particle(dim, `${NS}:hell_flame`, this.at("mouth"));
    }
    if (t >= 62) {
      this.state = "fight";
      this.setAction(ACT.NONE);
      this.nextAttack = 10;
      safe(() => this.e.triggerEvent(`${NS}:make_vulnerable`));
      if (this.phase >= 2) this.startAttack("eruption");
    }
  }

  // ------------------------------------------------------------ brain
  think() {
    if (this.attack) {
      const a = this.attack;
      a.t++;
      ATTACKS[a.kind].tick(this, a);
      if (a.t >= a.len) this.endAttack();
      return;
    }
    const tp = this.targetPos();
    const hasTarget = !!(this.target && valid(this.target));
    const d = hdist(this.pos, tp);
    // roam back home when there is nobody to fight (never wander off the island)
    if (!hasTarget) {
      this.desired = d > 12 ? { vel: this.steer(tp, SPEED[this.phase] * 0.8), face: undefined } : { vel: V(0, 0, 0), face: undefined };
      return;
    }
    if (--this.nextAttack <= 0) {
      const k = this.chooseAttack(d);
      if (k) { this.startAttack(k); return; }
      this.nextAttack = 10;
    }
    // close in to brawling range, turn to face
    const want = d > 13 ? this.steer(tp, SPEED[this.phase]) : V(0, 0, 0);
    this.desired = { vel: want, face: yawTo(this.pos, tp) };
  }
  chooseAttack(d) {
    const tp = this.targetPos();
    const ang = Math.abs(this.angleTo(tp));
    // where the target is in the titan's own frame: the club sweeps an arc 13-24 blocks behind it
    const f = dirFromYaw(this.yaw);
    const rel = sub(tp, this.pos);
    const ahead = rel.x * f.x + rel.z * f.z;
    const side = Math.abs(rel.x * f.z - rel.z * f.x);
    const behindArc = ahead < -12 && ahead > -26 && side < 12;
    const opts = [];
    const add_ = (k, w) => { if (w > 0 && !this.recent.slice(-1).includes(k)) opts.push([k, w]); };
    if (behindArc) add_("tail_sweep", 6);
    if (ang < 50) {
      // (the maw sits ~19 blocks ahead of the feet: up close it pounds, further out it breathes)
      if (d < 16) { add_("ground_pound", 4); if (d > 11) add_("breath", 1.5); }
      else if (d < 36) { add_("breath", 4); add_("ground_pound", 1.5); add_("boulder_throw", 2); }
      else add_("boulder_throw", 5);
      if (this.t - this.lastRoar > 600) add_("roar", 1);
    }
    if (this.phase >= 2 && d < 50 && (ang < 50 || !behindArc)) add_("eruption", 2);
    if (!opts.length) {
      if (behindArc) return "tail_sweep";
      return undefined;   // keep turning toward the target
    }
    let r = Math.random() * opts.reduce((s, o) => s + o[1], 0);
    for (const [k, w] of opts) { r -= w; if (r <= 0) return k; }
    return opts[0][0];
  }
  startAttack(kind) {
    const A = ATTACKS[kind];
    this.attack = { kind, t: 0, len: A.len, hit: new Set() };
    this.setMode(MODE.IDLE);
    this.setAction(A.act);
    this.recent.push(kind);
    if (this.recent.length > 4) this.recent.shift();
    A.start?.(this, this.attack);
  }
  endAttack(silent = false) {
    if (this.attack) ATTACKS[this.attack.kind].end?.(this, this.attack);
    this.attack = undefined;
    this.setRock(false);
    if (!silent) this.setAction(ACT.NONE);
    const base = this.phase >= 3 ? [22, 40] : this.phase === 2 ? [32, 54] : [44, 70];
    this.nextAttack = randInt(base[0], base[1]);
  }

  // ------------------------------------------------------------ movement
  /** walk velocity toward a point, sliding around walls and refusing to step off a ledge */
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
  /** is the ground 4-7 blocks ahead walkable (no cliff, no wall taller than its knees)? */
  canStep(dir) {
    const here = this.pos;
    for (const k of [4, 7]) {
      const p = add(here, mul(dir, k));
      const gy = groundAt(this.dim, p, 8, 14);
      if (gy === undefined) return false;           // ledge / void
      if (gy - here.y > 6.5) return false;          // wall
      if (here.y - gy > 9) return false;            // drop
    }
    return true;
  }
  applyMotion() {
    const e = this.e;
    const dim = this.dim;
    const here = this.pos;
    const want = this.desired;
    let h = V(want.vel.x, 0, want.vel.z);
    const moving = hlen(h) > 0.03;
    // terrain following: stand on the highest ground under the body and the planted hands
    const fwd = dirFromYaw(this.yaw);
    let gy;
    for (const k of [0, 3.5, 7]) {
      const g = groundAt(dim, add(here, mul(fwd, k)), 7, 30);
      if (g !== undefined && (gy === undefined || g > gy)) gy = g;
    }
    let vy;
    if (gy === undefined) vy = Math.max(-1.6, this.vel.y - 0.08);   // falling
    else vy = clamp((gy - here.y) * 0.35, -0.9, 0.5);
    // stuck: something holds the titan in place - take a detour
    if (moving && hdist(here, this.lastPos) < 0.03) this.stuck++;
    else this.stuck = Math.max(0, this.stuck - 1);
    if (this.stuck > 30) { this.stuck = 0; this.detour = 40; this.detourDir *= -1; }
    const v = V(h.x, vy, h.z);
    this.vel = V(this.vel.x + (v.x - this.vel.x) * 0.2, vy, this.vel.z + (v.z - this.vel.z) * 0.2);
    safe(() => { e.clearVelocity(); e.applyImpulse(this.vel); });
    // facing
    let face = want.face;
    if (face === undefined && hlen(this.vel) > 0.05) face = yawTo(V(0, 0, 0), this.vel);
    if (face !== undefined) {
      const maxTurn = this.attack ? (ATTACKS[this.attack.kind].turn ?? 0.8) : moving ? 2.4 : 2.0;
      this.yaw = wrapDeg(this.yaw + clamp(wrapDeg(face - this.yaw), -maxTurn, maxTurn));
    }
    safe(() => e.setRotation({ x: 0, y: this.yaw }));
    // walk / stand (with a touch of hysteresis so the gait does not flicker)
    if (!this.attack && this.state === "fight") {
      if (hlen(this.vel) > 0.06) this.setMode(MODE.WALK);
      else if (hlen(this.vel) < 0.03) this.setMode(MODE.IDLE);
    }
    this.lastPos = here;
  }
  /** every hand / foot that lands shakes the ground and crushes whatever is under it */
  footfalls() {
    if (this.mode !== MODE.WALK) return;
    const limb = FOOTFALLS[this.walkT % WALK_CYCLE];
    if (!limb) return;
    const p = this.at(limb);
    const dim = this.dim;
    shake(dim, p, 28, 0.12 + this.phase * 0.04, 0.4);
    for (const v of victims(dim, p, 3.2)) {
      if (this.attack?.hit?.has(v.id)) continue;
      if (hurt(this, v, 8)) knock(v, p, 1.0, 0.45);
    }
    if (this.phase >= 3) {
      const gy = groundAt(dim, p, 3, 6);
      if (gy !== undefined) hazards.push({ kind: "pool", T: this, dim, at: V(p.x, gy, p.z), t: 0, life: 70 });
    }
  }
  rescue() {
    const back = V(this.home.x, this.home.y + 2, this.home.z);
    safe(() => this.e.teleport(back, { dimension: this.dim, keepVelocity: false }));
    this.vel = V(0, 0, 0);
  }

  // ------------------------------------------------------------ pose & hitboxes
  updatePose() {
    const key = this.action ? `0:${this.action}` : `${this.mode}:0`;
    const tab = TITAN_POSES[key] ?? TITAN_POSES["0:0"];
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
    const ownerTag = `vtxo:${this.id}`;
    for (let i = 0; i < NP; i++) {
      const def = TITAN_PARTS[i];
      let part = this.parts.get(def.name);
      const c = this.anchor(i);
      const loc = V(c.x, c.y - def.h / 2, c.z);
      if (!valid(part)) {
        if (this.t % 20 !== i % 20) continue;   // stagger (re)spawns
        part = safe(() => dim.spawnEntity(TPART, loc));
        if (!part) continue;
        safe(() => part.addTag(ownerTag));
        safe(() => part.addTag(`vtxn:${def.name}`));
        safe(() => part.triggerEvent(`${NS}:tsize_${def.cls}`));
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
      for (const p of safe(() => world.getDimension(d).getEntities({ type: TPART, tags: [`vtxo:${this.id}`] })) ?? []) safe(() => p.remove());
    }
  }
}

// ---------------------------------------------------------------- sounds
function roar(T, pitch = 1.0) {
  const m = T.at("mouth");
  sound(T.dim, "vorthanax.titan.roar", m, 10, pitch);
  sound(T.dim, "vorthanax.roar_hell", m, 8, pitch * 0.7);
  sound(T.dim, "vorthanax.roar_alpha", m, 8, pitch * 0.6);
  T.lastRoar = T.t;
}

// ---------------------------------------------------------------- attacks
const ATTACKS = {
  /** bellows at the sky: everything nearby is staggered and weakened */
  roar: { act: ACT.ROAR, len: 60, turn: 1.0, tick(T, a) {
    const dim = T.dim;
    T.desired = { vel: V(0, 0, 0), face: yawTo(T.pos, T.targetPos()) };
    if (a.t === 14) {
      roar(T, 0.9);
      shake(dim, T.pos, 70, 0.6, 2.2);
      particle(dim, `${NS}:shockwave`, T.at("mouth"));
      for (const v of victims(dim, T.pos, 32)) {
        safe(() => v.addEffect("slowness", 80, { amplifier: 1 }));
        safe(() => v.addEffect("weakness", 120, { amplifier: 0 }));
        if (dist(v.location, T.pos) < 16) knock(v, T.pos, 1.6, 0.5);
      }
    }
    if (a.t > 14 && a.t < 46 && a.t % 3 === 0) particle(dim, `${NS}:hell_flame`, T.at("mouth"));
  } },

  /** both fists hammer the ground; a shockwave ring rolls outward - jump it! */
  ground_pound: { act: ACT.POUND, len: 48, turn: 1.4, tick(T, a) {
    const dim = T.dim;
    T.desired = { vel: V(0, 0, 0), face: a.t < 14 ? yawTo(T.pos, T.targetPos()) : undefined };
    if (a.t === 6) sound(dim, "vorthanax.titan.growl", T.at("mouth"), 6, 0.8);
    if (a.t === 21) {
      const l = T.at("fist_l"), r = T.at("fist_r");
      const c = lerpV(l, r, 0.5);
      const gy = groundAt(dim, c, 4, 10) ?? c.y;
      const at = V(c.x, gy, c.z);
      sound(dim, "vorthanax.quake", at, 10, 0.7);
      sound(dim, "vorthanax.stomp", at, 10, 0.6);
      sound(dim, "vorthanax.titan.rock", at, 8, 0.7);
      shake(dim, at, 60, 0.9, 1.2);
      particle(dim, `${NS}:titan_quake`, V(at.x, at.y + 0.2, at.z));
      particle(dim, `${NS}:shockwave`, V(at.x, at.y + 0.2, at.z));
      particle(dim, `${NS}:dust_ring`, at);
      for (const p of [l, r]) particle(dim, `${NS}:titan_step`, V(p.x, gy, p.z));
      for (const v of victims(dim, at, 7)) { hurt(T, v, 18); knock(v, at, 1.8, 0.9); a.hit.add(v.id); }
      hazards.push({ kind: "ring", T, dim, at, t: 0, r: 5, max: 20 + T.phase * 4, hit: a.hit });
    }
  } },

  /** the jaw splits into a magma maw and a molten stream sweeps across the ground */
  breath: { act: ACT.BREATH, len: 52, turn: 1.1, start(T, a) {
    a.aim = T.lead(10);
  }, tick(T, a) {
    const dim = T.dim;
    T.desired = { vel: V(0, 0, 0), face: yawTo(T.pos, T.targetPos()) };
    if (a.t === 2) sound(dim, "vorthanax.titan.charge", T.at("mouth"), 6, 0.7);
    if (a.t < 10 && a.t % 2 === 0) particle(dim, `${NS}:hell_flame`, T.at("mouth"));
    const L = T.phase >= 3 ? 46 : 42;
    if (a.t < 10 || a.t > L) return;
    if (a.t === 10) { sound(dim, "vorthanax.titan.breath", T.at("mouth"), 10, 0.6); roar(T, 1.2); }
    if (a.t % 8 === 0) sound(dim, "vorthanax.titan.breath", T.at("mouth"), 6, 0.5 + Math.random() * 0.2);
    // aim: the head's (animated) heading, pitched down to reach the target's distance
    if (T.target && valid(T.target)) a.aim = lerpV(a.aim, T.target.location, 0.06);
    const m = T.at("mouth");
    const hd = T.headDir();
    const reach = clamp(hdist(m, a.aim), 6, 38);
    const goal = add(V(m.x, a.aim.y + 0.5, m.z), mul(hd, reach));
    const dir = norm(sub(goal, m));
    const maxL = Math.min(44, dist(m, goal) + 8);
    const L2 = rayDist(dim, m, dir, maxL);
    const end = add(m, mul(dir, L2));
    if (a.t % 2 === 0) {
      beam(dim, `${NS}:beam_ember`, m, end, 3.0);
      beam(dim, `${NS}:beam_ember_core`, m, end, 1.3);
      particle(dim, `${NS}:hell_burst`, end);
      particle(dim, `${NS}:titan_maw`, m);
      for (const v of victims(dim, lerpV(m, end, 0.5), L2 / 2 + 3)) {
        if (segDist(centerOf(v), m, end) < 2.6) hurt(T, v, 6, EntityDamageCause.fire, 5);
      }
    }
    if (a.t % 6 === 0 && L2 < maxL - 0.5) {
      hazards.push({ kind: "pool", T, dim, at: end, t: 0, life: 80 + T.phase * 20 });
    }
  } },

  /** tears a boulder out of the ground and hurls it */
  boulder_throw: { act: ACT.THROW, len: 52, turn: 1.6, tick(T, a) {
    const dim = T.dim;
    T.desired = { vel: V(0, 0, 0), face: yawTo(T.pos, T.targetPos()) };
    if (a.t === 10) {
      const f = T.at("fist_r");
      const gy = groundAt(dim, f, 4, 8) ?? f.y;
      T.setRock(true);
      sound(dim, "vorthanax.titan.dig", f, 8, 0.7);
      sound(dim, "vorthanax.titan.rock", f, 8, 0.6);
      particle(dim, `${NS}:titan_step`, V(f.x, gy, f.z));
      particle(dim, `${NS}:dust`, f);
    }
    if (a.t === 28) sound(dim, "vorthanax.titan.throw", T.at("boulder"), 8, 0.5);
    if (a.t === 29) {
      T.setRock(false);
      const from = T.at("boulder");
      throwRock(T, from, T.target && valid(T.target) ? T.target : undefined, 2.6, T.phase >= 2 ? 3 : 0);
      if (T.phase >= 3) {
        // a hail of smaller shards follows the boulder
        for (let i = 0; i < 3; i++) {
          const off = V(rand(-7, 7), 0, rand(-7, 7));
          throwRock(T, from, undefined, 1.3, 0, add(T.lead(24), off));
        }
      }
    }
  }, end(T) { T.setRock(false); } },

  /** the club tail scythes around behind it */
  tail_sweep: { act: ACT.SWEEP, len: 44, turn: 0.4, tick(T, a) {
    const dim = T.dim;
    T.desired = { vel: V(0, 0, 0), face: undefined };
    if (a.t === 6) sound(dim, "vorthanax.titan.growl", T.at("mouth"), 6, 0.9);
    // the club skims the ground from left to right between 0.5 s and 1.0 s
    if (a.t >= 9 && a.t <= 20) {
      const club = T.at("club");
      if (a.t % 2 === 0) {
        particle(dim, `${NS}:hell_ember`, club);
        const gy = groundAt(dim, club, 2, 8);
        if (gy !== undefined) particle(dim, `${NS}:dust`, V(club.x, gy + 0.3, club.z));
      }
      // [centre, horizontal reach, half height] of the club and the last two tail segments
      const hitAt = [[club, 4.2, 3.6], [T.anchor(PX.tail3), 2.6, 1.6], [T.anchor(PX.tail2), 2.4, 1.8]];
      for (const [p, r, hh] of hitAt) {
        for (const v of victims(dim, p, r + hh + 2)) {
          const y = v.location.y;
          if (a.hit.has(v.id) || hdist(v.location, p) > r || y > p.y + hh || y + 1.8 < p.y - hh) continue;
          a.hit.add(v.id);
          hurt(T, v, 16);
          knock(v, T.pos, 3.0, 0.9);
          sound(dim, "vorthanax.titan.rock", v.location, 6, 0.8);
          particle(dim, `${NS}:hell_burst`, centerOf(v));
        }
      }
      if (a.t === 14) { sound(dim, "vorthanax.stomp", club, 8, 1.2); shake(dim, club, 30, 0.3, 0.5); }
    }
  } },

  /** stage II+: rears up and hammers the ground - lava geysers tear open around its foes */
  eruption: { act: ACT.ERUPTION, len: 64, turn: 1.0, tick(T, a) {
    const dim = T.dim;
    T.desired = { vel: V(0, 0, 0), face: yawTo(T.pos, T.targetPos()) };
    if (a.t === 4) roar(T, 0.75);
    const slam = (limbs) => {
      for (const n of limbs) {
        const f = T.at(n);
        const gy = groundAt(dim, f, 4, 10) ?? f.y;
        particle(dim, `${NS}:titan_quake`, V(f.x, gy + 0.2, f.z));
        particle(dim, `${NS}:titan_step`, V(f.x, gy, f.z));
        for (const v of victims(dim, V(f.x, gy, f.z), 5)) { hurt(T, v, 10); knock(v, f, 1.2, 0.6); }
      }
      sound(dim, "vorthanax.quake", T.pos, 10, 0.8);
      shake(dim, T.pos, 60, 0.6, 0.8);
      const n = T.phase >= 3 ? 5 : 3;
      const foes = victims(dim, T.pos, 56).filter((v) => v.typeId === "minecraft:player" || isKaiju(v));
      for (let i = 0; i < n; i++) {
        let p;
        if (i < foes.length) p = add(foes[i].location, V(rand(-1.5, 1.5), 0, rand(-1.5, 1.5)));
        else if (i === 0) p = T.lead(16);
        else p = add(T.pos, rotY(V(0, 0, rand(10, 30)), rand(0, 360)));
        const gy = groundAt(dim, p, 6, 20);
        if (gy !== undefined) hazards.push({ kind: "geyser", T, dim, at: V(p.x, gy, p.z), t: 0 });
      }
    };
    if (a.t === 20) slam(["fist_l"]);
    if (a.t === 31) slam(["fist_r"]);
    if (a.t === 45) slam(["fist_l", "fist_r"]);
  } },
};

// ---------------------------------------------------------------- boulders
/** ballistic boulder from `from` to the (predicted) target, landing after a flight time that suits the range */
function throwRock(T, from, target, size, splits, aimAt) {
  const dim = T.dim;
  let to = aimAt;
  if (!to) {
    const d0 = target ? hdist(from, target.location) : 20;
    const ft = clamp(Math.round(d0 / 1.5), 14, 40);
    if (target) {
      const v = safe(() => target.getVelocity()) ?? V(0, 0, 0);
      to = add(target.location, mul(V(v.x, 0, v.z), ft * 0.8));
    } else to = add(T.pos, mul(T.headDir(), 26));
  }
  const ft = clamp(Math.round(hdist(from, to) / 1.5), 14, 40);
  const g = 0.05;
  const vel = V((to.x - from.x) / ft, (to.y - from.y) / ft + 0.5 * g * ft, (to.z - from.z) / ft);
  projectiles.push({ T, dim, pos: from, vel, g, t: 0, size, splits });
}
function tickProjectiles() {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    setActing(p.T && valid(p.T.e) ? p.T.e : undefined);
    p.t++;
    const dim = p.dim;
    const next = add(p.pos, p.vel);
    const step = len(p.vel);
    const hitB = step > 0.01 ? safe(() => dim.getBlockFromRay(p.pos, norm(p.vel), { maxDistance: step + p.size * 0.4, includeLiquidBlocks: true, includePassableBlocks: false })) : undefined;
    let hitE = false;
    if (p.t > 4) {
      for (const v of victims(dim, next, p.size + 0.6)) { if (v.typeId === "minecraft:player" || p.t > 6) { hitE = true; break; } }
    }
    if (hitB || hitE || p.t > 90) {
      impactRock(p, hitB ? add(hitB.block.location, V(0.5, 1, 0.5)) : next);
      projectiles.splice(i, 1);
      continue;
    }
    p.pos = next;
    p.vel = V(p.vel.x, p.vel.y - p.g, p.vel.z);
    particle(dim, `${NS}:titan_boulder`, p.pos);
    if (p.size > 2) particle(dim, `${NS}:titan_boulder`, add(p.pos, V(0, 0.3, 0)));
    if (p.t % 2 === 0) particle(dim, `${NS}:titan_boulder_trail`, p.pos);
  }
}
function impactRock(p, at) {
  const dim = p.dim;
  const big = p.size > 2;
  const r = big ? 5.5 : 3;
  particle(dim, `${NS}:hell_burst`, at);
  particle(dim, `${NS}:dust_ring`, at);
  particle(dim, big ? "minecraft:huge_explosion_emitter" : "minecraft:large_explosion", at);
  sound(dim, "vorthanax.titan.rock", at, 8, big ? 0.6 : 0.9);
  sound(dim, "vorthanax.explode", at, big ? 8 : 4, big ? 0.7 : 1.0);
  shake(dim, at, big ? 36 : 18, big ? 0.6 : 0.25, 0.7);
  for (const v of victims(dim, at, r)) {
    const k = 1 - clamp(dist(centerOf(v), at) / (r + 1), 0, 0.6);
    hurt(p.T, v, (big ? 16 : 7) * k, EntityDamageCause.entityExplosion);
    knock(v, at, big ? 1.8 : 1.0, big ? 0.8 : 0.5);
  }
  for (let k = 0; k < p.splits; k++) {
    const a = rand(0, 360);
    const vel = add(rotY(V(0, 0, rand(0.45, 0.7)), a), V(0, rand(0.55, 0.8), 0));
    projectiles.push({ T: p.T, dim, pos: add(at, V(0, 1.2, 0)), vel, g: 0.05, t: 3, size: 1.2, splits: 0 });
  }
}

// ---------------------------------------------------------------- hazards
function tickHazards() {
  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i];
    setActing(h.T && valid(h.T.e) ? h.T.e : undefined);
    h.t++;
    const dim = h.dim;
    let done = false;
    try {
      if (h.kind === "ring") {
        // the shockwave ring rolls outward along the ground; standing on the ground when it passes hurts
        h.r += 1.0;
        if (h.t % 2 === 0) {
          for (let k = 0; k < 14; k++) {
            const p = add(h.at, rotY(V(0, 0, h.r), (k / 14) * 360 + h.t * 7));
            const gy = groundAt(dim, p, 4, 8);
            if (gy !== undefined) particle(dim, `${NS}:dust`, V(p.x, gy + 0.2, p.z));
          }
          particle(dim, `${NS}:shockwave`, V(h.at.x, h.at.y + 0.3, h.at.z));
        }
        for (const v of victims(dim, h.at, h.r + 2)) {
          if (h.hit.has(v.id)) continue;
          const d = hdist(v.location, h.at);
          if (Math.abs(d - h.r) > 1.4 || Math.abs(v.location.y - h.at.y) > 3) continue;
          if (v.typeId === "minecraft:player" && !safe(() => v.isOnGround)) continue;   // jumped it
          h.hit.add(v.id);
          hurt(h.T, v, 12);
          knock(v, h.at, 1.4, 0.8);
        }
        done = h.r >= h.max;
      } else if (h.kind === "geyser") {
        // 16 ticks of warning, then a 30 tick column of magma
        if (h.t === 1) sound(dim, "random.fizz", h.at, 2, 0.5);
        if (h.t < 16) {
          if (h.t % 4 === 1) particle(dim, `${NS}:titan_geyser_warn`, V(h.at.x, h.at.y + 0.1, h.at.z));
        } else {
          if (h.t === 16) {
            sound(dim, "vorthanax.titan.breath", h.at, 6, 0.8);
            sound(dim, "vorthanax.boom", h.at, 4, 1.3);
            particle(dim, `${NS}:hell_burst`, add(h.at, V(0, 1, 0)));
            h.hit = new Map();
          }
          if (h.t % 3 === 0) particle(dim, `${NS}:titan_geyser`, V(h.at.x, h.at.y + 0.2, h.at.z));
          if (h.t % 5 === 0) particle(dim, `${NS}:hell_flame`, add(h.at, V(0, rand(2, 9), 0)));
          for (const v of victims(dim, add(h.at, V(0, 4, 0)), 6.5)) {
            if (hdist(v.location, h.at) > 2.4 || v.location.y < h.at.y - 1 || v.location.y > h.at.y + 11) continue;
            const last = h.hit.get(v.id) ?? -99;
            if (h.t - last < 10) continue;
            h.hit.set(v.id, h.t);
            hurt(h.T, v, 8, EntityDamageCause.fire, 5);
            if (v.typeId === "minecraft:player") safe(() => v.applyKnockback({ x: rand(-0.3, 0.3), z: rand(-0.3, 0.3) }, 1.1));
            else safe(() => v.applyImpulse(V(0, 0.9, 0)));
          }
          done = h.t >= 46;
        }
      } else if (h.kind === "pool") {
        // a pool of glowing magma on the ground (purely a hazard - no lava blocks are placed)
        if (h.t % 6 === 1) particle(dim, `${NS}:titan_lava_pool`, V(h.at.x, h.at.y + 0.1, h.at.z));
        if (h.t % 10 === 0) {
          for (const v of victims(dim, h.at, 3)) {
            if (Math.abs(v.location.y - h.at.y) < 2) hurt(h.T, v, 3, EntityDamageCause.fire, 3);
          }
        }
        done = h.t >= h.life;
      }
    } catch (_) { done = true; }
    if (done) hazards.splice(i, 1);
  }
  // pools pile up under a long breath: keep the cheapest cap
  if (hazards.length > 160) hazards.splice(0, hazards.length - 160);
}

// ---------------------------------------------------------------- cinematics
function cinePlayers(dim, center, r = 80) {
  return (safe(() => dim.getPlayers({ location: center, maxDistance: r })) ?? [])
    .filter((p) => valid(p) && !cine.has(p.id) && !safe(() => inCinematic(p)));
}
function lockPlayer(p, owner) {
  cine.set(p.id, owner);
  safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, false));
  safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, false));
  safe(() => p.onScreenDisplay.setHudVisibility(HudVisibility.Hide));
}
function releasePlayer(p, fade = true) {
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
function releaseAll(players, owner) {
  for (const p of players) if (valid(p) && cine.get(p.id) === owner) releasePlayer(p);
}
function cam(players, pos, look, ease = 0, type = EasingType.InOutSine) {
  for (const p of players) {
    if (!valid(p) || !cine.has(p.id)) continue;
    const opts = { location: pos, facingLocation: look };
    if (ease > 0) opts.easeOptions = { easeTime: ease, easeType: type };
    safe(() => p.camera.setCamera("minecraft:free", opts));
  }
}
function skipCheck(players, owner, t, after = 10) {
  for (const p of players) {
    if (valid(p) && cine.get(p.id) === owner && t > after && p.isSneaking) releasePlayer(p);
  }
}
const easeInOut = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

// ---------------------------------------------------------------- the rise (entrance)
const RISE_DEPTH = 26;
const RISE_TICKS = 84;

/** the summoning: the pit quakes, then the colossus claws its way up out of the ground */
function startSummon(player, L) {
  const dim = player.dimension;
  const F = norm(V(player.location.x - L.x, 0, player.location.z - L.z));
  const fwd = len(F) > 0.1 ? F : V(0, 0, 1);
  const R = rotY(fwd, 90);
  const players = cinePlayers(dim, L, 90);
  const owner = `titan_summon:${system.currentTick}`;
  for (const p of players) lockPlayer(p, owner);
  let t = 0;
  sound(dim, "vorthanax.quake", L, 10, 0.5);
  const id = system.runInterval(() => {
    t++;
    try {
      skipCheck(players, owner, t, 20);
      if (t === 1) {
        const eye = add(player.location, V(0, 1.6, 0));
        cam(players, eye, add(L, V(0, 2, 0)), 0);
        cam(players, add(add(add(L, mul(fwd, 38)), mul(R, 14)), V(0, 11, 0)), add(L, V(0, 3, 0)), 3.0);
      }
      if (t % 4 === 0) {
        const p = add(L, rotY(V(0, 0, rand(2, 14)), rand(0, 360)));
        const gy = groundAt(dim, p, 6, 12);
        if (gy !== undefined) {
          particle(dim, `${NS}:titan_geyser_warn`, V(p.x, gy + 0.1, p.z));
          if (t % 8 === 0) particle(dim, `${NS}:dust`, V(p.x, gy + 0.3, p.z));
        }
      }
      if (t % 15 === 0) {
        sound(dim, "vorthanax.quake", L, 10, 0.5 + t / 160);
        sound(dim, "vorthanax.titan.dig", L, 8, 0.5);
        shake(dim, L, 70, 0.15 + t / 140, 1.0);
      }
      if (t === 30 || t === 48) particle(dim, `${NS}:titan_quake`, V(L.x, L.y + 0.2, L.z));
      if (t === 58) {
        const yaw = yawTo(L, add(L, fwd));
        const e = safe(() => dim.spawnEntity(TITAN, V(L.x, L.y - RISE_DEPTH, L.z)));
        if (e) {
          safe(() => e.addTag("vtx_rise"));
          safe(() => e.setRotation({ x: 0, y: yaw }));
          const T = adopt(e);
          if (T) beginRise(T, L, fwd, players, owner);
          else releaseAll(players, owner);
        } else releaseAll(players, owner);
        system.clearRun(id);
      }
    } catch (err) {
      system.clearRun(id);
      releaseAll(players, owner);
    }
  }, 1);
}

function beginRise(T, L, fwd, players, owner) {
  T.state = "intro";
  T.intro = { L, fwd, R: rotY(fwd, 90), players, owner, t: 0 };
  T.home = L;
  safe(() => T.e.setDynamicProperty("vtx:home", L));
  safe(() => T.e.triggerEvent(`${NS}:make_invulnerable`));
  T.setPhase(0);
  T.setMode(MODE.IDLE);
  T.setAction(ACT.RISE);
  T.yaw = yawTo(L, add(L, fwd));
  T.anchors = null;
  sound(T.dim, "vorthanax.titan.emerge", L, 10, 0.55);
}

function tickRise(T) {
  const I = T.intro;
  const t = ++I.t;
  const { L, fwd, R, players, owner } = I;
  const dim = T.dim;
  skipCheck(players, owner, t, 10);
  // lift: the body is hauled up through the ground while the arms claw (rise anim 0 - 4.0 s)
  const k = easeInOut(clamp(t / RISE_TICKS, 0, 1));
  const y = L.y - RISE_DEPTH * (1 - k);
  safe(() => { T.e.clearVelocity(); });
  safe(() => T.e.teleport(V(L.x, y, L.z), { dimension: dim, rotation: { x: 0, y: T.yaw }, keepVelocity: false, checkForBlocks: false }));
  if (t <= RISE_TICKS) {
    if (t % 2 === 0) {
      const p = add(L, rotY(V(0, 0, rand(1, 11)), rand(0, 360)));
      particle(dim, `${NS}:dust`, V(p.x, L.y + 0.4, p.z));
      if (t % 4 === 0) particle(dim, `${NS}:hell_ember`, V(p.x, L.y + 0.5, p.z));
    }
    if (t % 6 === 0) particle(dim, `${NS}:titan_lava_pool`, V(L.x + rand(-6, 6), L.y + 0.1, L.z + rand(-6, 6)));
    if (t % 20 === 0) {
      sound(dim, "vorthanax.quake", L, 10, 0.6);
      sound(dim, "vorthanax.titan.rock", L, 8, 0.5);
      shake(dim, L, 70, 0.55, 1.1);
      particle(dim, `${NS}:titan_geyser`, add(L, rotY(V(0, 0, rand(8, 14)), rand(0, 360))));
    }
    if (t === 16 || t === 40) {
      for (const n of ["fist_l", "fist_r"]) particle(dim, `${NS}:titan_step`, V(T.at(n).x, L.y, T.at(n).z));
    }
  }
  // camera: low wide shot of the ground splitting, then onto the face as it clears the pit
  if (t === 1) cam(players, add(add(add(L, mul(fwd, 34)), mul(R, -10)), V(0, 3, 0)), add(L, V(0, 6, 0)), 0.01);
  if (t === 3) cam(players, add(add(add(L, mul(fwd, 30)), mul(R, -8)), V(0, 2, 0)), add(L, V(0, 13, 0)), 4.0, EasingType.Linear);
  if (t === 76) {
    const hd = T.anchor(PX.head);
    cam(players, add(add(add(hd, mul(fwd, 15)), mul(R, 6)), V(0, -2, 0)), hd, 1.2, EasingType.OutCubic);
  }
  if (t === 94) {
    roar(T, 0.85);
    sound(dim, "vorthanax.titan.growl", L, 8, 0.6);
    shake(dim, L, 90, 1.0, 2.2);
    particle(dim, `${NS}:ember_phase_burst`, T.at("mouth"));
    const m = T.at("mouth");
    cam(players, add(add(add(m, mul(fwd, 11)), mul(R, -4)), V(0, -1.5, 0)), m, 0.5, EasingType.OutQuad);
  }
  if (t > 94 && t < 114 && t % 3 === 0) particle(dim, `${NS}:hell_flame`, T.at("mouth"));
  if (t === 108) {
    titleAll(dim, L, 128, "§6§lGORGAUTH", "§eThe Cinder Colossus §7- §cTitan of the Ember Abyss", 60);
    sound(dim, "vorthanax.boom", L, 8, 0.5);
  }
  if (t === 128) {
    T.setAction(ACT.NONE);
    cam(players, add(add(add(L, mul(fwd, 44)), mul(R, 18)), V(0, 12, 0)), add(L, V(0, 11, 0)), 2.0);
  }
  if (t >= 172) {
    releaseAll(players, owner);
    T.intro = undefined;
    T.state = "fight";
    T.setPhase(1);
    T.setAction(ACT.NONE);
    T.nextAttack = 30;
    T.vel = V(0, 0, 0);
    safe(() => T.e.setDynamicProperty("vtx:init", true));
    safe(() => T.e.triggerEvent(`${NS}:make_vulnerable`));
  }
}

/** spawn egg / summon command / a reload in the middle of the rise: give the full entrance where it stands */
function introForExisting(T) {
  const e = T.e;
  const dim = e.dimension;
  const home = safe(() => e.getDynamicProperty("vtx:home"));
  let L;
  if (home && typeof home === "object" && safe(() => e.hasTag("vtx_rise"))) L = home;
  else {
    const gy = groundAt(dim, e.location, 3, 80);
    L = V(e.location.x, gy ?? e.location.y, e.location.z);
  }
  const all = cinePlayers(dim, L, 90);
  const near = all.slice().sort((a, b) => dist(a.location, L) - dist(b.location, L))[0];
  const F = near ? norm(V(near.location.x - L.x, 0, near.location.z - L.z)) : V(0, 0, 1);
  const fwd = len(F) > 0.1 ? F : V(0, 0, 1);
  const owner = `titan_intro:${e.id}`;
  for (const p of all) lockPlayer(p, owner);
  safe(() => e.addTag("vtx_rise"));
  safe(() => e.teleport(V(L.x, L.y - RISE_DEPTH, L.z), { rotation: { x: 0, y: yawTo(L, add(L, fwd)) }, checkForBlocks: false }));
  beginRise(T, L, fwd, all, owner);
}

// ---------------------------------------------------------------- death
function onTitanDeath(dead) {
  const T = titans.get(dead.id);
  const dim = safe(() => dead.dimension) ?? world.getDimension(ABYSS);
  const loc = safe(() => dead.location);
  const yaw = T ? T.yaw : safe(() => dead.getRotation().y) ?? 0;
  if (T) {
    if (T.intro) releaseAll(T.intro.players, T.intro.owner);
    T.state = "dead";
    T.removeParts();
    titans.delete(dead.id);
  }
  for (let i = projectiles.length - 1; i >= 0; i--) if (projectiles[i].T === T) projectiles.splice(i, 1);
  for (let i = hazards.length - 1; i >= 0; i--) if (hazards[i].T === T) hazards.splice(i, 1);
  if (!loc) return;
  const corpse = safe(() => dim.spawnEntity(CORPSE, loc));
  if (!corpse) { dropLoot(dim, loc); return; }
  safe(() => corpse.setRotation({ x: 0, y: yaw }));
  runDeath(corpse, dim, yaw, 0);
}

/** ~9 s: it staggers, crashes down, the core flares and detonates */
function runDeath(corpse, dim, yaw, startT) {
  activeDeaths.add(corpse.id);
  const players = cinePlayers(dim, corpse.location, 90);
  const owner = `titan_death:${corpse.id}`;
  for (const p of players) lockPlayer(p, owner);
  let t = startT;
  let vy = 0;
  const fwd = dirFromYaw(yaw);
  const id = system.runInterval(() => {
    t++;
    try {
      if (!valid(corpse)) { system.clearRun(id); activeDeaths.delete(corpse.id); releaseAll(players, owner); return; }
      const c = corpse.location;
      skipCheck(players, owner, t, 10);
      const g = groundBelow(dim, add(c, V(0, 1, 0)), 320);
      if (g && c.y > g.y + 0.05) {
        vy = Math.min(vy + 0.08, 1.4);
        safe(() => corpse.teleport(V(c.x, Math.max(g.y, c.y - vy), c.z), { rotation: { x: 0, y: yaw } }));
      }
      const frame = TITAN_DEATH[Math.min(TITAN_DEATH.length - 1, Math.floor(t / 10))];
      const pt = (i) => add(c, localToWorld(frame[i], yaw));
      const core = pt(AX.core), head = pt(PX.head);
      const body = pt(PX.belly);
      const orbit = (deg, r, hgt) => add(add(c, rotY(mul(fwd, r), deg)), V(0, hgt, 0));
      if (t === 1) {
        cam(players, orbit(-40, 42, 14), body, 0.01);
        cam(players, orbit(10, 40, 12), body, 2.2, EasingType.Linear);
        sound(dim, "vorthanax.titan.death", head, 10, 0.7);
        sound(dim, "vorthanax.death_wail", head, 10, 0.6);
        sound(dim, "vorthanax.titan.roar", head, 10, 0.55);
      }
      if (t === 44) cam(players, orbit(55, 36, 9), body, 2.0, EasingType.Linear);
      if (t === 78) {
        // the crash
        sound(dim, "vorthanax.quake", c, 10, 0.5);
        sound(dim, "vorthanax.boom", c, 10, 0.45);
        sound(dim, "vorthanax.titan.rock", c, 10, 0.5);
        shake(dim, c, 90, 1.0, 1.6);
        particle(dim, `${NS}:titan_quake`, V(c.x, c.y + 0.3, c.z));
        particle(dim, `${NS}:shockwave`, V(c.x, c.y + 0.3, c.z));
        for (let k = 0; k < 6; k++) particle(dim, `${NS}:dust_ring`, add(c, rotY(V(0, 0.5, rand(0, 12)), k * 60)));
        cam(players, add(add(head, mul(fwd, 16)), add(rotY(fwd, 90), V(0, 3, 0))), core, 1.6, EasingType.OutCubic);
      }
      if (t > 10 && t < 150 && t % 3 === 0) {
        particle(dim, `${NS}:hell_ember`, add(core, V(rand(-2, 2), rand(-1, 2), rand(-2, 2))));
        if (t % 9 === 0) particle(dim, `${NS}:hell_flame`, add(body, V(rand(-6, 6), rand(-2, 4), rand(-6, 6))));
      }
      if (t > 104 && t < 150) {
        // the core goes critical
        if (t % 3 === 0) particle(dim, `${NS}:ember_burst`, core);
        if (t % 10 === 0) { sound(dim, "vorthanax.titan.charge", core, 8, 0.5 + (t - 104) / 60); shake(dim, c, 60, 0.2 + (t - 104) / 120, 0.6); }
        if (t % 7 === 0) zigzag(dim, `${NS}:lightning_ember`, core, add(c, V(rand(-14, 14), rand(0, 2), rand(-14, 14))), 1.6, 2.4, 0.8);
      }
      if (t === 112) cam(players, add(add(core, mul(fwd, 20)), V(0, 4, 0)), core, 1.8, EasingType.InOutSine);
      if (t === 150) {
        particle(dim, `${NS}:ember_phase_burst`, core);
        particle(dim, `${NS}:ember_rift`, add(core, V(0, 4, 0)));
        particle(dim, "minecraft:huge_explosion_emitter", core);
        particle(dim, `${NS}:titan_geyser`, core);
        particle(dim, `${NS}:titan_quake`, V(c.x, c.y + 0.3, c.z));
        sound(dim, "vorthanax.death_blast", core, 10, 0.8);
        sound(dim, "vorthanax.boom", core, 10, 0.4);
        sound(dim, "vorthanax.explode", core, 10, 0.5);
        shake(dim, c, 100, 1.0, 2.0);
        for (const p of players) safe(() => p.camera.fade({ fadeTime: { fadeInTime: 0.1, holdTime: 0.45, fadeOutTime: 1.4 }, fadeColor: { red: 1, green: 0.5, blue: 0.12 } }));
      }
      if (t === 156) {
        dropLoot(dim, c);
        safe(() => corpse.remove());
        titleAll(dim, c, 128, "§6§lGORGAUTH HAS FALLEN", "§eThe Ember Abyss falls silent...", 80);
        cam(players, orbit(160, 34, 14), c, 0.01);
        cam(players, orbit(175, 30, 10), c, 1.5, EasingType.OutSine);
      }
      if (t >= 190) {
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

/** the Titan Core and a fountain of 100,000 XP, sprayed out over a few seconds in <= 12,000 XP chunks */
function dropLoot(dim, at) {
  if (!groundBelow(dim, add(at, V(0, 3, 0)), 320)) {
    const near = (safe(() => dim.getPlayers({ location: at, maxDistance: 160 })) ?? []).sort((a, b) => dist(a.location, at) - dist(b.location, at))[0];
    if (near) at = near.location;
  }
  const loc = add(at, V(0, 2, 0));
  const drops = [new ItemStack(CORE_ITEM, 1), new ItemStack("minecraft:netherite_scrap", randInt(2, 4))];
  for (const it of drops) safe(() => dim.spawnItem(it, add(loc, V(rand(-1, 1), 0, rand(-1, 1)))));
  safe(() => dropHatchEgg(dim, at, `${NS}:titan_egg`));     // the Gorgauth hatchling's egg
  for (let i = 0; i < 6; i++) particle(dim, `${NS}:summon_pillar`, at);
  const orbs = 50;
  const amt = Math.min(12000, Math.round(XP_TOTAL / orbs));
  let n = 0;
  const id = system.runInterval(() => {
    try {
      for (let k = 0; k < 2 && n < orbs; k++, n++) {
        safe(() => dim.spawnXp(add(loc, V(rand(-4, 4), rand(0, 3), rand(-4, 4))), amt));
        if (n % 4 === 0) particle(dim, `${NS}:xp_fountain`, loc);
      }
      if (n >= orbs) system.clearRun(id);
    } catch (_) { system.clearRun(id); }
  }, 1);
  for (const p of safe(() => dim.getPlayers({ location: at, maxDistance: 96 })) ?? []) {
    safe(() => p.sendMessage("§6§oThe Titan Core still burns where the colossus fell..."));
  }
}

// ---------------------------------------------------------------- adoption / discovery
function adopt(e) {
  if (!valid(e)) return undefined;
  let T = titans.get(e.id);
  if (T) return T;
  T = new Titan(e);
  titans.set(e.id, T);
  T.label();
  if (safe(() => e.getDynamicProperty("vtx:init"))) {
    if (T.phase < 1) T.setPhase(1);
    safe(() => e.triggerEvent(`${NS}:make_vulnerable`));
    T.setAction(ACT.NONE);
    T.setMode(MODE.IDLE);
    T.setRock(false);
  }
  return T;
}

function scan() {
  for (const d of DIMS) {
    const dim = safe(() => world.getDimension(d));
    if (!dim) continue;
    for (const e of safe(() => dim.getEntities({ type: TITAN })) ?? []) {
      if (titans.has(e.id)) continue;
      const T = adopt(e);
      if (T && !safe(() => e.getDynamicProperty("vtx:init")) && T.state !== "intro") introForExisting(T);
    }
    // orphaned / duplicate hitboxes
    for (const p of safe(() => dim.getEntities({ type: TPART })) ?? []) {
      const tags = safe(() => p.getTags()) ?? [];
      const tag = tags.find((x) => x.startsWith("vtxo:"));
      const nm = tags.find((x) => x.startsWith("vtxn:"));
      const owner = tag ? titans.get(tag.slice(5)) : undefined;
      if (!owner || !nm || owner.state === "dead") { safe(() => p.remove()); continue; }
      const name = nm.slice(5);
      const cur = owner.parts.get(name);
      if (!valid(cur)) owner.parts.set(name, p);
      else if (cur.id !== p.id) safe(() => p.remove());
    }
    // corpses left over from an interrupted death scene
    for (const c of safe(() => dim.getEntities({ type: CORPSE })) ?? []) {
      if (!activeDeaths.has(c.id)) runDeath(c, dim, safe(() => c.getRotation().y) ?? 0, 140);
    }
  }
}

// ---------------------------------------------------------------- summoning: the Ember Heart at the Colossus Pit
const useCooldown = new Map();
function trySummon(player) {
  if (!valid(player)) return;
  const now = system.currentTick;
  if ((useCooldown.get(player.id) ?? -999) > now - 40) return;
  useCooldown.set(player.id, now);
  const dim = player.dimension;
  const altar = SITES.colossusPit.altar;
  if (dim.id !== ABYSS) {
    player.sendMessage("§6The Ember Heart pulses toward the §lColossus Pit§r§6, deep in the §cEmber Abyss§6 (around 240, 81, 0).");
    return;
  }
  const L0 = V(altar.x + 0.5, altar.y, altar.z + 0.5);
  if (hdist(player.location, L0) > 40) {
    const d = Math.round(hdist(player.location, L0));
    player.sendMessage(`§6The Ember Heart beats faster toward the §lColossus Pit§r§6 - the flat basalt plateau around 240, 81, 0 (${d} blocks away).`);
    return;
  }
  if (safe(() => world.getDifficulty()) === Difficulty.Peaceful) {
    player.sendMessage("§cThe Ember Heart stays cold... (switch off Peaceful difficulty)");
    return;
  }
  for (const T of titans.values()) {
    if (valid(T.e) && T.state !== "dead" && T.dim.id === dim.id && dist(T.pos, L0) < 200) {
      player.sendMessage("§6Gorgauth already walks the Abyss. Defeat it first.");
      return;
    }
  }
  if (!rivalryOn() && safe(() => bossNear(dim, L0, 120))) {   // (Kaiju Rivalry lifts the one-boss rule)
    player.sendMessage("§6A hydra hunts nearby - the colossus will not rise while it lives.");
    return;
  }
  if (inCinematic(player) || cine.has(player.id)) return;
  const gy = groundAt(dim, L0, 4, 20);
  const L = V(L0.x, gy ?? L0.y, L0.z);
  if (!consumeHeld(player, HEART)) return;
  world.sendMessage(`§6§o...the Colossus Pit cracks open beneath ${player.name}...`);
  startSummon(player, L);
}

// ---------------------------------------------------------------- events
world.afterEvents.itemUse.subscribe((ev) => {
  if (ev.itemStack?.typeId !== HEART) return;
  const p = ev.source;
  system.run(() => trySummon(p));
});

world.afterEvents.entitySpawn.subscribe((ev) => {
  const e = ev.entity;
  if (!valid(e) || e.typeId !== TITAN) return;
  system.runTimeout(() => {
    if (!valid(e) || titans.has(e.id)) return;
    const T = adopt(e);
    if (T && !safe(() => e.hasTag("vtx_rise")) && !safe(() => e.getDynamicProperty("vtx:init"))) introForExisting(T);
  }, 2);
});

world.afterEvents.entityHurt.subscribe((ev) => {
  const e = ev.hurtEntity;
  if (!valid(e)) return;
  const src = ev.damageSource;
  const by = src.damagingEntity && valid(src.damagingEntity) ? src.damagingEntity : undefined;
  if (e.typeId === TPART) {
    safe(() => e.getComponent("minecraft:health")?.resetToMaxValue());
    const tags = safe(() => e.getTags()) ?? [];
    const tag = tags.find((x) => x.startsWith("vtxo:"));
    const T = tag ? titans.get(tag.slice(5)) : undefined;
    if (!T || T.state !== "fight" || !valid(T.e)) return;
    if (by && by.typeId === TITAN) return;
    const nm = tags.find((x) => x.startsWith("vtxn:"));
    const def = TITAN_PARTS.find((p) => `vtxn:${p.name}` === nm);
    const mult = def ? def.mult : 1;
    safe(() => T.e.applyDamage(ev.damage * mult, by ? { cause: src.cause, damagingEntity: by } : { cause: src.cause }));
    if (def && def.mult >= 1.5) particle(T.dim, `${NS}:hell_burst`, centerOf(e));
    if (def && def.name === "core") sound(T.dim, "vorthanax.titan.hurt", centerOf(e), 4, 1.2);
    return;
  }
  if (e.typeId === TITAN) {
    const T = titans.get(e.id);
    if (!T || !by) return;
    T.aggro.set(by.id, (T.aggro.get(by.id) ?? 0) + ev.damage);
    if (T.t - T.lastHurtSound > 30) { T.lastHurtSound = T.t; sound(T.dim, "vorthanax.titan.hurt", T.at("mouth"), 6, 0.8); }
    if (by.typeId !== "minecraft:player") {
      // kaiju-grade hide: shrugs off half of what other monsters deal
      const hc = safe(() => e.getComponent("minecraft:health"));
      if (hc && hc.currentValue > 0) safe(() => hc.setCurrentValue(Math.min(MAX_HP, hc.currentValue + ev.damage * 0.5)));
      if (!T.target || (T.target.typeId === "minecraft:player" && dist(T.target.location, T.pos) > 40)) T.target = by;
    }
  }
}, { entityTypes: [TPART, TITAN] });

world.afterEvents.entityDie.subscribe((ev) => {
  if (ev.deadEntity.typeId === TITAN) onTitanDeath(ev.deadEntity);
}, { entityTypes: [TITAN] });

world.afterEvents.playerSpawn.subscribe((ev) => {
  if (!ev.initialSpawn) return;
  const p = ev.player;
  cine.delete(p.id);
  // never leave anybody stuck in a titan cutscene after a crash / rejoin
  system.runTimeout(() => {
    if (!valid(p) || cine.has(p.id) || safe(() => inCinematic(p))) return;
    safe(() => p.camera.clear());
    safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement, true));
    safe(() => p.inputPermissions.setPermissionCategory(InputPermissionCategory.Camera, true));
    safe(() => p.onScreenDisplay.setHudVisibility(HudVisibility.Reset));
  }, 24);
});

// ---------------------------------------------------------------- shared with other modules
/** a living titan within r blocks (other bosses use this to avoid stacking fights) */
export function titanNear(dim, loc, r) {
  for (const T of titans.values()) {
    if (valid(T.e) && T.state !== "dead" && T.dim.id === dim.id && dist(T.pos, loc) < r) return T;
  }
  return undefined;
}
export function inTitanCinematic(p) { return cine.has(p.id); }

// ---------------------------------------------------------------- main loop
function titanTick() {
  for (const [id, T] of titans) {
    if (!valid(T.e)) {
      if (T.intro) releaseAll(T.intro.players, T.intro.owner);
      T.removeParts();
      titans.delete(id);
      continue;
    }
    setActing(T.e);
    try { T.tick(); } catch (err) {
      if (system.currentTick % 200 === 0) console.warn(`[Vorthanax] titan tick error: ${err}`);
    }
    setActing(undefined);
  }
  try { tickProjectiles(); } catch (_) { projectiles.length = 0; }
  try { tickHazards(); } catch (_) { hazards.length = 0; }
  setActing(undefined);
}
// Gorgauth in the boss registry: with Kaiju Rivalry on it hunts (and is hunted by) the other bosses
registerBosses(() => [...titans.values()].filter((T) => T.state === "fight" && valid(T.e)).map((T) => ({
  e: T.e, name: "Gorgauth",
  points: () => [T.pos, ...[...T.parts.values()].filter(valid).map((p) => p.location)],
  onRivalHit: (attacker, dmg) => {
    T.aggro.set(attacker.id, (T.aggro.get(attacker.id) ?? 0) + dmg * 2);
    if (!T.target || T.target.typeId === "minecraft:player" && dist(T.target.location, T.pos) > 40) T.target = attacker;
  },
})));

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(titanTick, 1);
  system.runInterval(() => { try { scan(); } catch (_) { } }, 40);
  system.runTimeout(() => { try { scan(); } catch (_) { } }, 7);
});
